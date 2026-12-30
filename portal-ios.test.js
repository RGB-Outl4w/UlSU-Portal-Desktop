// Synthetic contract tests for the shared bridge. No WebKit, disk data or network.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('./portal-android.js'), 'utf8');
const base = 'https://portal.ulsu.ru';
const signedOut = { data: '<body class="notloggedin">' };
const dashboard = (id = 41) => ({ data: `<body data-userid="${id}">{"sesskey":"fixture${id}"}` });

function mobile(handlers = {}, prefs = new Map(), cache = new Map(), { platform = 'ios', globals, abortClear } = {}) {
  const methods = [];
  const timers = {};
  const window = { location: { reload() { methods.push('reload'); } } };
  const success = (result) => {
    const request = { result };
    queueMicrotask(() => request.onsuccess());
    return request;
  };
  const indexedDB = { open: () => success({ transaction() {
    const tx = { objectStore: () => ({
      get: (key) => success(cache.get(key)),
      put: (data, key) => success(cache.set(key, data)),
      clear() {
        const request = {};
        queueMicrotask(() => {
          request.onsuccess?.();
          if (abortClear) {
            tx.error = Error('clear aborted');
            tx.onabort();
          } else {
            cache.clear();
            tx.oncomplete();
          }
        });
        return request;
      },
    }) };
    return tx;
  } }) };
  runInNewContext(source, {
    window, indexedDB, document: { addEventListener(name, callback) { timers[name] = callback; } },
    setInterval(callback) { timers.interval = callback; },
    setTimeout: (callback, delay) => { if (!delay) queueMicrotask(callback); else timers.startup = callback; },
    btoa, atob, TextDecoder, TextEncoder, T: (s) => s,
    Parse: { fileName: (s) => s },
    ...globals,
    localStorage: {
      getItem: (key) => prefs.get(key) ?? null,
      setItem: (key, value) => prefs.set(key, value),
      removeItem: (key) => prefs.delete(key),
    },
    Capacitor: {
      getPlatform: () => platform,
      async nativePromise(plugin, method, args) {
        assert.equal(plugin, platform === 'android' && method === 'request' ? 'CapacitorHttp' : 'UlPortal');
        methods.push(method);
        assert.ok(Object.hasOwn(handlers, method), 'Unexpected native method ' + method);
        return handlers[method](args);
      },
    },
  });
  assert.deepEqual(methods, []); // no startup requests
  assert.equal(window.portal.platform, platform);
  return { portal: window.portal, methods, timers };
}

test('iOS login cancellation suppresses further prompts until explicit retry', async () => {
  let attempts = 0, authenticated = false, signedIn = 0;
  const sessions = [];
  const { portal } = mobile({
    login() {
      if (++attempts === 1) throw Error('cancelled');
      authenticated = true;
    },
    request: () => authenticated ? dashboard() : signedOut,
  });
  portal.onSignedIn(() => signedIn++);
  portal.onSession((state) => sessions.push(state));
  await assert.rejects(portal.get('/my/'), /cancelled/);
  await assert.rejects(portal.get('/course/'));
  assert.equal(attempts, 1);
  assert.deepEqual(sessions, ['expired']);
  await portal.allowLogin();
  await Promise.all([portal.get('/my/'), portal.get('/course/')]);
  assert.equal(attempts, 2);
  assert.equal(signedIn, 1);
});

test('iOS offline cache survives reopening but clears on account change and offline logout', async () => {
  const prefs = new Map([['theme', 'dark']]), cache = new Map();
  const first = mobile({ request: () => dashboard() }, prefs, cache).portal;
  await first.get('/my/');
  await first.keep('schedule', 'synthetic');
  let online = false;
  const handlers = {
    request() { if (!online) throw Error('no network'); return dashboard(42); },
    clearCookies() {},
  };
  const { portal, methods } = mobile(handlers, prefs, cache);
  assert.equal((await portal.keep('schedule')).data, 'synthetic');
  assert.deepEqual(methods, []);
  await assert.rejects(portal.get('/my/'), /OFFLINE/);
  assert.equal((await portal.get('/my/', 'cache')).data, dashboard().data);
  online = true;
  await assert.rejects(portal.get('/my/', 'live'), /SESSION_CHANGED/);
  assert.equal(methods.at(-1), 'reload');
  const next = mobile(handlers, prefs, cache);
  await next.portal.get('/my/', 'live');
  await assert.rejects(next.portal.keep('schedule'), /NOCACHE/);
  await next.portal.keep('schedule', 'replacement');
  online = false;
  await next.portal.logout();
  await assert.rejects(next.portal.keep('schedule'), /NOCACHE/);
  assert.equal(next.methods.at(-1), 'clearCookies');
  assert.equal(prefs.get('theme'), 'dark');
  assert.equal(await next.portal.poll(), null);
});

test('iOS foreground polling reports expiry without prompting or sending messages', async () => {
  const states = [];
  let expired = false;
  const { portal, methods } = mobile({
    request({ url, method, data }) {
      if (method === 'GET') return dashboard();
      assert.equal(new URL(url).origin, base);
      const { methodname } = data[0];
      assert.match(methodname, /^(message_popup_get_popup_notifications|core_message_get_conversations)$/);
      if (expired) return { data: [{ error: true, exception: { errorcode: 'invalidsesskey' } }] };
      return { data: [{ data: methodname.startsWith('core_')
        ? { conversations: [{ unreadcount: 3 }, { unreadcount: 0 }] } : { unreadcount: 2 } }] };
    },
  });
  portal.onSession((state) => states.push(state));
  await portal.get('/my/');
  assert.deepEqual({ ...await portal.poll() }, { notifications: 2, messages: 1 });
  expired = true;
  assert.equal(await portal.poll(), null);
  assert.deepEqual(states, ['ok', 'expired']);
  assert.equal(await portal.scheduleWidgetWriter(), null);
  assert.deepEqual(methods, Array(5).fill('request'));
});

test('iOS logout invalidates in-flight reads even when cookie cleanup fails', async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const { portal, methods } = mobile({
    request: () => pending,
    clearCookies() { throw Error('cleanup failed'); },
  });
  await portal.keep('grades', 'synthetic');
  const old = portal.get('/my/');
  await assert.rejects(portal.logout(), /cleanup failed/);
  release(dashboard());
  await assert.rejects(old, /SESSION_CHANGED/);
  await assert.rejects(portal.keep('grades'), /NOCACHE/);
  await assert.rejects(portal.get('/my/', 'cache'), /NOCACHE/);
  assert.equal(await portal.poll(), null);
  assert.deepEqual(methods, ['request', 'clearCookies']);
});

test('iOS retries a stale read once but never replays a message write', async () => {
  let posts = 0;
  const sessions = [];
  const { portal } = mobile({
    request({ method }) {
      if (method === 'GET') return dashboard();
      if (++posts === 2) return { data: [{ data: { conversations: [] } }] };
      return { data: [{ error: true, exception: { errorcode: 'invalidsesskey' } }] };
    },
  });
  portal.onSession((state) => sessions.push(state));
  const read = 'core_message_get_conversations';
  const write = 'core_message_send_messages_to_conversation';
  assert.equal((await portal.ajax(read, {})).conversations.length, 0);
  await assert.rejects(portal.ajax(write, {}, 'cache'), /NOCACHE/);
  await assert.rejects(portal.ajax(write, {}), /invalidsesskey/);
  assert.equal(posts, 3);
  assert.deepEqual(sessions, ['expired']);
  const search = 'core_message_message_search_users';
  posts = 0;
  assert.equal((await portal.ajax(search, {})).conversations.length, 0);
  await assert.rejects(portal.ajax(search, {}, 'cache'), /NOCACHE/);
  assert.equal(posts, 2);
});

test('iOS portal files, personal uploads and study reads preserve binary data', async () => {
  const bytes = Buffer.from([0, 1, 128, 254, 255]);
  const url = base + '/pluginfile.php/1/sample.pdf';
  const { portal, methods } = mobile({
    request(req) {
      if (req.url === base + '/my/') return dashboard();
      if (req.method === 'POST') {
        assert.equal(req.url, base + '/repository/repository_ajax.php?action=upload');
        assert.equal(req.dataType, 'formData');
        const file = req.data.find((f) => f.type === 'base64File');
        assert.deepEqual(Buffer.from(file.value, 'base64'), bytes);
        return { data: '{"file":"sample.pdf"}' };
      }
      assert.equal(req.url, url);
      assert.equal(req.responseType, 'arraybuffer');
      return { headers: { 'Content-Type': 'application/pdf' }, data: bytes.toString('base64') };
    },
    save({ name, data, open, type }) {
      assert.equal(open, true);
      assert.equal(type, 'application/pdf');
      assert.deepEqual(Buffer.from(data, 'base64'), bytes);
      return { name };
    },
    studyRead: () => ({ url, type: 'application/pdf', data: bytes.toString('base64') }),
  });
  await assert.rejects(portal.file(base + '.invalid/sample.pdf'), /not a portal file/);
  assert.deepEqual(methods, []);
  assert.equal(await portal.download(url, 'sample.pdf'), 'sample.pdf');
  assert.deepEqual(Buffer.from((await portal.studyRead('test', url)).bytes), bytes);
  await portal.upload({ itemid: 42, filepath: '/', name: 'sample.pdf', bytes });
});

test('iOS checks releases without requesting the Android installer or sending portal state', async () => {
  const { portal, methods } = mobile({
    info: () => ({ version: '1.3.5', ios: '17' }),
    request({ url, headers, method }) {
      assert.equal(url, 'https://api.github.com/repos/RGB-Outl4w/UlSU-Portal-Desktop/releases/latest');
      assert.equal(method, 'GET');
      assert.deepEqual(Object.keys(headers).sort(), ['Accept', 'User-Agent']);
      return { data: { tag_name: 'v1.3.6', assets: [
        { name: 'ULSU-Portal-Android-1.3.6.apk', digest: 'sha256:' + '0'.repeat(64) },
      ] } };
    },
  });
  const release = await portal.checkUpdate();
  assert.equal(release.update, true);
  assert.equal(release.asset, false);
  assert.equal(await portal.installUpdate(), 'unsupported');
  assert.deepEqual(methods, ['info', 'request']);
});

test('iOS Beta 1 reads the beta channel but never selects an APK', async () => {
  const { portal } = mobile({
    info: () => ({ version: '1.3.5-beta.1', ios: '17' }),
    request({ url }) {
      assert.equal(url, 'https://api.github.com/repos/RGB-Outl4w/UlSU-Portal-Desktop/releases?per_page=20');
      return { data: [
        { tag_name: 'v1.3.5', draft: true },
        { tag_name: 'v1.3.4' },
        { tag_name: 'v1.3.5-beta.2', assets: [
          { name: 'ULSU-Portal-Android-1.3.5-beta.2.apk', digest: 'sha256:' + '0'.repeat(64) },
        ] },
      ] };
    },
  });
  const result = await portal.checkUpdate();
  assert.equal(result.latest, '1.3.5-beta.2');
  assert.equal(result.update, true);
  assert.equal(result.asset, false);
});

test('iOS honors explicit study commands and theme changes without fetching portal data', async () => {
  const { portal, methods } = mobile({
    theme({ mode }) { assert.equal(mode, 'dark'); },
    gigaChat(args) {
      assert.deepEqual({ ...args }, { action: 'study', prompt: 'Synthetic paragraph', confirmed: true });
      return { message: 'Synthetic response' };
    },
    studyRead() { throw Error('STUDY_EXPIRED'); },
    studyCancel({ id }) { assert.equal(id, 'synthetic'); },
  });
  const sessions = [];
  portal.onSession((state) => sessions.push(state));
  await portal.theme('dark');
  await assert.rejects(portal.studyRead('synthetic', base + '/mod/page/view.php?id=4'), /STUDY_EXPIRED/);
  assert.deepEqual(sessions, ['expired']);
  await portal.studyCancel('synthetic');
  assert.deepEqual(methods, ['theme', 'studyRead', 'studyCancel']);
  const reply = await portal.gigaChat('study', { prompt: 'Synthetic paragraph', confirmed: true, action: 'connect' });
  assert.equal(reply.message, 'Synthetic response');
});

function deferred() {
  let resolve;
  const promise = new Promise((ok) => { resolve = ok; });
  return { promise, resolve };
}

for (const platform of ['ios', 'android']) {
  const adapter = (handlers, globals) => mobile(handlers, undefined, undefined, { platform, globals });

  test(`${platform} a stale write rejection never expires a newer session or resends`, async () => {
    let posts = 0, pages = 0;
    const sent = deferred(), reply = deferred(), sessions = [];
    const { portal } = adapter({
      request({ method }) {
        if (method === 'GET') return { data: dashboard().data.replace('fixture41', 'fixture' + ++pages) };
        posts++;
        sent.resolve();
        return reply.promise;
      },
    });
    portal.onSession(state => sessions.push(state));
    const result = portal.ajax('core_message_send_instant_messages', {});
    await sent.promise;
    await portal.get('/my/', 'live');
    reply.resolve({ data: [{ error: true, errorcode: 'invalidsesskey' }] });
    await assert.rejects(result, /invalidsesskey/);
    assert.equal(posts, 1);
    assert.deepEqual(sessions, []);
  });

  test(`${platform} coalesces cold dashboard reads while keeping live checks and writes independent`, async () => {
    let dashboards = 0, posts = 0;
    const { portal } = adapter({
      request({ url, method, data }) {
        if (method === 'GET') {
          assert.equal(url, base + '/my/');
          dashboards++;
          return dashboard();
        }
        posts++;
        if (url.includes('/lib/ajax/')) {
          if (data[0].methodname.includes('_send_')) return { data: [{ error: true, errorcode: 'invalidsesskey' }] };
          return { data: [{ data: [] }] };
        }
        return { data: '{}' };
      },
    });
    await Promise.all([
      portal.get('/my/'), portal.ajax('core_message_get_conversations', {}),
      portal.upload({ itemid: 42, filepath: '/', name: 'file.bin', bytes: new Uint8Array(1) }),
      portal.post('/mod/assign/view.php', {}), portal.post('/mod/assign/view.php', {}),
      portal.get('/my/', 'live'),
    ]);
    assert.equal(dashboards, 2);
    assert.equal(posts, 4);
    await portal.get('/my/');
    assert.equal(dashboards, 3);
    await assert.rejects(portal.ajax('core_message_send_messages_to_conversation', {}), /invalidsesskey/);
    assert.equal(posts, 5);
    assert.equal(dashboards, 3);
  });

  test(`${platform} automatic checks share one poll and overlapping user actions get one fresh result`, async () => {
    let checks = 0;
    const first = deferred(), updates = [];
    const check = () => ++checks === 1 ? first.promise : 2;
    const { portal, timers } = adapter({
      request: async ({ method, data }) => {
        if (method === 'GET') return dashboard();
        return { data: [{ data: data[0].methodname.startsWith('core_')
          ? { conversations: [] } : { unreadcount: await check() } }] };
      },
      poll: async () => ({ session: 'ok', notifications: await check(), messages: 0 }),
      askNotifications() {},
    });
    portal.onUnread(({ notifications }) => updates.push(notifications));
    await portal.get('/my/');
    timers.startup();
    timers.visibilitychange();
    timers.interval();
    assert.equal(checks, 1);
    const refresh = Promise.all([portal.poll(), portal.poll()]);
    first.resolve(1);
    assert.deepEqual((await refresh).map((r) => r.notifications), [2, 2]);
    assert.equal(checks, 2);
    assert.deepEqual(updates, [2]);
  });

  test(`${platform} logout drops stale polls and dashboard results and blocks writes and cache reads`, async () => {
    const old = deferred(), clearing = deferred(), states = [];
    let delayed = false, writes = 0;
    const { portal, timers } = adapter({
      request: async ({ url, method }) => {
        if (url.includes('/login/logout.php')) return { data: '' };
        if (method === 'GET') return delayed ? old.promise : dashboard();
        if (url.includes('/lib/ajax/')) return old.promise;
        writes++;
      },
      poll: () => old.promise, clearCookies: () => clearing.promise, clearScheduleWidget() {},
    });
    portal.onSession((state) => states.push(state));
    await portal.get('/my/');
    await portal.keep('schedule', 'original');
    delayed = true;
    const poll = portal.poll();
    timers.interval();
    const read = portal.get('/my/');
    const logout = portal.logout();
    assert.equal(portal.logout(), logout);
    await assert.rejects(portal.keep('schedule'), /NOCACHE/);
    await assert.rejects(portal.post('/mod/assign/view.php', {}), /SESSION_CHANGED/);
    clearing.resolve();
    await logout;
    old.resolve({ ...dashboard(), session: 'expired' });
    assert.equal(await poll, null);
    await assert.rejects(read, /SESSION_CHANGED/);
    await assert.rejects(portal.get('/my/', 'cache'), /NOCACHE/);
    assert.equal(writes, 0);
    assert.deepEqual(states, []);
  });

  test(`${platform} logout cannot revive a pending sign-in or send a queued form as the next user`, async () => {
    const signingIn = deferred(), release = deferred(), updates = [];
    let active = false;
    const { portal, methods } = adapter({
      request: () => active ? dashboard(42) : signedOut,
      login() { signingIn.resolve(); return release.promise; },
      clearCookies() {}, clearScheduleWidget() {},
    });
    portal.onSignedIn(() => updates.push('signed-in'));
    portal.onSession((state) => updates.push(state));
    const form = portal.post('/mod/assign/view.php', {});
    await signingIn.promise;
    await portal.logout();
    active = true;
    await portal.get('/my/');
    release.resolve();
    await assert.rejects(form, /SESSION_CHANGED/);
    assert.equal(methods.filter((m) => m === 'request').length, 2);
    assert.deepEqual(updates, []);
  });

  test(`${platform} clearing the cache separates old and new dashboard requests`, async () => {
    const old = deferred();
    let n = 0;
    const { portal } = adapter({
      request: () => ++n === 1 ? old.promise : dashboard(), clearScheduleWidget() {},
    });
    const read = portal.get('/my/');
    await portal.clearCache();
    await portal.get('/my/');
    old.resolve({ data: dashboard().data + ' stale' });
    await read;
    assert.equal((await portal.get('/my/', 'cache')).data, dashboard().data);
    assert.equal(n, 2);
  });

  test(`${platform} a failed cache clear on logout or account change isolates old data across reloads`, async () => {
    for (const logout of [false, true]) {
      let owner = 41;
      const prefs = new Map(), cache = new Map();
      const handlers = { request: () => dashboard(owner), clearCookies() {}, clearScheduleWidget() {} };
      const { portal, methods } = mobile(handlers, prefs, cache, { platform, abortClear: true });
      await portal.get('/my/');
      await portal.keep('grades', 'old');
      owner = 42;
      await assert.rejects(logout ? portal.logout() : portal.get('/my/', 'live'), /clear aborted/);
      assert.equal(methods.at(-1), 'reload');
      await assert.rejects(portal.keep('grades'), /NOCACHE/);
      const next = mobile(handlers, prefs, cache, { platform }).portal;
      assert.equal(await next.get('/my/'), dashboard(42).data);
      await assert.rejects(next.keep('grades'), /NOCACHE/);
      await next.keep('grades', 'new');
      assert.equal(cache.get('["keep","grades"]').data, 'old');
      assert.notEqual(prefs.get(platform + 'CacheOwner'), '42');
      await next.clearCache();
      assert.equal(cache.size, 0);
      assert.equal(prefs.get(platform + 'CacheOwner'), '42');
      await next.keep('grades', 'new');
      assert.equal((await next.keep('grades')).data, 'new');
    }
  });

  test(`${platform} a new owner clears the offline cache and blocks the previous session`, async () => {
    const previous = deferred(), cache = new Map(), prefs = new Map();
    const { portal, methods } = mobile({
      request({ url }) {
        if (url.endsWith('/other')) return previous.promise;
        if (url.endsWith('/course/')) return { data: '<body><li data-userid="123">' };
        return dashboard(url.endsWith('/my/') ? 41 : 42);
      },
      clearScheduleWidget() {},
    }, prefs, cache, { platform });
    await portal.get('/my/');
    await portal.get('/course/');
    await portal.keep('grades', 'synthetic');
    const read = portal.get('/other');
    await assert.rejects(portal.get('/new-owner', 'live'), /SESSION_CHANGED/);
    assert.equal(methods.at(-1), 'reload');
    previous.resolve(dashboard());
    await assert.rejects(read, /SESSION_CHANGED/);
    assert.equal(cache.size, 0);
    assert.equal(prefs.get(platform + 'CacheOwner'), '42');
    assert.equal(methods.includes('clearScheduleWidget'), platform === 'android');
  });

  test(`${platform} saves base64 directly for downloads and folders, still inspecting login and error pages`, async () => {
    const url = base + '/pluginfile.php/1/document.pdf', saves = [];
    const data = Buffer.alloc(256 * 1024, 201).toString('base64');
    let response = { headers: { 'Content-Type': 'Text/HTML; charset=utf-8' }, data: btoa(signedOut.data) };
    let decodes = 0, encodes = 0;
    class Bytes extends Uint8Array {
      static fromBase64(s) { decodes++; return Bytes.from(Buffer.from(s, 'base64')); }
      toBase64() { encodes++; return Buffer.from(this).toString('base64'); }
    }
    const { portal } = adapter({
      request: ({ url: requestUrl }) => requestUrl === url ? response : dashboard(),
      login() { response = { headers: { 'Content-Type': 'application/pdf' }, data }; },
      save(args) { saves.push(args); return { name: args.name }; },
    }, { Uint8Array: Bytes, atob: assert.fail, btoa: assert.fail });
    await portal.download(url, 'document.pdf');
    await portal.saveFolder('folder', [{ url, path: ['sub', 'document.pdf'] }]);
    assert.equal(saves.length, 2);
    assert.ok(saves.every((item) => item.data === data && item.type === 'application/pdf'));
    assert.equal(saves[0].open, true);
    assert.equal(saves[1].open, false);
    assert.equal(saves[1].dir, 'folder/sub');
    assert.deepEqual([decodes, encodes], [1, 0]); // just the login page
    const file = await portal.file(url);
    assert.equal(file.bytes.byteLength, 256 * 1024);
    await portal.saveData('copy.pdf', file.bytes);
    assert.deepEqual([decodes, encodes], [2, 1]);
    assert.ok(saves[2].data === data);
    response = { headers: { 'content-type': 'text/html' }, data: btoa('<body>error</body>') };
    await assert.rejects(portal.download(url, 'error.pdf'), /страницу/);
    await assert.rejects(portal.download(base + '.invalid/file', 'foreign.pdf'), /not a portal file/);
    assert.equal(saves.length, 3);
  });

  test(`${platform} an expired file retries login once and a failed native save stops the folder`, async () => {
    const url = base + '/pluginfile.php/3/file.bin';
    let active = false;
    const { portal, methods } = adapter({
      request({ url: target }) {
        if (target !== url) return dashboard();
        return active ? { data: 'AQID' } : { headers: { 'content-type': 'text/html' }, data: btoa(signedOut.data) };
      },
      login() {}, save() { throw Error('disk full'); },
    });
    await assert.rejects(portal.download(url, 'file.bin'), /Вход отменён/);
    assert.equal(methods.filter((m) => m === 'login').length, 1);
    assert.equal(methods.includes('save'), false);
    active = true;
    const start = methods.length;
    await assert.rejects(portal.saveFolder('folder', [
      { url, path: ['first.bin'] }, { url, path: ['second.bin'] },
    ]), /disk full/);
    assert.deepEqual(methods.slice(start), ['request', 'save']);
  });
}

test('Android recognizes a legacy dashboard owner and retains the same student’s cache and widget on upgrade', async () => {
  for (const id of [41, 42]) {
    const cache = new Map([
      ['["get","/my/"]', dashboard()],
      ['["keep","schedule"]', { data: 'synthetic' }],
    ]);
    const prefs = new Map();
    const { portal, methods } = mobile({ request: () => dashboard(id), clearScheduleWidget() {} }, prefs, cache, { platform: 'android' });
    assert.equal((await portal.keep('schedule')).data, 'synthetic');
    assert.deepEqual(methods, []);
    if (id === 41) {
      await portal.get('/my/');
      assert.equal((await portal.keep('schedule')).data, 'synthetic');
    } else {
      await assert.rejects(portal.get('/my/'), /SESSION_CHANGED/);
      assert.equal(cache.size, 0);
    }
    assert.equal(prefs.get('androidCacheOwner'), String(id));
    assert.equal(methods.filter(m => m === 'clearScheduleWidget').length, id === 41 ? 0 : 1);
  }
});

test('Older WebViews preserve byte and JSON responses without typed array base64 methods', async () => {
  class LegacyBytes extends Uint8Array { static fromBase64 = undefined; }
  const saves = [], url = base + '/pluginfile.php/2/fixture';
  let response = { data: 'AAF//w==' };
  const { portal } = mobile({
    request: () => response,
    save({ name, data }) { saves.push(Buffer.from(data, 'base64')); return { name }; },
  }, undefined, undefined, { platform: 'android', globals: { Uint8Array: LegacyBytes } });
  const { bytes } = await portal.file(url);
  assert.deepEqual([...bytes], [0, 1, 127, 255]);
  await portal.saveData('file.bin', bytes);
  response = { headers: { 'Content-Type': 'application/json' }, data: { number: 42 } };
  await portal.download(url, 'fixture.json', false);
  assert.deepEqual(saves, [Buffer.from(bytes), Buffer.from('{"number":42}')]);
});
