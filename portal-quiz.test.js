const test = require('node:test');
const assert = require('node:assert/strict');
const { isAttempt, prepare } = require('./portal-quiz-source');
const { createGigaChat } = require('./gigachat');

const question = { question: 'Which key uniquely identifies a row?', options: ['Foreign key', 'Primary key'], single: true };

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
  assert.match(preview.prompt, /0\. Foreign key\n1\. Primary key/);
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
      return { choices: [{ message: { content: '{"choice":1,"explanation":"It uniquely identifies a row."}' } }], usage: { total_tokens: 80 } };
    },
  };
  const normal = createGigaChat(dependencies);
  assert.deepEqual(await normal('reviewPortal', { snapshot: question, lang: 'en' }), { error: 'unsupported' });
  assert.equal(reads, 0);
  const portal = createGigaChat({ ...dependencies, portalQuiz: true });
  assert.deepEqual(await portal('reviewPortal', { snapshot: question, lang: 'en' }), {
    choices: [1], explanation: 'It uniquely identifies a row.', tokens: 80,
  });
  assert.equal(payload.messages[0].content, prepare(question, 'en').prompt);
  assert.equal(payload.max_tokens, 80);
  assert.equal(payload.response_format.schema.properties.choice.type, 'integer');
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
