const fs = require('node:fs');
const https = require('node:https');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const quiz = require('./practice-quiz.json');
const { prepare } = require('./portal-quiz-source');

const singleChoice = (page) => page.single ?? page.answer?.length === 1;

const targets = {
  token: 'https://ngw.devices.sberbank.ru:9443/api/v2/oauth',
  models: 'https://api.giga.chat/v1/models',
  chat: 'https://api.giga.chat/v1/chat/completions',
};

function send(target, { authorization, body, signal }) {
  const headers = { Accept: 'application/json' };
  if (authorization) headers.Authorization = authorization;
  if (target === 'token') headers.RqUID = randomUUID();
  if (body) {
    headers['Content-Type'] = target === 'token' ? 'application/x-www-form-urlencoded' : 'application/json';
    headers['Content-Length'] = Buffer.byteLength(body);
  }
  const ca = fs.readFileSync(path.join(__dirname, 'gigachat-root.crt'));
  return new Promise((resolve, reject) => {
    const request = https.request(targets[target], { method: body ? 'POST' : 'GET', ca, headers, signal }, (response) => {
      if (response.statusCode !== 200) {
        response.destroy();
        const status = target === 'token' && response.statusCode === 400 && authorization ? 401 : response.statusCode;
        reject(Object.assign(new Error('GigaChat request failed'), { status }));
        return;
      }
      const chunks = [];
      let size = 0;
      response.on('data', (chunk) => {
        size += chunk.length;
        if (size > 65536) request.destroy(new Error('GigaChat response limit'));
        else chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { reject(Object.assign(new Error('GigaChat response format'), { code: 'response' })); }
      });
    });
    request.on('error', reject);
    request.end(body);
  });
}

function pagesFor(lang, extraPages) {
  const { instruction, single, multiple, pages } = lang === 'en' ? quiz.en : quiz.ru;
  const fixtures = lang === 'en' ? [...pages, ...extraPages] : pages;
  return fixtures.map((page) => ({
    ...page,
    prompt: [page.answer.length === 1 ? single : `${instruction}\n${multiple}`,
      page.question, ...page.options.map((option, index) => `${index}. ${option}`)].join('\n'),
  }));
}

function suggestion(reply, page) {
  const content = reply?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || content.length > 2000) return { error: 'response' };
  try {
    const json = content.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1] ?? content;
    let data;
    try {
      data = JSON.parse(json);
    } catch (error) {
      // Only salvage a finished first field when the provider cut off the explanation.
      if (reply.choices[0].finish_reason !== 'length') throw error;
      const prefix = json.trimStart().match(quiz.completeChoicePrefix);
      if (!prefix) throw error;
      data = JSON.parse(prefix[1] + '}');
    }
    const { choice, choices: raw, explanation } = data;
    const single = singleChoice(page);
    const matching = page.kind === 'match';
    const offset = page.oneBased ? 1 : 0;
    let entries = Array.isArray(raw) ? raw : single ? [raw] : [];
    if (single && Object.hasOwn(data, 'choice')) entries = String(choice) === String(offset - 1) ? [] : [choice];
    const choices = entries.map((value) => (typeof value === 'string' || typeof value === 'number')
      && /^\d{1,2}$/.test(String(value)) ? Number(value) - offset : NaN);
    if ((!single && !Array.isArray(raw)) || (matching ? choices.length !== page.rows.length
      : choices.length > (single ? 1 : page.options.length) || new Set(choices).size !== choices.length)
      || choices.some((index) => !Number.isInteger(index) || index < (matching ? -1 : 0) || index >= page.options.length)
      || (explanation != null && typeof explanation !== 'string')) return { error: 'response' };
    const detail = explanation?.trim() || '';
    return { choices, explanation: page.oneBased
      ? detail.replace(/^((?:the )?(?:correct )?answer\s*(?:is|[:—–-])\s*|(?:правильный )?ответ\s*[:—–-]\s*)\d{1,2}[.):]\s+/iu, '$1')
      : detail };
  } catch { return { error: 'response' }; }
}

function reviewResult(reply, page) {
  const choice = reply?.choices?.[0];
  const content = choice?.message?.content;
  const parsed = page && page.kind !== 'short' ? suggestion(reply, page) : null;
  const message = typeof content === 'string' ? content.trim() : '';
  const result = page?.kind === 'short' ? { answerText: message.slice(0, 2000) }
    : parsed && !parsed.error ? parsed : { message: page?.oneBased ? '' : message };
  const tokens = reply?.usage?.total_tokens;
  if (Number.isSafeInteger(tokens) && tokens >= 0) result.tokens = tokens;
  if (choice?.finish_reason === 'length') result.incomplete = true;
  if (choice?.finish_reason === 'blacklist') result.filtered = true;
  return result;
}

function errorCode(error, signal) {
  if (signal.aborted) return signal.reason?.name === 'TimeoutError' ? 'network' : 'cancelled';
  if (error.status === 401 || error.status === 403) return 'auth';
  if (error.status === 402 || error.status === 429) return 'quota';
  if (error.status >= 300 && error.status < 500) return 'rejected';
  if (error.code === 'response') return 'response';
  if (/CERT|TLS|ISSUER|SELF_SIGNED/.test(error.code || '')) return 'tls';
  return 'network';
}

function createGigaChat({ read, save, remove, request = send, writtenQuestion, extraPages = [], portalQuiz = false }) {
  const written = writtenQuestion ? {
    question: writtenQuestion,
    prompt: `${writtenQuestion}\nAnswer in two short sentences and mention a trade-off.`,
  } : null;
  let active;
  let token;
  async function authorize(key, signal) {
    const info = await request('token', { authorization: `Basic ${key}`, body: 'scope=GIGACHAT_API_PERS', signal });
    if (typeof info?.access_token !== 'string' || !/^[\w.~-]+$/.test(info.access_token)) {
      throw Object.assign(new Error('Missing access token'), { code: 'response' });
    }
    const expires = Number(info.expires_at);
    return { authorization: `Bearer ${info.access_token}`, expiresAt: expires < 1e12 ? expires * 1000 : expires };
  }
  return async (action, { key, lang, page, snapshot, owner, prompt, confirmed } = {}) => {
    if (action === 'quiz') return { pages: pagesFor(lang, extraPages), ...(written ? { written } : {}) };
    if (action === 'cancel') {
      if (active?.owner === owner) active?.controller.abort();
      return {};
    }
    if (action === 'status') {
      try { return { connected: Boolean(read()) }; }
      catch { return { error: 'storage' }; }
    }
    if (active) return { error: 'busy' };
    if (action === 'disconnect') {
      token = undefined;
      try { remove(); return { connected: false }; }
      catch { return { error: 'storage' }; }
    }
    const writtenReview = action === 'reviewWritten' && Boolean(written);
    const portalReview = action === 'reviewPortal' && portalQuiz;
    const study = action === 'study';
    if (study && (confirmed !== true || typeof prompt !== 'string' || !prompt.trim() || prompt.length > 24000
      || new RegExp(quiz.studyBlocked, 'iu').test(prompt))) return { error: 'privacy' };
    if (action !== 'connect' && action !== 'review' && !writtenReview && !portalReview && !study) return { error: 'unsupported' };
    const connect = action === 'connect';
    const fixture = study ? { prompt } : portalReview ? prepare(snapshot, lang)
      : writtenReview ? written : Number.isInteger(page) ? pagesFor(lang, extraPages)[page] : undefined;
    if (!connect && !fixture) return { error: 'invalid-page' };
    if (connect) {
      key = typeof key === 'string' ? key.trim() : '';
      if (!/^[A-Za-z0-9+/]{8,510}={0,2}$/.test(key) || key.length % 4 === 1
        || !Buffer.from(key, 'base64').toString('utf8').includes(':')) {
        return { error: 'invalid-key' };
      }
    } else {
      try { key = read(); }
      catch { return { error: 'storage' }; }
      if (!key) return { error: 'disconnected' };
    }
    const controller = new AbortController();
    active = { owner, controller };
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(study ? 60000 : 20000)]);
    try {
      const authorized = connect || !(token?.expiresAt > Date.now() + 30000) ? await authorize(key, signal) : token;
      const { authorization } = authorized;
      signal.throwIfAborted();
      if (connect) {
        const models = await request('models', { authorization, signal });
        if (!Array.isArray(models?.data)) return { error: 'response' };
        signal.throwIfAborted();
        try { save(key); }
        catch { return { error: 'storage' }; }
        token = authorized;
        return { connected: true };
      }
      token = authorized;
      const structured = !study && !writtenReview && fixture.kind !== 'short';
      const output = study ? quiz.studyOutputTokens : structured ? quiz.maxStructuredTokens : quiz.maxOutputTokens;
      const payload = { model: quiz.model, max_tokens: output, temperature: 0.1,
        messages: [{ role: 'user', content: fixture.prompt }] };
      if (structured) payload.response_format = singleChoice(fixture) ? quiz.singleFormat : quiz.format;
      const body = JSON.stringify(payload);
      const reply = await request('chat', { authorization, body, signal });
      signal.throwIfAborted();
      return reviewResult(reply, study || writtenReview ? null : fixture);
    } catch (error) {
      if (error.status === 401 || error.status === 403) token = undefined;
      const code = errorCode(error, signal);
      return code === 'rejected' ? { error: code, status: error.status } : { error: code };
    } finally { active = undefined; }
  };
}

module.exports = { createGigaChat, send };
