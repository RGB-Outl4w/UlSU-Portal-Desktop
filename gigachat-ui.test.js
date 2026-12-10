// Run with npx electron gigachat-ui.test.js.
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createGigaChat } = require('./gigachat');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'ulportal-giga-ui-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 410, height: 800, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['https://*/*', 'http://*/*'] }, (_request, callback) => callback({ cancel: true }));
  ipcMain.on('prefs-load', (event) => { event.returnValue = JSON.stringify({ lang: 'en', 'notice-v1': '1' }); });
  ipcMain.handle('lang', () => {});
  ipcMain.handle('theme', () => {});
  ipcMain.handle('about', () => ({ version: 'test' }));
  ipcMain.handle('get', () => ({ at: Date.now(), data: '<html></html>' }));
  ipcMain.handle('ajax', () => ({ at: Date.now(), data: [] }));
  ipcMain.handle('checkUpdate', () => ({}));

  const calls = [];
  let key;
  const execute = createGigaChat({
    read: () => key,
    save: (value) => { key = value; },
    remove: () => { key = undefined; },
    request: async (target, options) => {
      calls.push({ target, body: options.body });
      if (target === 'token') return { access_token: 'mock-access', expires_at: Date.now() + 1800000 };
      if (target === 'models') return { data: [{ id: 'GigaChat-2' }] };
      await new Promise((resolve) => setTimeout(resolve, 120));
      return { choices: [{ message: { content: '{"choices":[1],"explanation":"<img src=x onerror=alert(1)>"}' } }] };
    },
  });
  ipcMain.handle('gigaChat', (_event, action, args) => execute(action, args));

  try {
    nativeTheme.themeSource = 'dark';
    await win.loadFile(path.join(__dirname, 'index.html'));
    const smoke = async () => {
      const $ = (selector) => document.querySelector(selector);
      const button = (label) => [...document.querySelectorAll('#practice button')].find((item) => item.textContent === label);
      const wait = async (condition) => {
        for (let attempt = 0; attempt < 120; attempt++) {
          if (condition()) return;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        throw new Error('Practice UI timed out');
      };
      $('[popovertarget="settings"]').click();
      $('#practice-open').click();
      await wait(() => $('.practice-question input'));
      $('.practice-question input').click();
      button('Check offline').click();
      const local = $('.practice-result').textContent;
      const offlineDisabled = button('Ask GigaChat').disabled;
      $('.giga-setup').open = true;
      $('input[type="password"]').value = btoa('personal-client:mock-secret');
      button('Test key and connect').click();
      await wait(() => !button('Ask GigaChat').disabled);
      const clearedKeyInput = $('input[type="password"]').value === '';
      const prompt = $('.giga-preview').textContent;
      button('Ask GigaChat').click();
      button('Stop request').click();
      await wait(() => !button('Ask GigaChat').disabled);
      const stopped = $('.giga-result').textContent === '' && $('.giga-panel').textContent.includes('Request stopped.');
      button('Ask GigaChat').click();
      await wait(() => $('.giga-result li'));
      const modelAnswer = $('.giga-result li').textContent;
      const unsafeRendered = Boolean($('.giga-result img'));
      const selectionPreserved = $('.practice-question input').checked;
      const body = $('#practice .study-body');
      const fits = body.scrollWidth <= body.clientWidth;
      button('Next question').click();
      const next = $('.practice-question input').type;
      button('Previous question').click();
      const restored = $('.practice-question input').checked;
      const reused = button('Ask GigaChat').disabled && $('.giga-result li')?.textContent === modelAnswer;
      button('Disconnect GigaChat').click();
      await wait(() => button('Ask GigaChat').disabled && button('Disconnect GigaChat').hidden);
      return { local, offlineDisabled, clearedKeyInput, prompt, stopped, modelAnswer, unsafeRendered, selectionPreserved, fits, next, restored, reused };
    };
    const result = await win.webContents.executeJavaScript(`(${smoke.toString()})()`);
    assert.match(result.local, /Primary key/);
    assert.equal(result.offlineDisabled, true);
    assert.equal(result.clearedKeyInput, true);
    assert.equal(result.stopped, true);
    assert.equal(result.modelAnswer, 'Primary key');
    assert.equal(result.unsafeRendered, false);
    assert.equal(result.selectionPreserved, true);
    assert.equal(result.fits, true);
    assert.equal(result.next, 'checkbox');
    assert.equal(result.restored, true);
    assert.equal(result.reused, true);
    assert.equal(key, undefined);
    assert.deepEqual(calls.map(({ target }) => target), ['token', 'models', 'chat', 'chat']);
    assert.equal(JSON.parse(calls.at(-1).body).messages[0].content, result.prompt);
    if (process.env.ULPORTAL_PRACTICE_SCREENSHOT) {
      await win.webContents.executeJavaScript("document.querySelector('#practice .study-body').scrollTop = 0");
      fs.writeFileSync(process.env.ULPORTAL_PRACTICE_SCREENSHOT, (await win.webContents.capturePage()).toPNG());
    }
    console.log('Practice quiz UI passed');
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
