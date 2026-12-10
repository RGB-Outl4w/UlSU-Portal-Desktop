// Run with npx electron quiz-sandbox.test.js.
const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'ulportal-quiz-sandbox-')));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, 'test-fixtures', 'quiz-preload.js') } });
  const calls = [];
  const quiz = require('./practice-quiz.json');
  ipcMain.handle('gigaChat', (_event, action, args) => {
    calls.push({ action, args });
    if (action === 'status') return { connected: true };
    if (action === 'quiz') return {
      pages: quiz.en.pages.map((page) => ({ ...page, prompt: page.question })),
      written: { question: 'Explain when to add an index.', prompt: 'Explain when to add an index. Be brief.' },
    };
    if (action === 'review') return { choices: [1], explanation: 'A primary key uniquely identifies each row.', tokens: 72 };
    if (action === 'reviewWritten') return { message: 'Indexes help repeated lookups but cost storage.', tokens: 61 };
    return {};
  });
  let externalRequests = 0;
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['https://*/*', 'http://*/*'] }, (_request, callback) => {
    externalRequests++;
    callback({ cancel: true });
  });
  try {
    await win.loadFile(path.join(__dirname, 'test-fixtures', 'quiz-sandbox.html'));
    const smoke = async () => {
      const $ = (selector) => document.querySelector(selector);
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const suggestions = () => [...document.querySelectorAll('#review .suggested')].map((item) => item.dataset.choice);
      const usedControls = () => [...document.querySelectorAll('.que input:checked')].map((item) => item.id);
      const ready = async () => {
        for (let attempt = 0; attempt < 60 && !$('#review [data-question]'); attempt++) await wait(20);
      };
      const beforeStart = $('#attempt').hidden && $('#review-page').hidden;
      $('#start').click();
      $('#assistant-toggle').click();
      const first = $('.que.multichoice .answer');
      first.prepend(first.lastElementChild);
      const radio = first.querySelector('input[value="index"]');
      radio.checked = true;
      $('#review-page').click();
      await ready();
      const pageOne = {
        suggestions: suggestions(), used: usedControls(), prompt: $('#prompt').value, review: $('#review').textContent,
      };
      const writtenHiddenOnFirstPage = $('#giga-written').hidden;
      await $('#giga-review').click();
      for (let attempt = 0; attempt < 60 && !$('#giga-result li'); attempt++) await wait(20);
      const live = { result: $('#giga-result').textContent, used: usedControls() };
      $('#assistant-toggle').click();
      const closed = $('#assistant-panel').hidden;
      $('.flag').click();
      const flagged = $('.quiz-navigation [data-question]').classList.contains('flagged');

      $('#next').click();
      const clearedOnNext = $('#review').childElementCount === 0;
      $('#review-page').click();
      $('#stop').click();
      await wait(450);
      const cancelled = $('#review').childElementCount === 0 && $('#status').textContent === 'Review stopped.';
      $('#review-page').click();
      await ready();
      const pageTwo = { suggestions: suggestions(), used: usedControls(), prompt: $('#prompt').value, unsupported: $('#review').textContent };
      const draft = $('.que.essay textarea');
      draft.value = 'My private draft';
      $('#giga-written').click();
      for (let attempt = 0; attempt < 60 && !$('#written-result strong'); attempt++) await wait(20);
      const written = { result: $('#written-result').textContent, prompt: $('#written-prompt').textContent, draft: draft.value };
      $('#review-page').click();
      $('#previous').click();
      await wait(450);
      const cancelledOnPrevious = $('#review').childElementCount === 0 && $('#prompt-preview').hidden;
      $('#finish').click();
      const summary = !$('#fixture-summary').hidden && $('#completion').textContent.includes('2 of 3 answered');
      $('#resume').click();
      const resumed = !$('#attempt').hidden && radio.checked;
      $('.qtext').textContent = 'Unexpected question text';
      $('#giga-review').click();
      return { beforeStart, pageOne, live, closed, flagged, clearedOnNext, cancelled, pageTwo, cancelledOnPrevious,
        summary, resumed, writtenHiddenOnFirstPage, written };
    };
    const result = await win.webContents.executeJavaScript('(' + smoke.toString() + ')()');
    assert.equal(result.beforeStart, true);
    assert.deepEqual(result.pageOne.suggestions, ['primary-key']);
    assert.deepEqual(result.pageOne.used, ['fixture-index']);
    assert.match(result.pageOne.review, /Secondary index · Your choice/);
    assert.match(result.pageOne.prompt, /uniquely identifies a row/);
    assert.doesNotMatch(result.pageOne.prompt, /SQL operations/);
    assert.match(result.live.result, /Primary key/);
    assert.match(result.live.result, /72/);
    assert.deepEqual(result.live.used, ['fixture-index']);
    assert.equal(result.closed, true);
    assert.equal(result.flagged, true);
    assert.equal(result.summary, true);
    assert.equal(result.resumed, true);
    assert.deepEqual(calls.filter(({ action }) => action === 'review'), [{ action: 'review', args: { lang: 'en', page: 0 } }]);
    assert.equal(result.clearedOnNext, true);
    assert.equal(result.cancelled, true);
    assert.deepEqual(result.pageTwo.suggestions, ['select', 'join']);
    assert.deepEqual(result.pageTwo.used, ['fixture-index']);
    assert.match(result.pageTwo.prompt, /SQL operations/);
    assert.match(result.pageTwo.unsupported, /Explain when to add an index.*Review manually/s);
    assert.equal(result.writtenHiddenOnFirstPage, true);
    assert.match(result.written.prompt, /Explain when to add an index/);
    assert.doesNotMatch(result.written.prompt, /private draft/);
    assert.match(result.written.result, /sample answer.*help repeated lookups.*61/s);
    assert.equal(result.written.draft, 'My private draft');
    assert.deepEqual(calls.filter(({ action }) => action === 'reviewWritten'), [{ action: 'reviewWritten', args: undefined }]);
    assert.equal(result.cancelledOnPrevious, true);
    assert.equal(externalRequests, 0);
    console.log('Offline quiz sandbox passed');
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
