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
const menu = '<select><option value="0">Choose...</option><option value="hidden-id-1">First</option>'
  + '<option value="hidden-id-2" selected>Second</option></select>';
const matching = '<form id="responseform"><div class="que match"><div class="qtext">Match the terms</div>'
  + '<table class="answer"><tr><td class="text">Alpha</td><td>' + menu + '</td></tr>'
  + '<tr><td class="text">Beta</td><td>' + menu + '</td></tr></table></div></form>';
const short = '<form id="responseform"><div class="que shortanswer"><div class="qtext">Name the measure</div>'
  + '<input type="text" value="My draft" id="draft"></div></form>';
const timer = setTimeout(() => { console.error('Quiz integration timed out'); app.exit(1); }, 20000);

app.whenReady().then(async () => {
  const reviews = [];
  const recoveries = [];
  const requests = [];
  let accent = '#ffe186';
  const windows = createPortalQuizWindows(ipcMain, async (action, args) => {
    if (action === 'status') return { connected: true };
    if (action === 'reviewPortal') {
      reviews.push(args.snapshot);
      if (args.snapshot.kind === 'match') return { choices: [0, 1] };
      if (args.snapshot.kind === 'short') return { answerText: 'Entropy' };
      return { choices: [1], explanation: 'A primary key uniquely identifies a row.', tokens: 80 };
    }
    return {};
  }, () => 'en', () => accent, async (_win, copy, target) => {
    recoveries.push({ title: copy.databaseTitle, target });
    return 'retry';
  });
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
    const request = params.request;
    if (request.url.includes('/mod/quiz/')) requests.push([request.method, request.url, request.postData]);
    const failed = request.url.includes('processattempt.php') || request.url.includes('fail=1');
    await command('Fetch.fulfillRequest', {
      requestId: params.requestId,
      responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
      body: Buffer.from(failed ? '<div>Error reading from database</div>'.repeat(2)
        : fixture.replace(good, params.request.url.includes('page=1') ? matching
        : params.request.url.includes('page=2') ? short : good)).toString('base64'),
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
  async function bounds(id) {
    const { nodeId } = await until(() => node(id));
    const { model } = await command('DOM.getBoxModel', { nodeId })
      .catch((cause) => { throw new Error(`Could not measure #${id}`, { cause }); });
    const [left, top, , , right, bottom] = model.border;
    return { left, top, right, bottom };
  }
  async function center(id) {
    const { left, top, right, bottom } = await bounds(id);
    return { x: (left + right) / 2, y: (top + bottom) / 2 };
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
  await until(async () => (await launcherStyle('transition-duration')).includes('0.14s'));
  const start = await center('lab-toggle');
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...start });
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...start });
  await until(async () => (await launcherStyle('transform')).startsWith('matrix(0.93,'));
  const drop = { x: start.x - 445, y: start.y - 115 };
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
  assert.match(await html('lab-disclose'), /aria-expanded="false"/);
  await click('lab-disclose');
  assert.match(await html('lab-disclose'), /aria-expanded="true"/);
  await click('lab-disclose');
  assert.match(await html('lab-disclose'), /aria-expanded="false"/);
  await click('lab-review');
  await until(async () => (await html('lab-result'))?.includes('A primary key uniquely identifies a row.'));
  assert.equal(reviews.length, 1);
  assert.equal(await contents.executeJavaScript('document.querySelector("#a").checked && !document.querySelector("#b").checked'), true);

  const dockedBottom = await contents.executeJavaScript('document.documentElement.clientHeight - 76');
  const before = await until(async () => {
    const box = await bounds('lab-panel');
    return box.bottom === dockedBottom && box;
  });
  const handle = await center('lab-resize');
  const enlarged = { x: handle.x + 45, y: handle.y - 80 };
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...handle });
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...handle });
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, ...enlarged });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...enlarged });
  const grown = await bounds('lab-panel');
  assert.deepEqual({ ...grown, top: before.top }, before);
  assert.ok(Math.abs(grown.top - (before.top - 80)) < 1);
  for (const [key, distance] of [['ArrowUp', 24], ['ArrowDown', 0]]) {
    await command('Input.dispatchKeyEvent', { type: 'keyDown', key });
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key });
    assert.deepEqual(await bounds('lab-panel'), { ...grown, top: grown.top - distance });
  }

  const moved = { x: drop.x - 70, y: drop.y + 30 };
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...drop });
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...drop });
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, ...moved });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...moved });
  assert.deepEqual(await center('lab-toggle'), moved);
  assert.deepEqual(await bounds('lab-panel'), grown);
  await click('lab-close');
  await until(async () => /^<aside[^>]*\bhidden/.test(await html('lab-panel')));
  await click('lab-toggle');
  assert.match(await html('lab-result'), /Primary key/);
  assert.equal(reviews.length, 1);

  await click('lab-close');
  await until(async () => /^<aside[^>]*\bhidden/.test(await html('lab-panel')));
  await contents.executeJavaScript(`document.querySelector('.que').after(document.querySelector('.que').cloneNode(true)); 0`);
  await click('lab-toggle');
  await until(async () => (await html('lab-status'))?.includes('cannot be previewed'));
  assert.match(await html('lab-review'), /disabled/);
  assert.equal(reviews.length, 1);

  await win.loadURL(attempt + '&page=1');
  await until(async () => (await html('lab-prompt'))?.includes('A. Alpha'));
  assert.deepEqual(await center('lab-toggle'), moved);
  await until(async () => (await bounds('lab-panel')).top === grown.top);
  assert.doesNotMatch(await html('lab-prompt'), /Choose\.\.\.|hidden-id/);
  await click('lab-review');
  await until(async () => (await html('lab-result'))?.includes('Beta → Second'));
  if (process.env.ULPORTAL_QUIZ_SCREENSHOT) {
    await new Promise((resolve) => setTimeout(resolve, 220));
    require('node:fs').writeFileSync(process.env.ULPORTAL_QUIZ_SCREENSHOT, (await contents.capturePage()).toPNG());
  }
  assert.equal(await contents.executeJavaScript('document.querySelector("select").selectedIndex'), 2);

  await win.loadURL(attempt + '&page=2');
  await until(async () => (await html('lab-prompt'))?.includes('Name the measure'));
  assert.doesNotMatch(await html('lab-prompt'), /My draft/);
  await click('lab-review');
  await until(async () => (await html('lab-result'))?.includes('Entropy'));
  assert.equal(await contents.executeJavaScript('document.querySelector("#draft").value'), 'My draft');

  // Synthetic navigation is intercepted as well, including unrelated Moodle routes.
  await win.loadURL(`${origin}/mod/quiz/review.php?attempt=42`);
  assert.equal(await node('lab-toggle'), null);
  assert.equal(reviews.length, 3);
  accent = '#0d45ca';
  await win.loadURL(attempt);
  assert.equal(await launcherStyle('background-color'), 'rgb(13, 69, 202)');
  assert.equal(await launcherStyle('color'), 'rgb(255, 255, 255)');
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  assert.equal(await launcherStyle('transition-duration'), '0s');

  win.setContentSize(884, 360);
  await until(async () => (await contents.executeJavaScript('innerHeight')) === 360
    && (await bounds('lab-toggle')).bottom <= 360);
  await click('lab-toggle');
  await until(async () => (await html('lab-prompt'))?.includes('Primary key'));
  await click('lab-disclose');
  const { nodeId: panelId } = await node('lab-panel');
  const { nodeId: bodyId } = await command('DOM.querySelector', { nodeId: panelId, selector: '.body' });
  const { object } = await command('DOM.resolveNode', { nodeId: bodyId });
  const { result } = await command('Runtime.callFunctionOn', {
    objectId: object.objectId,
    functionDeclaration: `function () {
      const thumb = getComputedStyle(this, '::-webkit-scrollbar-thumb');
      this.scrollTop = 100;
      return { radius: thumb.borderRadius, clip: thumb.backgroundClip, canScroll: this.scrollTop > 0 };
    }`,
    returnByValue: true,
  });
  assert.deepEqual(result.value, { radius: '10px', clip: 'padding-box', canScroll: true });
  const overview = origin + '/mod/quiz/view.php?id=54';
  await win.loadURL(overview + '&sesskey=discard');
  requests.length = 0;
  const post = origin + '/mod/quiz/processattempt.php?attempt=42&finishattempt=1';
  await win.loadURL(post, { postData: [{ type: 'rawData', bytes: Buffer.from('answer=synthetic') }] });
  await until(() => contents.getURL() === overview);
  assert.deepEqual(requests.map(([method, url]) => [method, url]), [['POST', post], ['GET', overview]]);
  assert.equal(requests[1][2], undefined);
  assert.equal(recoveries.length, 1);
  assert.equal(recoveries[0].target, overview);
  await win.loadURL(attempt + '&cmid=invalid&fail=1&sesskey=private');
  await until(() => contents.getURL() === origin + '/my/');
  assert.equal(recoveries[1].target, origin + '/my/');
  win.destroy();
  console.log('Portal quiz Electron integration passed');
}).catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => { clearTimeout(timer); app.exit(process.exitCode || 0); });
