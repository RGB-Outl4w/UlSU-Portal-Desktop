// Run with npx electron quiz-sandbox.test.js.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'ulportal-quiz-sandbox-')));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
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
      const first = $('.que.multichoice .answer');
      first.prepend(first.lastElementChild);
      const radio = first.querySelector('input[value="index"]');
      radio.checked = true;
      $('#review-page').click();
      await ready();
      const pageOne = {
        suggestions: suggestions(), used: usedControls(), prompt: $('#prompt').value, review: $('#review').textContent,
      };

      $('#next').click();
      const clearedOnNext = $('#review').childElementCount === 0;
      $('#review-page').click();
      $('#stop').click();
      await wait(450);
      const cancelled = $('#review').childElementCount === 0 && $('#status').textContent === 'Review stopped.';
      $('#review-page').click();
      await ready();
      const pageTwo = { suggestions: suggestions(), used: usedControls(), prompt: $('#prompt').value, unsupported: $('#review').textContent };
      $('#review-page').click();
      $('#previous').click();
      await wait(450);
      const cancelledOnPrevious = $('#review').childElementCount === 0 && $('#prompt-preview').hidden;
      return { beforeStart, pageOne, clearedOnNext, cancelled, pageTwo, cancelledOnPrevious };
    };
    const result = await win.webContents.executeJavaScript('(' + smoke.toString() + ')()');
    assert.equal(result.beforeStart, true);
    assert.deepEqual(result.pageOne.suggestions, ['primary-key']);
    assert.deepEqual(result.pageOne.used, ['fixture-index']);
    assert.match(result.pageOne.review, /Secondary index · Your choice/);
    assert.match(result.pageOne.prompt, /uniquely identifies a row/);
    assert.doesNotMatch(result.pageOne.prompt, /relational database operations/);
    assert.equal(result.clearedOnNext, true);
    assert.equal(result.cancelled, true);
    assert.deepEqual(result.pageTwo.suggestions, ['select', 'join']);
    assert.deepEqual(result.pageTwo.used, ['fixture-index']);
    assert.match(result.pageTwo.prompt, /relational database operations/);
    assert.match(result.pageTwo.unsupported, /Written response.*Review manually/s);
    assert.equal(result.cancelledOnPrevious, true);
    assert.equal(externalRequests, 0);
    console.log('Offline quiz sandbox passed');
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
