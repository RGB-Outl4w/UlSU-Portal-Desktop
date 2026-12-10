// Run with npx electron portal-quiz.electron.test.js.
const assert = require('node:assert/strict');
const { app, BrowserWindow, ipcMain } = require('electron');
const { createPortalQuizWindows } = require('./portal-quiz-window');

const origin = 'https://portal.ulsu.ru';
const attempt = `${origin}/mod/quiz/attempt.php?attempt=42`;
const good = `<form id="responseform"><div class="que multichoice">
  <div class="qtext">Which key<br>identifies a row?<span style="display:none">hidden signal</span></div>
  <div class="answer">
    <input id="a" type="radio" name="choice" value="private-value" checked><label for="a">Foreign key</label>
    <input id="b" type="radio" name="choice"><label for="b"><span class="answernumber">B.</span>Primary key</label>
  </div></div></form>`;
const fixture = '<!doctype html><meta charset="utf-8"><title>Synthetic quiz</title>' + good;
const timer = setTimeout(() => { console.error('Quiz integration timed out'); app.exit(1); }, 20000);

app.whenReady().then(async () => {
  const reviews = [];
  let accent = '#ffe186';
  const windows = createPortalQuizWindows(ipcMain, async (action, args) => {
    if (action === 'status') return { connected: true };
    if (action === 'reviewPortal') {
      reviews.push(args.snapshot);
      return { choices: [1], explanation: 'A primary key uniquely identifies a row.', tokens: 80 };
    }
    return {};
  }, () => 'en', () => accent);
  const win = new BrowserWindow({
    show: false, width: 900, height: 760,
    webPreferences: { preload: windows.preload, contextIsolation: true, sandbox: true },
  });
  windows.attach(win);
  const contents = win.webContents;
  const cdp = contents.debugger;
  cdp.attach('1.3');
  const command = (method, params) => cdp.sendCommand(method, params);
  cdp.on('message', async (_event, method, params) => {
    if (method !== 'Fetch.requestPaused') return;
    await command('Fetch.fulfillRequest', {
      requestId: params.requestId,
      responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
      body: Buffer.from(fixture).toString('base64'),
    });
  });
  await command('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await win.loadURL(attempt);
  win.showInactive();
  await command('DOM.enable');
  await command('CSS.enable');
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });

  function find(node, id) {
    if (node.attributes?.some((value, i) => value === 'id' && i % 2 === 0 && node.attributes[i + 1] === id)) return node;
    for (const child of [...(node.children || []), ...(node.shadowRoots || [])]) {
      const match = find(child, id);
      if (match) return match;
    }
    return null;
  }
  async function node(id) {
    const { root } = await command('DOM.getDocument', { depth: -1, pierce: true });
    return find(root, id);
  }
  async function html(id) {
    const match = await node(id);
    return match && (await command('DOM.getOuterHTML', { nodeId: match.nodeId })).outerHTML;
  }
  async function until(fn) {
    for (let i = 0; i < 80; i++) {
      const value = await fn();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.fail('Expected assistant UI did not appear');
  }
  async function center(id) {
    const { nodeId } = await until(() => node(id));
    const { model } = await command('DOM.getBoxModel', { nodeId });
    return { x: (model.border[0] + model.border[4]) / 2, y: (model.border[1] + model.border[5]) / 2 };
  }
  async function launcherStyle(property) {
    const { children } = await until(() => node('lab-toggle'));
    const { computedStyle } = await command('CSS.getComputedStyleForNode', { nodeId: children[0].nodeId });
    return computedStyle.find(({ name }) => name === property).value;
  }
  async function click(id) {
    const { x, y } = await center(id);
    await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x, y });
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x, y });
  }

  assert.equal(await contents.executeJavaScript('typeof ulPortalQuiz'), 'undefined');
  await until(() => node('lab-toggle'));
  assert.equal(await launcherStyle('background-color'), 'rgb(255, 225, 134)');
  assert.equal(await launcherStyle('color'), 'rgb(0, 0, 0)');
  const start = await center('lab-toggle');
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...start });
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...start });
  await until(async () => (await launcherStyle('transform')).startsWith('matrix(0.93,'));
  const drop = { x: start.x - 125, y: start.y - 115 };
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, ...drop });
  await until(async () => (await launcherStyle('transform')).startsWith('matrix(1.08,'));
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...drop });
  await until(async () => (await launcherStyle('transform')) === 'none');
  assert.deepEqual(await center('lab-toggle'), drop);
  assert.match(await html('lab-toggle'), /aria-expanded="false"/);
  await click('lab-toggle');
  await until(async () => (await html('lab-toggle'))?.includes('aria-expanded="true"'));
  const preview = await until(async () => {
    const value = await html('lab-prompt');
    return value?.includes('Primary key') && value;
  }).catch(async (error) => { throw new Error(await html('lab-status'), { cause: error }); });
  assert.match(preview, /Which key identifies a row\?/);
  assert.doesNotMatch(preview, /hidden signal|private-value|B\./);
  assert.equal(reviews.length, 0);
  await click('lab-review');
  await until(async () => (await html('lab-result'))?.includes('A primary key uniquely identifies a row.'));
  assert.equal(reviews.length, 1);
  assert.equal(await contents.executeJavaScript('document.querySelector("#a").checked && !document.querySelector("#b").checked'), true);
  await click('lab-close');
  await click('lab-toggle');
  assert.match(await html('lab-result'), /Primary key/);
  assert.equal(reviews.length, 1);

  await click('lab-close');
  await contents.executeJavaScript(`document.querySelector('.que').after(document.querySelector('.que').cloneNode(true)); 0`);
  await click('lab-toggle');
  await until(async () => (await html('lab-status'))?.includes('one visible choice question'));
  assert.match(await html('lab-review'), /disabled/);
  assert.equal(reviews.length, 1);

  // Synthetic navigation is intercepted as well, including unrelated Moodle routes.
  await win.loadURL(`${origin}/mod/quiz/review.php?attempt=42`);
  assert.equal(await node('lab-toggle'), null);
  assert.equal(reviews.length, 1);
  accent = '#0d45ca';
  await win.loadURL(attempt);
  assert.equal(await launcherStyle('background-color'), 'rgb(13, 69, 202)');
  assert.equal(await launcherStyle('color'), 'rgb(255, 255, 255)');
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  assert.equal(await launcherStyle('transition-duration'), '0s');
  win.destroy();
  console.log('Portal quiz Electron integration passed');
}).catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => { clearTimeout(timer); app.exit(process.exitCode || 0); });
