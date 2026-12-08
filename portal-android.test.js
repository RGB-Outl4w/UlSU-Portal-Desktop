const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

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
