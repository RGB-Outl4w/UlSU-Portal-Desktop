const test = require('node:test');
const assert = require('node:assert/strict');
const { createGigaChat } = require('./gigachat');

const key = Buffer.from('personal-client:mock-secret').toString('base64');

function fixture() {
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
      return { choices: [{ message: { content: '{"choices":[1],"explanation":"Однозначно определяет строку."}' } }] };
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
  assert.doesNotMatch(calls.at(-1).body, /private material|mock-secret/);
  assert.deepEqual(result, { choices: [1], explanation: 'Однозначно определяет строку.' });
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
