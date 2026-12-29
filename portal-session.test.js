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
