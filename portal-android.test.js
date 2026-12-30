const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

test('Android mirrors changed preferences synchronously and retries a failed commit', () => {
  class Storage {
    setItem(key, value) { this[key] = String(value); }
    removeItem(key) { delete this[key]; }
    clear() { for (const key of Object.keys(this)) delete this[key]; }
  }
  const localStorage = new Storage(), saves = [];
  const UlPrefs = {
    load: () => '{"theme":"light"}',
    save(json) { saves.push(JSON.parse(json)); return saves.length !== 1; },
  };
  runInNewContext(readFileSync(require.resolve('./portal-android.js'), 'utf8'), {
    window: { UlPrefs }, UlPrefs, Storage, localStorage,
    indexedDB: { open: () => ({}) }, document: { addEventListener() {} }, setInterval() {}, Capacitor: {},
  });
  assert.equal(localStorage.theme, 'light');
  localStorage.setItem('theme', 'light');
  new Storage().setItem('unrelated', 'session');
  assert.equal(saves.length, 0);
  localStorage.setItem('theme', 'dark');
  assert.equal(saves.length, 1);
  localStorage.setItem('theme', 'dark');
  localStorage.setItem('theme', 'dark');
  assert.deepEqual(saves, [{ theme: 'dark' }, { theme: 'dark' }]);
  localStorage.setItem('n', 1);
  localStorage.setItem('n', '1');
  localStorage.removeItem('n');
  localStorage.removeItem('n');
  localStorage.clear();
  localStorage.clear();
  assert.deepEqual(saves.slice(2), [{ theme: 'dark', n: '1' }, { theme: 'dark' }, {}]);
});

test('Android beta finds the release candidate while stable stays on its channel', async () => {
  const window = {};
  const stable = { tag_name: 'v1.2.12' };
  const beta = { tag_name: 'v1.3.0-beta.9' };
  const rc = { tag_name: 'v1.3.0-rc.1', assets: [{
    name: 'ULSU-Portal-Android-1.3.0-rc.1.apk', digest: 'sha256:' + '0'.repeat(64),
  }] };
  let version = '1.3.0-beta.9';
  runInNewContext(readFileSync(`${__dirname}/portal-android.js`, 'utf8'), {
    window, indexedDB: { open: () => ({}) }, document: { addEventListener() {} }, setInterval() {}, btoa,
    Capacitor: {
      async nativePromise(plugin, method, request) {
        if (plugin === 'UlPortal' && method === 'info') return { version };
        assert.equal(`${plugin}.${method}`, 'CapacitorHttp.request');
        assert.ok(request.url.endsWith(version.includes('-') ? '/releases?per_page=20' : '/releases/latest'));
        return { status: 200, data: version.includes('-') ? [beta, stable, rc] : stable };
      },
    },
  });
  const candidate = await window.portal.checkUpdate();
  assert.equal(candidate.latest, '1.3.0-rc.1');
  assert.equal(candidate.update, true);
  assert.equal(candidate.asset, true);
  version = '1.2.12';
  const stableResult = await window.portal.checkUpdate();
  assert.equal(stableResult.latest, version);
  assert.equal(stableResult.update, false);
});

test('Android personal files send Moodle a multipart body with the complete file', async () => {
  const window = {};
  const requests = [];
  runInNewContext(readFileSync(`${__dirname}/portal-android.js`, 'utf8'), {
    window, indexedDB: { open: () => ({}) }, document: { addEventListener() {} }, setInterval() {}, btoa,
    Capacitor: {
      async nativePromise(plugin, method, request) {
        assert.equal(`${plugin}.${method}`, 'CapacitorHttp.request');
        if (request.method === 'GET') return { data: '{"sesskey":"testkey"}' };
        requests.push(request);
        return { data: { file: 'sample.bin' } };
      },
    },
  });

  for (const size of [56 * 1024, 256 * 1024]) {
    const bytes = Buffer.alloc(size);
    for (let i = 0; i < bytes.length; i++) bytes[i] = i % 251;
    await window.portal.upload({ itemid: 42, filepath: '/folder/', name: 'sample.bin', bytes });
    const request = requests.at(-1);
    assert.match(request.url, /\/repository_ajax\.php\?action=upload$/);
    assert.equal(request.headers?.['Content-Type'], 'multipart/form-data');
    assert.equal(request.dataType, 'formData');
    assert.equal(request.data.find(({ key }) => key === 'itemid').value, '42');
    assert.equal(request.data.find(({ key }) => key === 'savepath').value, '/folder/');
    const file = request.data.find(({ key }) => key === 'repo_upload_file');
    assert.equal(file.type, 'base64File');
    assert.equal(file.fileName, 'sample.bin');
    assert.deepEqual(Buffer.from(file.value, 'base64'), bytes);
  }
  assert.equal(requests.length, 2);
});

test('Android updates colour rules in place without dropping responsive conditions', async () => {
  const events = {};
  const window = { addEventListener(name, callback) { events[name] = callback; } };
  const rules = ['(max-width: 759px) and (prefers-color-scheme: dark)', '(prefers-color-scheme: light)',
    '(prefers-reduced-motion: reduce)'].map((mediaText) => ({ media: { mediaText } }));
  runInNewContext(readFileSync(`${__dirname}/portal-android.js`, 'utf8'), {
    window, indexedDB: { open: () => ({}) }, setInterval() {}, btoa,
    document: { addEventListener() {}, styleSheets: [{ cssRules: rules }] },
    Capacitor: { nativePromise: async () => ({ dark: true }) },
  });
  await window.portal.theme('dark');
  assert.equal(rules[0].media.mediaText, '(max-width: 759px) and (min-width: 0px)');
  events.ulportaltheme({ dark: false });
  assert.equal(rules[0].media.mediaText, '(max-width: 759px) and (max-width: 0px)');
  assert.equal(rules[1].media.mediaText, '(min-width: 0px)');
  assert.equal(rules[2].media.mediaText, '(prefers-reduced-motion: reduce)');
});
