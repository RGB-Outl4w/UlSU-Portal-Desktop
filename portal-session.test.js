// node --test portal-session.test.js. Each phase launches a new Electron process.
const assert = require('node:assert/strict');
const { installSessionPolicy, flushOnQuit, remember } = require('./portal-session');

if (!process.versions.electron) {
  const { test } = require('node:test');
  const { spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  test('only implicit portal session lifetimes change', () => {
    const session = 'MoodleSession=fixture; Path=/; Secure; HttpOnly; SameSite=Lax';
    assert.equal(remember(session), session + '; Max-Age=2592000');
    for (const header of ['Other=fixture', 'MoodleSession=; Path=/', 'MoodleSession=""',
      session + '; Max-Age=0', session + '; expires=Wed, 01 Jan 2031 00:00:00 GMT',
      session + '; Domain=example.org', session + '; Discard']) {
      assert.equal(remember(header), header);
    }
  });

  test('an unrelated origin cannot replace the portal cookie', () => {
    let intercept;
    installSessionPolicy({
      cookies: { on() {} },
      webRequest: { onHeadersReceived(filter, handler) {
        assert.deepEqual(filter.urls, ['https://portal.ulsu.ru/*']);
        intercept = handler;
      } },
    });
    const responseHeaders = { 'Set-Cookie': ['MoodleSession=fixture; Path=/; Secure'] };
    intercept({ url: 'https://portal.ulsu.ru.example.org/', responseHeaders },
      result => assert.deepEqual(result, {}));
    assert.equal(responseHeaders['Set-Cookie'][0], 'MoodleSession=fixture; Path=/; Secure');
  });

  test('repeated quits wait for a single flush', async () => {
    const app = new (require('node:events').EventEmitter)();
    let closed = 0, release, flushes = 0;
    app.quit = () => closed++;
    flushOnQuit(app, () => new Promise(resolve => { flushes++; release = resolve; }));
    for (let i = 0; i < 2; i++) {
      let prevented = false;
      app.emit('before-quit', { preventDefault() { prevented = true; } });
      assert.equal(prevented, true);
    }
    assert.equal(flushes, 1);
    assert.equal(closed, 0);
    release();
    await Promise.resolve();
    assert.equal(closed, 1);
    assert.equal(app.listenerCount('before-quit'), 0);
  });

  test('Electron partition survives immediate quit, rotation and explicit logout', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ulportal-session-'));
    try {
      for (const phase of ['login', 'rotate', 'logout', 'empty']) {
        const run = spawnSync(require('electron'), [__filename, '--user-data-dir=' + dir], {
          env: { ...process.env, UL_SESSION_TEST: dir, UL_PHASE: phase },
          timeout: 30000, encoding: 'utf8',
        });
        assert.equal(run.status, 0, phase + ' failed: ' + run.stderr.slice(-500));
      }
    } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
  });
} else {
  const { app, session } = require('electron');
  const http = require('node:http');
  const dir = process.env.UL_SESSION_TEST;
  if (!dir) throw Error('Run via node --test');
  app.setPath('userData', dir);
  app.whenReady().then(async () => {
    const phase = process.env.UL_PHASE;
    const server = http.createServer((request, response) => {
      const value = phase === 'logout' ? '; Max-Age=0' : phase;
      response.setHeader('Set-Cookie', ['MoodleSession=' + value + '; Path=/; HttpOnly; SameSite=Lax', 'Unrelated=temporary; Path=/']);
      response.end('fixture');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const ses = session.fromPartition('persist:ulsu');
    flushOnQuit(app, installSessionPolicy(ses, origin));
    const prior = await ses.cookies.get({ url: origin });
    const expected = { rotate: 'login', logout: 'rotate' }[phase];
    assert.equal(prior.length, expected ? 1 : 0);
    if (expected) {
      assert.equal(prior[0].value, expected);
      assert.ok(prior[0].httpOnly && prior[0].hostOnly && prior[0].sameSite === 'lax');
      assert.ok(Math.abs(prior[0].expirationDate - Date.now() / 1000 - 2592000) < 120);
    }
    if (phase !== 'empty') await (await ses.fetch(origin)).text();
    server.close();
    app.quit();
  }).catch(error => { console.error(error); app.exit(1); });
}
