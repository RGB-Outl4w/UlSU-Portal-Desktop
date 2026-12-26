// Synthetic contract tests for the shared bridge. No WebKit, disk data or network.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('./portal-android.js'), 'utf8');
const base = 'https://portal.ulsu.ru';
const signedOut = { data: '<body class="notloggedin">' };
const dashboard = (id = 41) => ({ data: `<body data-userid="${id}">{"sesskey":"fixture${id}"}` });

function mobile(handlers = {}, prefs = new Map(), cache = new Map()) {
  const methods = [];
  const window = { location: { reload() { methods.push('reload'); } } };
  const success = (result) => {
    const request = { result };
    queueMicrotask(() => request.onsuccess());
    return request;
  };
  const indexedDB = { open: () => success({ transaction: () => ({ objectStore: () => ({
    get: (key) => success(cache.get(key)),
    put: (data, key) => success(cache.set(key, data)),
    clear: () => success(cache.clear()),
  }) }) }) };
  runInNewContext(source, {
    window, indexedDB, document: { addEventListener() {} }, setInterval() {},
    setTimeout: (callback, delay) => { if (!delay) queueMicrotask(callback); },
    btoa, atob, TextDecoder, TextEncoder, T: (s) => s,
    localStorage: {
      getItem: (key) => prefs.get(key) ?? null,
      setItem: (key, value) => prefs.set(key, value),
      removeItem: (key) => prefs.delete(key),
    },
    Capacitor: {
      getPlatform: () => 'ios',
      async nativePromise(plugin, method, args) {
        assert.equal(plugin, 'UlPortal');
        methods.push(method);
        assert.ok(Object.hasOwn(handlers, method), 'Unexpected native method ' + method);
        return handlers[method](args);
      },
    },
  });
  assert.deepEqual(methods, []); // no startup requests
  assert.equal(window.portal.platform, 'ios');
  return { portal: window.portal, methods };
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
