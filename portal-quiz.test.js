const test = require('node:test');
const assert = require('node:assert/strict');
const { isAttempt, prepare, databaseError } = require('./portal-quiz-source');
const { createGigaChat } = require('./gigachat');

const question = { question: 'Which key uniquely identifies a row?', options: ['Foreign key', 'Primary key'], single: true };

test('database recovery recognises fallback pages without covering active quiz forms', () => {
  const page = { body: { innerText: 'Ошибка чтения из базы данных' }, querySelector: () => null, querySelectorAll: () => [] };
  assert.equal(databaseError(page), true);
  page.body.innerText = 'Lesson on Error reading from database';
  assert.equal(databaseError(page), false);
  page.querySelectorAll = () => [{ innerText: 'Error code: dmlreadexception' }];
  assert.equal(databaseError(page), true);
  page.querySelector = () => ({ id: 'responseform' });
  assert.equal(databaseError(page), false);
});

test('only a top-level trusted Moodle attempt route is eligible', () => {
  assert.equal(isAttempt('https://portal.ulsu.ru/mod/quiz/attempt.php?attempt=42&cmid=8'), true);
  for (const url of [
    'https://portal.ulsu.ru/mod/quiz/view.php?id=8', 'https://portal.ulsu.ru/mod/quiz/review.php?attempt=42',
    'https://portal.ulsu.ru.evil.example/mod/quiz/attempt.php?attempt=42',
    'http://portal.ulsu.ru/mod/quiz/attempt.php?attempt=42', 'https://portal.ulsu.ru/mod/quiz/attempt.php?attempt=no',
  ]) assert.equal(isAttempt(url), false);
});

test('portal prompt accepts only bounded question and choice text', () => {
  const preview = prepare({ ...question, sesskey: 'PRIVATE', draft: 'MY DRAFT', picked: [1] }, 'en');
  assert.deepEqual(preview.options, question.options);
  assert.match(preview.prompt, /1\. Foreign key\n2\. Primary key/);
  assert.doesNotMatch(preview.prompt, /PRIVATE|MY DRAFT/);
  assert.equal(prepare({ ...question, options: ['same', 'same'] }, 'en'), null);
  assert.equal(prepare({ ...question, question: 'a'.repeat(1201) }, 'en'), null);
  assert.equal(prepare({ ...question, options: ['secret MoodleSession=abcd', 'test'] }, 'en'), null);
  assert.equal(prepare({ ...question, single: undefined }, 'en'), null);
});

test('portal generation requires the native service opt-in and uses the exact preview', async () => {
  let payload;
  let reads = 0;
  const dependencies = {
    read: () => { reads++; return 'mock'; },
    request: async (target, options) => {
      if (target === 'token') return { access_token: 'mock-access', expires_at: Date.now() + 1800000 };
      payload = JSON.parse(options.body);
      return { choices: [{ message: { content: '{"choice":2,"explanation":"The correct answer is 2. Primary key."}' } }], usage: { total_tokens: 80 } };
    },
  };
  const normal = createGigaChat(dependencies);
  assert.deepEqual(await normal('reviewPortal', { snapshot: question, lang: 'en' }), { error: 'unsupported' });
  assert.equal(reads, 0);
  const portal = createGigaChat({ ...dependencies, portalQuiz: true });
  assert.deepEqual(await portal('reviewPortal', { snapshot: question, lang: 'en' }), {
    choices: [1], explanation: 'The correct answer is Primary key.', tokens: 80,
  });
  assert.equal(payload.messages[0].content, prepare(question, 'en').prompt);
  assert.equal(payload.max_tokens, 160);
  assert.equal(payload.response_format.schema.properties.choice.type, 'integer');
});

test('a length cutoff preserves only complete, validated choices without a retry', async () => {
  const multiple = { ...question, single: false };
  const match = { ...question, single: undefined, kind: 'match', rows: ['alpha', 'beta'] };
  for (const [snapshot, content, expected] of [
    [question, '{"choice":2,"explanation":"Первичный ключ', [1]],
    [multiple, '{"choices": [1, 2], "explanation": "Both', [0, 1]],
    [match, '{"choices":[2,1],"explanation":"First', [1, 0]],
    [match, '{"choices":[2],"explanation":"Missing row', null],
    [multiple, '{"choices":[1,2', null],
    [question, '{"choice":1', null],
    [question, '{"choice":9,"explanation":"Invalid', null],
    [question, '{"other":{"choice":1,"explanation":"Nested', null],
  ]) {
    let calls = 0;
    const service = createGigaChat({ portalQuiz: true, read: () => 'mock', request: async (target) => {
      if (target === 'token') return { access_token: 'mock-access', expires_at: Date.now() + 1800000 };
      calls++;
      return { choices: [{ message: { content }, finish_reason: 'length' }], usage: { total_tokens: 236 } };
    } });
    const reply = await service('reviewPortal', { snapshot, lang: 'ru' });
    assert.deepEqual(reply, { ...(expected ? { choices: expected, explanation: '' } : { message: '' }),
      incomplete: true, tokens: 236 });
    assert.equal(calls, 1);
  }
});

test('ordered matching preserves repeated choices and flags uncertainty by row', async () => {
  const snapshot = { kind: 'match', question: 'Match the letters', rows: ['alpha', 'beta', 'gamma'], options: ['First', 'Second'] };
  assert.match(prepare(snapshot, 'en').prompt, /A\. alpha\nB\. beta\nC\. gamma\n1\. First\n2\. Second/);
  let content = '{"choices":[2,2,0],"explanation":"Check the final row."}';
  const service = createGigaChat({ portalQuiz: true, read: () => 'mock', request: async (target) => target === 'token'
    ? { access_token: 'mock-access', expires_at: Date.now() + 1800000 }
    : { choices: [{ message: { content } }] } });
  assert.deepEqual(await service('reviewPortal', { snapshot, lang: 'en' }), { choices: [1, 1, -1], explanation: 'Check the final row.' });
  content = '{"choices":[2,3,1],"explanation":"Wrong range"}';
  assert.deepEqual(await service('reviewPortal', { snapshot, lang: 'en' }), { message: '' });
});

test('short answers send the question alone and use a bounded plain-text reply', async () => {
  const snapshot = { kind: 'short', question: 'Что измеряет неопределённость?', draft: 'private answer', id: 8 };
  const service = createGigaChat({ portalQuiz: true, read: () => 'mock', request: async (target, options) => {
    if (target === 'token') return { access_token: 'mock-access', expires_at: Date.now() + 1800000 };
    const body = JSON.parse(options.body);
    assert.equal(body.messages[0].content, prepare(snapshot, 'ru').prompt);
    assert.doesNotMatch(body.messages[0].content, /private answer/);
    assert.equal(body.response_format, undefined);
    assert.equal(body.max_tokens, 80);
    return { choices: [{ message: { content: 'Энтропия.' } }] };
  } });
  assert.deepEqual(await service('reviewPortal', { snapshot, lang: 'ru' }), { answerText: 'Энтропия.' });
});

test('only the owner can stop a pending portal review', async () => {
  const owner = {};
  const service = createGigaChat({
    portalQuiz: true,
    read: () => 'mock',
    request: (_target, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }),
  });
  const pending = service('reviewPortal', { snapshot: question, lang: 'en', owner });
  await service('cancel');
  assert.deepEqual(await service('review', { lang: 'en', page: 0 }), { error: 'busy' });
  await service('cancel', { owner });
  assert.deepEqual(await pending, { error: 'cancelled' });
});
