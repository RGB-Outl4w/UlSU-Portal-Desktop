const test = require('node:test');
const assert = require('node:assert/strict');
const { createGigaChat } = require('./gigachat');

const key = Buffer.from('personal-client:mock-secret').toString('base64');

test('study mode needs explicit review and sends only bounded plain text once', async () => {
  const { run, calls } = fixture('Краткий ответ', 'length', 767);
  const prompt = 'Составь конспект';
  assert.deepEqual(await run('study', { prompt }), { error: 'privacy' });
  for (const text of ['', 'a'.repeat(24001), 'test@example.org', '+7 912 345-67-89', 'password: xyz',
    'https://portal.ulsu.ru/my/', 'КОД MAX: 123456', 'Authorization: Basic abcd']) {
    assert.deepEqual(await run('study', { prompt: text, confirmed: true }), { error: 'privacy' });
  }
  assert.equal(calls.length, 0);
  assert.deepEqual(await run('study', { prompt, confirmed: true }), { error: 'disconnected' });
  await run('connect', { key });
  const result = await run('study', { prompt, confirmed: true, files: ['ignore'], course: 'ignore' });
  assert.deepEqual(result, { message: 'Краткий ответ', incomplete: true, tokens: 767 });
  assert.deepEqual(calls.map(c => c.target), ['token', 'models', 'chat']);
  const body = JSON.parse(calls[2].body);
  assert.deepEqual(body.messages, [{ role: 'user', content: prompt }]);
  assert.equal(body.max_tokens, 1024);
  assert.equal(body.response_format, undefined);
  assert.ok(!calls[2].body.includes('ignore'));
});

function fixture(content = '{"choices":[1],"explanation":"Однозначно определяет строку."}', finishReason, tokens) {
  const calls = [];
  let stored;
  const run = createGigaChat({
    read: () => stored,
    save: (value) => { stored = value; },
    remove: () => { stored = undefined; },
    request: async (target, options) => {
      calls.push({ target, ...options });
      if (target === 'token') return { access_token: 'mock-token', expires_at: Date.now() + 1800000 };
      if (target === 'models') return { data: [{ id: 'GigaChat-2' }] };
      return { choices: [{ message: { content }, finish_reason: finishReason }], usage: { total_tokens: tokens } };
    },
  });
  return { run, calls, stored: () => stored };
}

test('personal API key is verified before saving without sending quiz content', async () => {
  const { run, calls, stored } = fixture();
  assert.deepEqual(await run('status'), { connected: false });
  assert.deepEqual(await run('connect', { key: 'an-access-token.with-periods' }), { error: 'invalid-key' });
  assert.deepEqual(await run('connect', { key }), { connected: true });
  assert.equal(stored(), key);
  assert.deepEqual(calls.map(({ target }) => target), ['token', 'models']);
  assert.equal(calls[0].body, 'scope=GIGACHAT_API_PERS');
  assert.equal(calls[1].body, undefined);
  assert.deepEqual(await run('disconnect'), { connected: false });
  assert.equal(stored(), undefined);
});

test('only built-in quiz questions reach the model, with the exact request preview', async () => {
  const { run, calls } = fixture();
  const { pages } = await run('quiz', { lang: 'ru' });
  assert.equal(pages.length, 2);
  assert.match(pages[0].prompt, /строк/);
  await run('connect', { key });
  assert.deepEqual(await run('review', { lang: 'ru', page: 'https://portal.ulsu.ru/mod/quiz/attempt.php' }), { error: 'invalid-page' });
  const result = await run('review', { lang: 'ru', page: 0, prompt: 'private material', selections: [2] });
  const sent = JSON.parse(calls.at(-1).body);
  assert.equal(sent.messages[0].content, pages[0].prompt);
  assert.match(pages[0].prompt, /choice — один номер/);
  assert.doesNotMatch(pages[0].prompt, /choices/);
  assert.equal(sent.response_format.schema.properties.choice.type, 'integer');
  assert.equal(sent.max_tokens, 160);
  assert.doesNotMatch(calls.at(-1).body, /private material|mock-secret/);
  assert.deepEqual(result, { choices: [1], explanation: 'Однозначно определяет строку.' });
});

test('single choice uses a scalar and keeps the model explanation and reported usage', async () => {
  const { run } = fixture('{"choice":1,"explanation":"Первичный ключ однозначно определяет строку таблицы."}', 'stop', 80);
  await run('connect', { key });
  assert.deepEqual(await run('review', { lang: 'ru', page: 0 }), {
    choices: [1], explanation: 'Первичный ключ однозначно определяет строку таблицы.', tokens: 80,
  });
});

test('the reported three-choice reply is preserved without highlighting an invalid single choice', async () => {
  const reply = '{"choices":[0,1,2],"explanation":"Первичный ключ однозначно определяет строку таблицы."}';
  const { run, calls } = fixture(reply, 'stop', 112);
  await run('connect', { key });
  assert.deepEqual(await run('review', { lang: 'ru', page: 0 }), { message: reply, tokens: 112 });
  assert.equal(calls.filter(({ target }) => target === 'chat').length, 1);
});

test('single-choice uncertainty and the existing multiple-choice format remain distinct', async () => {
  const { run, calls } = fixture('{"choice":-1,"explanation":"Не уверен."}');
  await run('connect', { key });
  assert.deepEqual(await run('review', { lang: 'ru', page: 0 }), { choices: [], explanation: 'Не уверен.' });
  await run('review', { lang: 'ru', page: 1 });
  const sent = JSON.parse(calls.at(-1).body);
  assert.match(sent.messages[0].content, /choices — номера вариантов/);
  assert.equal(sent.response_format.schema.properties.choices.type, 'array');
});

test('single choice accepts scalar, numeric string and fenced JSON replies', async () => {
  for (const content of ['{"choices":1}', '{"choices":"1","explanation":null}', '```json\n{"choices":["1"]}\n```']) {
    const { run } = fixture(content);
    await run('connect', { key });
    assert.deepEqual(await run('review', { lang: 'ru', page: 0 }), { choices: [1], explanation: '' });
  }
});

test('multi-choice remains strict about count and valid option numbers', async () => {
  for (const [page, content, expected] of [
    [1, '{"choices":["0",2]}', { choices: [0, 2], explanation: '' }],
    [1, '{"choices":[0,"0"]}', { message: '{"choices":[0,"0"]}' }],
    [0, '{"choices":[0,1]}', { message: '{"choices":[0,1]}' }],
    [0, '{"choices":["1.0"]}', { message: '{"choices":["1.0"]}' }],
    [1, '{"choices":[3]}', { message: '{"choices":[3]}' }],
  ]) {
    const { run } = fixture(content);
    await run('connect', { key });
    assert.deepEqual(await run('review', { lang: 'ru', page }), expected);
  }
});

test('only length cutoffs can recover a practice choice from unfinished JSON', async () => {
  const content = '{"choice":0,"explanation":"Partial';
  for (const reason of ['stop', 'length']) {
    const { run } = fixture(content, reason, 90);
    await run('connect', { key });
    const reply = await run('review', { lang: 'en', page: 0 });
    assert.deepEqual(reply, reason === 'length'
      ? { choices: [0], explanation: '', incomplete: true, tokens: 90 }
      : { message: content, tokens: 90 });
  }
});

test('a plain or partial response is returned with its reported usage without retrying', async () => {
  const { run, calls } = fixture('Первичный ключ — он определяет строку.', 'length', 105);
  await run('connect', { key });
  assert.deepEqual(await run('review', { lang: 'ru', page: 0 }), {
    message: 'Первичный ключ — он определяет строку.', incomplete: true, tokens: 105,
  });
  assert.equal(calls.filter(({ target }) => target === 'chat').length, 1);
});

test('an empty provider completion still reports its usage', async () => {
  const { run } = fixture('', 'blacklist', 51);
  await run('connect', { key });
  assert.deepEqual(await run('review', { lang: 'ru', page: 0 }), { message: '', filtered: true, tokens: 51 });
});

test('provider rejection cannot leak provider error text or replace a stored key', async () => {
  let saved = key;
  const run = createGigaChat({
    read: () => saved,
    save: (value) => { saved = value; },
    request: async () => { throw Object.assign(new Error('echoed authorization secret'), { status: 401 }); },
  });
  assert.deepEqual(await run('connect', { key: Buffer.from('other:secret').toString('base64') }), { error: 'auth' });
  assert.equal(saved, key);
});

test('a provider rejection reports only the HTTP status and makes one generation request', async () => {
  let generationRequests = 0;
  const run = createGigaChat({
    read: () => key,
    request: async (target) => {
      if (target === 'token') return { access_token: 'mock-token', expires_at: Date.now() + 1800000 };
      generationRequests++;
      throw Object.assign(new Error('private provider details'), { status: 422 });
    },
  });
  assert.deepEqual(await run('review', { lang: 'ru', page: 0 }), { error: 'rejected', status: 422 });
  assert.equal(generationRequests, 1);
});

test('only the sandbox can ask for a written example, and draft text never enters the request', async () => {
  const normalApp = fixture();
  assert.deepEqual(await normalApp.run('reviewWritten'), { error: 'unsupported' });
  assert.equal(normalApp.calls.length, 0);

  const calls = [];
  const question = 'Explain when to add an index.';
  const run = createGigaChat({
    read: () => key,
    writtenQuestion: question,
    request: async (target, options) => {
      calls.push({ target, body: options.body });
      if (target === 'token') return { access_token: 'mock-token', expires_at: Date.now() + 1800000 };
      return { choices: [{ message: { content: 'Add an index for frequent lookups. Indexes add storage and write costs.' } }],
        usage: { total_tokens: 66 } };
    },
  });
  const { written } = await run('quiz', { lang: 'en' });
  assert.equal(written.question, question);
  const reply = await run('reviewWritten', { draft: 'private draft', prompt: 'private question' });
  assert.match(reply.message, /write costs/);
  assert.equal(reply.tokens, 66);
  const sent = JSON.parse(calls.at(-1).body);
  assert.equal(sent.messages[0].content, written.prompt);
  assert.equal(sent.max_tokens, 80);
  assert.equal(sent.response_format, undefined);
  assert.doesNotMatch(calls.at(-1).body, /private/);
});

test('a Moodle-only true/false fixture uses the single-choice contract', async () => {
  const additional = { question: 'A primary key uniquely identifies a table row.', options: ['True', 'False'], answer: [0] };
  const { run: standard } = fixture();
  assert.equal((await standard('quiz', { lang: 'en' })).pages.length, 2);

  let payload;
  const lab = createGigaChat({
    read: () => key,
    extraPages: [additional],
    request: async (target, options) => {
      if (target === 'token') return { access_token: 'mock-token', expires_at: Date.now() + 1800000 };
      payload = JSON.parse(options.body);
      return { choices: [{ message: { content: '{"choice":0,"explanation":"A primary key is unique."}' } }] };
    },
  });
  const { pages } = await lab('quiz', { lang: 'en' });
  assert.equal(pages.length, 3);
  assert.deepEqual(await lab('review', { lang: 'en', page: 2 }), { choices: [0], explanation: 'A primary key is unique.' });
  assert.equal(payload.messages[0].content, pages[2].prompt);
  assert.equal(payload.response_format.schema.properties.choice.type, 'integer');
});
