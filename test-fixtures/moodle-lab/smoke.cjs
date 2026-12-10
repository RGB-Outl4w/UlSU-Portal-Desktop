// Test a real local attempt using the Electron or Android WebView DevTools port.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fixtures = require('../../practice-quiz.json').en.pages.concat(require('./extra-questions.json'));

const origin = 'http://127.0.0.1:39170';
const password = process.env.ULPORTAL_LAB_STUDENT_PASSWORD;
const port = Number(process.argv[2]);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run() {
  assert.ok(password, 'Set ULPORTAL_LAB_STUDENT_PASSWORD for the synthetic student');
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536, 'Pass the local DevTools port');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((entry) => entry.url.startsWith(`${origin}/`));
  assert.ok(target, 'The local Moodle WebView is not open');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  function command(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`${method} timed out`)), 10000);
      socket.onmessage = ({ data }) => {
        const reply = JSON.parse(data);
        if (reply.id !== id) return;
        clearTimeout(timeout);
        if (reply.error || reply.result?.exceptionDetails) reject(new Error(`${method} failed`));
        else resolve(reply.result);
      };
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    return result.result.value;
  }
  async function waitFor(expression, label) {
    for (let attempt = 0; attempt < 120; attempt++) {
      const value = await evaluate(expression).catch(() => undefined);
      if (value) return value;
      await pause(125);
    }
    const current = await evaluate('location.pathname').catch(() => 'unavailable');
    throw new Error(`Timed out waiting for ${label} (${current})`);
  }
  async function navigate(url) {
    await evaluate(`window.__ulportalPreviousLabDocument = true; setTimeout(() => location.assign(${JSON.stringify(url)}), 30);`);
    await waitFor(`location.origin === ${JSON.stringify(origin)} && !window.__ulportalPreviousLabDocument`, 'fresh Moodle page');
  }

  try {
    // Login and navigation only affect the isolated synthetic Moodle account.
    await navigate(`${origin}/ulportal-quiz-lab/start.php`);
    const entrance = await waitFor(`(() => {
      if (location.pathname === '/login/index.php' && document.querySelector('#login')) return 'login';
      if (location.pathname === '/mod/quiz/view.php' && document.body) return 'quiz';
      if (location.pathname === '/mod/quiz/attempt.php' && document.querySelector('#responseform')) return 'attempt';
      return false;
    })()`, 'Moodle login or quiz');
    if (entrance === 'login') {
      await evaluate(`(() => {
        document.querySelector('#username').value = 'quizlabstudent';
        document.querySelector('#password').value = ${JSON.stringify(password)};
        document.querySelector('#login').requestSubmit();
      })()`);
    }
    if (entrance !== 'attempt') {
      const startButton = 'form[action$="/mod/quiz/startattempt.php"] button';
      await waitFor(`location.pathname === '/mod/quiz/view.php' && Boolean(document.querySelector(${JSON.stringify(startButton)}))`, 'quiz start button');
      assert.equal(await evaluate("Boolean(document.querySelector('#ulportal-quiz-lab'))"), false);
      await evaluate(`document.querySelector(${JSON.stringify(startButton)}).click()`);
    }
    const attempt = await waitFor("location.pathname === '/mod/quiz/attempt.php' && location.href", 'the real attempt');
    const firstPage = new URL(attempt);
    if (Number(firstPage.searchParams.get('page')) > 0) {
      firstPage.searchParams.set('page', '0');
      await navigate(firstPage.href);
    }

    const questions = [['radio', ['Primary key']], ['checkbox', ['SELECT', 'JOIN as part of a SELECT']], ['radio', ['True']]];
    for (const [index, [page, expected]] of questions.entries()) {
      await waitFor(`Boolean(document.querySelector('.que .answer input[type="${page}"]')
        && document.querySelector('#ulportal-quiz-lab:not([hidden])')
        && document.querySelector('.que .qtext')?.textContent.trim() === ${JSON.stringify(fixtures[index].question)})`,
      `question ${index + 1} and visible assistant`);
      const result = await evaluate(`(() => {
        const shadow = document.querySelector('#ulportal-quiz-lab').shadowRoot;
        if (shadow.querySelector('#lab-panel').hidden) shadow.querySelector('#lab-toggle').click();
        const action = shadow.querySelector('#lab-review');
        if (action.textContent !== 'Check locally' || action.disabled) return { action: action.textContent };
        const control = document.querySelector('.que .answer input[type="${page}"]');
        control.click();
        const before = [...document.querySelectorAll('.que .answer input:checked')].map((input) => input.id);
        action.click();
        const after = [...document.querySelectorAll('.que .answer input:checked')].map((input) => input.id);
        const box = shadow.querySelector('#lab-panel').getBoundingClientRect();
        return { before, after, answers: [...shadow.querySelectorAll('#lab-result li')].map((item) => item.textContent),
          fits: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight };
      })()`);
      assert.deepEqual(result.answers, expected, `The ${page} question was not matched against Moodle's markup`);
      assert.deepEqual(result.after, result.before, 'Review changed a Moodle form control');
      assert.equal(result.fits, true, 'The panel exceeds the viewport');
      if (index < questions.length - 1) await evaluate("document.querySelector('#mod_quiz-next-nav').click()");
    }
    if (process.env.ULPORTAL_MOODLE_SCREENSHOT) {
      const screenshot = await command('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(process.env.ULPORTAL_MOODLE_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
    }
    console.log('Real Moodle single-choice, multiple-choice and true/false attempts passed using local answers');
  } finally { socket.close(); }
}

run().catch((error) => { console.error(error.message); process.exitCode = 1; });
