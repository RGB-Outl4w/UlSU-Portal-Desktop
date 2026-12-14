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
  let lang = 'en';
  ipcMain.on('prefs-load', (event) => { event.returnValue = JSON.stringify({ lang, 'notice-v1': '1' }); });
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
      if (options.body.includes('Which SQL')) return {
        choices: [{ message: { content: '<b>SELECT and JOIN</b>' }, finish_reason: 'length' }],
        usage: { total_tokens: 110 },
      };
      return { choices: [{ message: { content: '{"choice":1,"explanation":"<img src=x onerror=alert(1)>"}' } }] };
    },
  });
  const actions = [];
  ipcMain.handle('gigaChat', (_event, action, args) => {
    actions.push(action);
    return execute(action, args);
  });

  async function checkSettingsShortcut(label, hint) {
    const start = actions.length;
    const state = await win.webContents.executeJavaScript(`(async () => {
      const settings = document.querySelector('#settings');
      const settingsButton = document.querySelector('[popovertarget="settings"]');
      const dialog = document.querySelector('#practice');
      settingsButton.click();
      const entry = document.querySelector('#gigachat-open');
      if (!entry) return { found: false };
      await Promise.allSettled(settings.getAnimations().map((animation) => animation.finished));
      const box = entry.getBoundingClientRect();
      const panel = settings.getBoundingClientRect();
      const beforeScrolling = box.top >= panel.top && box.bottom <= panel.bottom && !settings.scrollTop;
      const name = entry.textContent.trim();
      const description = document.getElementById(entry.getAttribute('aria-describedby'))?.textContent.trim();
      entry.click();
      const dialogOpen = dialog.open;
      const settingsClosed = !settings.matches(':popover-open');
      const title = dialog.querySelector('h2')?.textContent;
      const guide = dialog.querySelector('.giga-setup')?.open;
      const masked = dialog.querySelector('input[type="password"]')?.type === 'password';
      const showsPractice = Boolean(dialog.querySelector('.practice-question'));
      const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
      dialog.close();
      await closed;
      const focusRestored = document.activeElement === settingsButton;
      return { found: true, beforeScrolling, name, description, dialogOpen, settingsClosed, title, guide, masked, showsPractice, focusRestored };
    })()`);
    assert.deepEqual(state, { found: true, beforeScrolling: true, name: label, description: hint, dialogOpen: true,
      settingsClosed: true, title: label, guide: true, masked: true, showsPractice: false, focusRestored: true });
    assert.deepEqual(actions.slice(start), ['status']);
  }

  try {
    nativeTheme.themeSource = 'dark';
    await win.loadFile(path.join(__dirname, 'index.html'));
    win.setSize(410, 550);
    await checkSettingsShortcut('GigaChat setup', 'Optional quiz suggestions. Requires a personal API key.');
    win.setSize(410, 800);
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
      const opening = $('#practice').getAnimations().some((animation) => animation.transitionProperty === 'transform');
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
      const explanationStyle = getComputedStyle($('.giga-result .practice-explanation')).fontStyle;
      const unsafeRendered = Boolean($('.giga-result img'));
      const selectionPreserved = $('.practice-question input').checked;
      const body = $('#practice .study-body');
      const fits = body.scrollWidth <= body.clientWidth;
      button('Next question').click();
      const next = $('.practice-question input').type;
      button('Ask GigaChat').click();
      await wait(() => $('.giga-result pre'));
      const fallback = $('.giga-result').textContent;
      const fallbackPlain = !$('.giga-result b') && !$('.giga-result li');
      const tokenFont = getComputedStyle($('.giga-result .giga-usage')).fontFamily;
      button('Previous question').click();
      const restored = $('.practice-question input').checked;
      const reused = button('Ask GigaChat').disabled && $('.giga-result li')?.textContent === modelAnswer;
      button('Disconnect GigaChat').click();
      await wait(() => button('Ask GigaChat').disabled && button('Disconnect GigaChat').hidden);
      return { opening, local, offlineDisabled, clearedKeyInput, prompt, stopped, modelAnswer, unsafeRendered, selectionPreserved,
        fits, next, restored, reused, fallback, fallbackPlain, explanationStyle, tokenFont };
    };
    const result = await win.webContents.executeJavaScript(`(${smoke.toString()})()`);
    assert.equal(result.opening, true);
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
    assert.match(result.fallback, /<b>SELECT and JOIN<\/b>/);
    assert.match(result.fallback, /output length limit/);
    assert.match(result.fallback, /Tokens reported by GigaChat: 110/);
    assert.equal(result.fallbackPlain, true);
    assert.equal(result.explanationStyle, 'italic');
    assert.match(result.tokenFont, /monospace/);
    assert.equal(key, undefined);
    assert.deepEqual(calls.map(({ target }) => target), ['token', 'models', 'chat', 'chat', 'chat']);
    assert.equal(JSON.parse(calls[3].body).messages[0].content, result.prompt);
    const setup = await win.webContents.executeJavaScript(`(async () => {
      const dialog = document.querySelector('#practice');
      await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished));
      const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
      const activeStyle = getComputedStyle(dialog).transform;
      dialog.close();
      const closing = dialog.getAnimations().some((animation) => animation.transitionProperty === 'transform');
      await closed;
      const keptQuestionDuringClose = Boolean(dialog.querySelector('.practice-question'));
      const button = quizHelpButton();
      document.body.append(button);
      button.click();
      const key = dialog.querySelector('input[type="password"]');
      return {
        open: dialog.open,
        guide: dialog.querySelector('.giga-setup').open,
        masked: key.type === 'password',
        practiceQuiz: Boolean(dialog.querySelector('.practice-question')),
        title: dialog.querySelector('h2').textContent,
        closing,
        activeStyle,
        keptQuestionDuringClose,
      };
    })()`);
    assert.deepEqual(setup, { open: true, guide: true, masked: true, practiceQuiz: false, title: 'GigaChat setup',
      closing: true, activeStyle: 'none', keptQuestionDuringClose: true });
    assert.deepEqual(calls.map(({ target }) => target), ['token', 'models', 'chat', 'chat', 'chat']);
    const navigation = await win.webContents.executeJavaScript(`(() => {
      document.querySelector('#practice').close();
      const about = document.querySelector('#about-btn');
      const back = document.querySelector('#about-back');
      const schedule = document.querySelector('#nav [data-view="schedule"]');
      schedule.click();
      about.click();
      about.click();
      const backVisible = !back.hidden;
      const aboutUnselected = !document.querySelector('#nav [data-view].active');
      back.click();
      return { backVisible, aboutUnselected, backHidden: back.hidden, restored: schedule.classList.contains('active') };
    })()`);
    assert.deepEqual(navigation, { backVisible: true, aboutUnselected: true, backHidden: true, restored: true });
    if (process.env.ULPORTAL_PRACTICE_SCREENSHOT) {
      await win.webContents.executeJavaScript("document.querySelector('#practice .study-body').scrollTop = 0");
      fs.writeFileSync(process.env.ULPORTAL_PRACTICE_SCREENSHOT, (await win.webContents.capturePage()).toPNG());
    }
    lang = 'ru';
    await win.loadFile(path.join(__dirname, 'index.html'));
    win.setSize(410, 550);
    await checkSettingsShortcut('Настройка GigaChat', 'Необязательные подсказки к тестам. Нужен личный ключ API.');
    console.log('GigaChat setup (EN/RU) and practice quiz UI passed');
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
