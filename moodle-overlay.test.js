// Run with npx electron moodle-overlay.test.js.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const quiz = require('./practice-quiz.json');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'ulportal-moodle-overlay-')));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 420, height: 800 });
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_request, callback) => callback({ cancel: true }));
  try {
    const script = fs.readFileSync(path.join(__dirname, 'test-fixtures/moodle-lab/overlay.js'), 'utf8');
    await win.loadURL('about:blank');
    const smoke = async (fixtures, source) => {
      const $ = (selector) => document.querySelector(selector);
      const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
      const module = { exports: {} };
      Function('module', source)(module);
      const mount = module.exports;
      document.body.className = 'cmid-7';
      const state = [];
      const provider = {
        status: async () => ({ connected: true }),
        quiz: async () => ({ pages: fixtures.map((fixture) => ({ ...fixture, prompt: `Exact prompt: ${fixture.question}` })) }),
        review: (index) => new Promise((resolve) => state.push({ index, resolve })),
        cancel: async () => state.push('cancel'),
      };
      const fixture = { courseModule: 7, pages: fixtures };
      const url = new URL('http://127.0.0.1:39170/mod/quiz/attempt.php?attempt=42&cmid=7');
      const form = document.createElement('form');
      form.id = 'responseform';
      form.innerHTML = `<div class="que multichoice"><div class="qtext">Which attribute uniquely identifies a row?</div>
        <div class="answer"><input type="radio" name="q42:1_answer" checked id="q-a" aria-labelledby="qa-label">
        <div id="qa-label"><span class="answernumber">a.</span><div class="flex-fill">Foreign key</div></div>
        <input type="radio" name="q42:1_answer" id="q-b" aria-labelledby="qb-label">
        <div id="qb-label"><span class="answernumber">b.</span><div class="flex-fill">Primary key</div></div>
        <input type="radio" name="q42:1_answer" id="q-c" aria-labelledby="qc-label">
        <div id="qc-label"><span class="answernumber">c.</span><div class="flex-fill">Secondary index</div></div></div></div>`;
      document.body.append(form);
      const remote = mount({ document, url: new URL('https://portal.ulsu.ru/mod/quiz/attempt.php?attempt=42&cmid=7'), fixture, provider });
      const beforeAttempt = mount({ document, url: new URL('http://127.0.0.1:39170/mod/quiz/view.php?id=7'), fixture, provider });
      const wrongQuiz = mount({ document, url: new URL('http://127.0.0.1:39170/mod/quiz/attempt.php?attempt=42&cmid=8'), fixture, provider });
      const lab = mount({ document, url, fixture, provider });
      const panel = lab.shadowRoot;
      await tick();
      panel.querySelector('#lab-toggle').click();
      const beforeConsent = state.length;
      const preview = panel.querySelector('#lab-prompt').textContent;
      panel.querySelector('#lab-review').click();
      panel.querySelector('#lab-stop').click();
      state[0].resolve({ choices: [1], explanation: 'A cancelled answer' });
      await tick();
      const stopped = !panel.querySelector('#lab-result').textContent.includes('cancelled answer');
      panel.querySelector('#lab-review').click();
      state[2].resolve({ choices: [1], explanation: 'One unique primary key.', tokens: 70 });
      await tick();
      const result = panel.querySelector('#lab-result').textContent;
      const selected = $('input:checked').id;
      const duplicateDisabled = panel.querySelector('#lab-review').disabled;
      return { remote, beforeAttempt, wrongQuiz, beforeConsent, preview, stopped, result, selected, duplicateDisabled,
        dispatched: state.map((entry) => entry.index ?? entry) };
    };
    const result = await win.webContents.executeJavaScript(`(${smoke.toString()})(${JSON.stringify(quiz.en.pages)},${JSON.stringify(script)})`);
    assert.equal(result.remote, null);
    assert.equal(result.beforeAttempt, null);
    assert.equal(result.wrongQuiz, null);
    assert.equal(result.beforeConsent, 0);
    assert.match(result.preview, /Exact prompt: Which attribute/);
    assert.equal(result.stopped, true);
    assert.match(result.result, /Primary key.*One unique primary key.*70/s);
    assert.equal(result.selected, 'q-a');
    assert.equal(result.duplicateDisabled, true);
    assert.deepEqual(result.dispatched, [0, 'cancel', 0]);
    console.log('Moodle overlay regression passed');
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
