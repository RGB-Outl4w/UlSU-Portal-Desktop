// Run the actual Electron IPC registrations with only a disposable profile and fake transport.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const main = new vm.Script(fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8') +
  '\nglobalThis.drain = () => Promise.all([...cacheWrites.values(), previousOwner]);', { filename: 'main.js' });
const base = 'https://portal.ulsu.ru';
const file = base + '/pluginfile.php/1/mod_resource/content/2/example.pptx';
const page = (id = 10) => `<body data-userid="${id}"><script>{"sesskey":"mock"}</script>`;
const noop = () => {};
const tick = () => new Promise(resolve => setImmediate(resolve));

function desktop(t, folder) {
  const dir = folder || fs.mkdtempSync(path.join(os.tmpdir(), 'ulportal-desktop-test-'));
  const disk = { ...fs.promises };
  const files = { ...fs, promises: disk };
  const windows = [], events = [], opened = [], requests = [], handlers = new Map();
  const ses = Object.assign(new EventEmitter(), {
    fetch: async () => { throw Error('unexpected request'); },
    cookies: Object.assign(new EventEmitter(), { get: async () => [], flushStore: async () => {} }),
    webRequest: { onHeadersReceived: noop }, clearStorageData: async () => {},
  });
  const app = Object.assign(new EventEmitter(), {
    isPackaged: true, getPath: () => dir, setPath: noop, getLocale: () => 'en',
    requestSingleInstanceLock: () => true, setAppUserModelId: noop,
    whenReady: () => ({ then: fn => fn() }), getLoginItemSettings: () => ({}),
  });
  const electron = {
    app, session: { fromPartition: () => ses }, nativeTheme: new EventEmitter(), powerMonitor: new EventEmitter(),
    ipcMain: { handle: (name, fn) => handlers.set(name, fn), on: (name, fn) => handlers.set(name, fn) },
    Menu: { buildFromTemplate: noop, setApplicationMenu: noop },
    Tray: class extends EventEmitter { setToolTip() {} setContextMenu() {} },
    Notification: { isSupported: () => false },
    shell: { openPath: async target => { opened.push(target); } },
    BrowserWindow: class extends EventEmitter {
      constructor() {
        super();
        windows.push(this);
        this.webContents = Object.assign(new EventEmitter(), {
          send: (...args) => events.push(args), reload: () => events.push(['reload']),
          getURL: () => base + '/my/', executeJavaScript: async () => false,
        });
      }
      isVisible() { return true; }
      isDestroyed() { return !!this.closed; }
      close() { this.closed = true; this.emit('closed'); }
      destroy() { this.close(); }
      loadURL() {}
      loadFile() {}
    },
    net: { request: () => {
      const req = Object.assign(new EventEmitter(), { setHeader: noop, end: noop, abort: noop });
      requests.push(req);
      return req;
    } },
  };
  const sandbox = {
    __dirname, process: { argv: [], env: {}, platform: 'linux' },
    AbortController, AbortSignal, URL, URLSearchParams, Buffer, Blob, FormData,
    setTimeout: noop, clearTimeout: noop, setInterval: fn => { sandbox.timer = fn; },
    require: name => {
      if (name === 'electron') return electron;
      if (name === 'fs') return files;
      if (name === './gigachat') return { createGigaChat: noop };
      if (name === './portal-quiz-window') return { createPortalQuizWindows: noop };
      return require(name);
    },
  };
  main.runInNewContext(sandbox);
  t.after(async () => {
    await sandbox.drain();
    if (!folder) {
      assert.equal(path.dirname(dir), path.resolve(os.tmpdir()));
      assert.match(path.basename(dir), /^ulportal-desktop-test-/);
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });
  const invoke = (name, ...args) => handlers.get(name)({}, ...args);
  return { dir, disk, files, ses, windows, events, opened, requests, invoke, handlers, timer: sandbox.timer, drain: sandbox.drain };
}

test('only concurrent ordinary dashboard reads share work, including AJAX bootstrap', async t => {
  const { invoke, ses, disk, drain } = desktop(t);
  let pages = 0, calls = 0, writes = 0;
  disk.writeFile = (...args) => { writes++; return fs.promises.writeFile(...args); };
  ses.fetch = async (url, opts) => {
    if (opts?.method === 'POST') {
      calls++;
      return Response.json([{ data: calls }]);
    }
    pages++;
    return new Response(page());
  };
  const read = () => invoke('get', '/my/');
  const send = () => invoke('ajax', 'send_message', {});
  const result = await Promise.all([read(), read(), send(), send()]);
  assert.deepEqual(result, [page(), page(), 1, 2]);
  assert.equal(pages, 1);
  assert.equal(calls, 2);
  await drain();
  assert.equal(writes, 1);
  await Promise.all([read(), invoke('get', '/my/', 'live'), invoke('get', '/CDO/'), invoke('get', '/CDO/')]);
  assert.equal(pages, 5);
  ses.fetch = async () => { throw Error('fixture offline'); };
  await assert.rejects(read(), /OFFLINE/);
  ses.fetch = async () => new Response(page());
  assert.equal(await read(), page());
});

test('an expired session never replays mutations and still refreshes a read once', async t => {
  const { invoke, ses, events } = desktop(t);
  let dashboards = 0, posts = 0;
  ses.fetch = async (_url, options) => {
    if (options?.method !== 'POST') {
      dashboards++;
      return new Response(page());
    }
    return Response.json([++posts < 3
      ? { error: true, exception: { errorcode: 'invalidsesskey' } }
      : { data: 'fresh' }]);
  };
  await assert.rejects(invoke('ajax', 'core_message_send_instant_messages', {}), /invalidsesskey/);
  assert.equal(posts, 1);
  assert.equal(dashboards, 1);
  assert.ok(events.some(([name, state]) => name === 'session' && state === 'expired'));
  assert.equal(await invoke('ajax', 'core_message_get_conversations', {}), 'fresh');
  assert.equal(posts, 3);
  assert.equal(dashboards, 3);
  const search = 'core_message_message_search_users';
  posts = 1;
  assert.equal(await invoke('ajax', search, {}), 'fresh');
  await assert.rejects(invoke('ajax', search, {}, 'cache'), /NOCACHE/);
  assert.equal(posts, 3);
});

test('a late rejected mutation cannot expire or replay under a refreshed key', async t => {
  const { invoke, ses, events } = desktop(t);
  const reply = Promise.withResolvers();
  let posts = 0;
  ses.fetch = async (_url, options) => {
    if (options?.method !== 'POST') return new Response(posts ? page().replace('mock', 'fresh') : page());
    posts++;
    return reply.promise;
  };
  await invoke('get', '/my/');
  const pending = invoke('ajax', 'core_message_delete_message', {});
  await invoke('get', '/my/', 'live');
  reply.resolve(Response.json([{ error: true, errorcode: 'invalidsesskey' }]));
  await assert.rejects(pending, /invalidsesskey/);
  assert.equal(posts, 1);
  assert.equal(events.length, 0);
});

test('clearing discards late network writes and stale disk reads', async t => {
  const { invoke, ses, disk, drain } = desktop(t);
  const response = Promise.withResolvers(), delayed = Promise.withResolvers();
  await invoke('keep', 'a', 'saved');
  await drain();
  const original = disk.readFile;
  disk.readFile = async () => delayed.promise;
  const hit = invoke('keep', 'a');
  ses.fetch = () => response.promise;
  const read = invoke('get', '/my/');
  await invoke('clearCache');
  disk.readFile = original;
  delayed.resolve('{"data":"stale"}');
  await assert.rejects(hit, /NOCACHE/);
  response.resolve(new Response(page()));
  assert.equal(await read, page());
  await drain();
  await assert.rejects(invoke('get', '/my/', 'cache'), /NOCACHE/);
});

test('clearing drains a started write and preserves a new write to that same path', async t => {
  const { invoke, disk, drain } = desktop(t);
  const writing = Promise.withResolvers(), resume = Promise.withResolvers();
  disk.writeFile = async (...args) => {
    writing.resolve();
    await resume.promise;
    return fs.promises.writeFile(...args);
  };
  await invoke('keep', 'a', 'old');
  await writing.promise;
  const clearing = invoke('clearCache');
  await invoke('keep', 'a', 'new');
  resume.resolve();
  await clearing;
  await drain();
  assert.equal((await invoke('keep', 'a')).data, 'new');
});

test('a failed removal leaves old snapshots unavailable until the next successful clear', async t => {
  const { dir, disk, invoke, drain, events } = desktop(t);
  await invoke('keep', 'a', 'old');
  await drain();
  disk.rm = async (target, options) => {
    if (target === path.join(dir, 'cache')) throw Error('fixture locked');
    return fs.promises.rm(target, options);
  };
  await assert.rejects(invoke('logout'), /fixture locked/);
  assert.equal(events.filter(([name]) => name === 'reload').length, 1);
  await assert.rejects(invoke('keep', 'a'), /NOCACHE/);
  disk.rm = fs.promises.rm;
  await invoke('clearCache');
  await invoke('keep', 'a', 'new');
  await drain();
  assert.equal((await invoke('keep', 'a')).data, 'new');
});

test('restart after a blocked logout retries cleanup before trusting any saved account data', async t => {
  const first = desktop(t);
  first.ses.fetch = async () => new Response(page());
  await first.invoke('get', '/my/');
  await first.invoke('keep', 'schedule', 'old');
  await first.drain();
  first.disk.rm = async (target, options) => {
    if (target === path.join(first.dir, 'cache')) throw Error('fixture locked');
    return fs.promises.rm(target, options);
  };
  await assert.rejects(first.invoke('logout'), /fixture locked/);

  const blocked = desktop(t, first.dir);
  blocked.disk.rm = first.disk.rm;
  await blocked.drain();
  await assert.rejects(blocked.invoke('keep', 'schedule'), /NOCACHE/);

  const next = desktop(t, first.dir);
  await assert.rejects(next.invoke('keep', 'schedule'), /NOCACHE/);
  await next.drain();
  await assert.rejects(next.invoke('get', '/my/', 'cache'), /NOCACHE/);
  next.ses.fetch = async () => new Response(page(20));
  assert.equal(await next.invoke('get', '/my/'), page(20));
  await next.invoke('keep', 'schedule', 'new');
  await next.drain();

  const clean = desktop(t, first.dir);
  assert.equal((await clean.invoke('keep', 'schedule')).data, 'new');
});

test('a saved owner survives restart, first sign-in and same-owner recovery without becoming live', async t => {
  const first = desktop(t);
  first.ses.fetch = async () => new Response(page());
  await first.invoke('keep', 'a', 'saved');
  await first.invoke('get', '/my/');
  await first.drain();
  const { ses, invoke, events, windows, timer, drain } = desktop(t, first.dir);
  assert.equal(await timer(), null);
  let guest = true;
  ses.fetch = async () => new Response(guest ? '<body class="notloggedin">' : page());
  const login = invoke('get', '/my/');
  await tick();
  assert.equal(windows.length, 2);
  guest = false;
  windows[1].webContents.emit('did-finish-load');
  assert.equal(await login, page());
  assert.equal((await invoke('keep', 'a')).data, 'saved');
  ses.fetch = async () => new Response('<body><div data-userid="20">Other student</div>');
  await invoke('get', '/discussion');
  const accounts = [];
  ses.fetch = async (_url, options) => {
    const [{ args }] = JSON.parse(options.body);
    accounts.push(args.useridto ?? args.userid);
    return Response.json([{ data: { notifications: [], conversations: [] } }]);
  };
  await timer();
  assert.deepEqual(accounts, [10, 10]);
  assert.equal(events.filter(([name]) => name === 'reload').length, 0);
  await invoke('clearCache');
  await invoke('keep', 'a', 'saved again');
  await drain();
  ses.fetch = async () => new Response(page(20));
  await assert.rejects(invoke('get', '/my/'), /SESSION_CHANGED/);
  assert.equal(events.filter(([name]) => name === 'reload').length, 1);
  await assert.rejects(invoke('keep', 'a'), /NOCACHE/);
  assert.equal(await invoke('get', '/my/'), page(20));
  await drain();
});

test('first live owner after restart is checked against the old dashboard, even on another page', async t => {
  const first = desktop(t);
  first.ses.fetch = async () => new Response('<body><span data-userid="10">dashboard</span>');
  await first.invoke('get', '/my/');
  await first.invoke('keep', 'a', 'saved');
  await first.drain();
  const next = desktop(t, first.dir);
  next.ses.fetch = async () => new Response('<script>M.cfg = {"userid":20};</script><body data-userid="10">');
  await assert.rejects(next.invoke('get', '/course/'), /SESSION_CHANGED/);
  assert.equal(next.events.filter(([name]) => name === 'reload').length, 1);
  await assert.rejects(next.invoke('keep', 'a'), /NOCACHE/);
});

test('logout blocks old replies and reopens normal login, including after closing an active prompt', async t => {
  const { invoke, ses, windows, timer } = desktop(t);
  ses.fetch = async () => new Response(page());
  await invoke('get', '/my/');
  const response = Promise.withResolvers(), flushed = Promise.withResolvers();
  ses.fetch = async url => url.includes('/logout.php') ? new Response() : response.promise;
  ses.clearStorageData = () => flushed.promise;
  const late = invoke('get', '/other/');
  const logout = invoke('logout');
  await assert.rejects(invoke('get', '/my/'), /SESSION_CHANGED/);
  flushed.resolve();
  await logout;
  response.resolve(new Response(page()));
  await assert.rejects(late, /SESSION_CHANGED/);
  assert.equal(await timer(), null);
  await assert.rejects(invoke('get', '/my/', 'cache'), /NOCACHE/);
  ses.fetch = async () => new Response('<body class="notloggedin">');
  const waiting = assert.rejects(invoke('get', '/my/'), /SESSION_CHANGED/);
  await tick();
  await invoke('logout');
  await waiting;
  assert.ok(windows[1].closed);
  const signIn = invoke('get', '/my/');
  await tick();
  ses.fetch = async () => new Response(page(20));
  windows[2].webContents.emit('did-finish-load');
  assert.equal(await signIn, page(20));
});

test('preferences skip only snapshots previously loaded or successfully saved', t => {
  const { files, handlers, invoke, dir } = desktop(t);
  const prefs = path.join(dir, 'prefs.json');
  const read = () => {
    const event = {};
    handlers.get('prefs-load')(event);
    return event.returnValue;
  };
  let writes = 0;
  files.writeFileSync = (...args) => { writes++; fs.writeFileSync(...args); };
  assert.equal(read(), '{}');
  invoke('prefs-save', '{}');
  assert.equal(writes, 1);
  invoke('prefs-save', '{}');
  assert.equal(writes, 1);
  fs.writeFileSync(prefs, '{"theme":"light"}');
  assert.equal(read(), '{"theme":"light"}');
  invoke('prefs-save', '{"theme":"light"}');
  assert.equal(writes, 1);
  files.renameSync = () => { throw Error('fixture locked'); };
  invoke('prefs-save', '{"theme":"dark"}');
  files.renameSync = fs.renameSync;
  invoke('prefs-save', '{"theme":"dark"}');
  assert.equal(writes, 3);
  assert.equal(read(), '{"theme":"dark"}');
});

test('timer and resume share two requests, overlapping post-action polls get one fresh pair', async t => {
  const { invoke, ses, timer, events } = desktop(t);
  ses.fetch = async () => new Response(page());
  await invoke('get', '/my/');
  const wait = Promise.withResolvers();
  let calls = 0;
  ses.fetch = async url => {
    const unreadcount = ++calls <= 2 ? 2 : 0;
    await wait.promise;
    return Response.json([{ data: url.includes('popup') ? { unreadcount, notifications: [] } : { conversations: [] } }]);
  };
  const auto = timer();
  assert.equal(timer(), auto);
  const manual = invoke('poll');
  assert.equal(invoke('poll'), manual);
  assert.equal(calls, 2);
  wait.resolve();
  assert.equal((await auto).notifications, 2);
  assert.equal((await manual).notifications, 0);
  assert.equal(calls, 4);
  assert.equal(events.filter(([name]) => name === 'unread').length, 2);
});

test('an old poll and AJAX relogin cannot expire even the same account after logout', async t => {
  const { invoke, ses, timer, events } = desktop(t);
  const release = Promise.withResolvers();
  ses.fetch = async url => {
    if (!url.includes('/lib/ajax/')) return new Response(page());
    await release.promise;
    return Response.json([{ error: true, errorcode: 'invalidsesskey' }]);
  };
  await invoke('get', '/my/');
  const pending = timer(), manual = invoke('poll'), request = invoke('ajax', 'read_something', {});
  await invoke('logout');
  await invoke('get', '/my/');
  release.resolve();
  await assert.rejects(request, /SESSION_CHANGED/);
  assert.equal(await pending, null);
  assert.equal(await manual, null);
  assert.equal(events.length, 0);
  ses.fetch = async () => Response.json([{ data: { notifications: [], conversations: [] } }]);
  assert.equal((await timer()).notifications, 0);
});

test('study bytes are exact for sliced chunks, with no late assembly after cancellation or limits', async t => {
  const { invoke, requests } = desktop(t);
  const start = () => {
    const result = invoke('studyRead', 1, file);
    const stream = Object.assign(new EventEmitter(), { statusCode: 200, headers: {} });
    requests.at(-1).emit('response', stream);
    return { result, stream };
  };
  const old = start();
  invoke('studyCancel', 1);
  await assert.rejects(old.result, /STUDY_CANCELLED/);
  const { result, stream } = start();
  old.stream.emit('end');
  const chunk = Buffer.from([8, 1, 2, 8]).subarray(1, 3);
  stream.emit('data', chunk);
  stream.emit('data', Buffer.from([3]));
  stream.emit('end');
  chunk.fill(9);
  const { bytes } = await result;
  assert.deepEqual([...bytes], [1, 2, 3]);
  assert.equal(bytes.buffer.byteLength, 3);
  const oversized = start();
  oversized.stream.emit('data', { length: 20 * 1024 * 1024 + 1 });
  oversized.stream.emit('end');
  await assert.rejects(oversized.result, /STUDY_LIMIT/);
});

test('allowlisted presentations stream to disk, locked names never reopen an old copy', async t => {
  const { ses, disk, opened, invoke, dir } = desktop(t);
  let type = 'application/vnd.ms-powerpoint; charset=binary';
  ses.fetch = async () => {
    const response = new Response(Uint8Array.from([1, 2, 3]), { headers: { 'content-type': type } });
    response.arrayBuffer = () => assert.fail('must not buffer presentations');
    return response;
  };
  const open = () => invoke('openLocal', file, 'example.exe');
  await open();
  assert.equal(opened[0], path.join(dir, 'opened', 'example.ppt'));
  assert.deepEqual([...fs.readFileSync(opened[0])], [1, 2, 3]);
  disk.rename = async (from, to) => {
    if (to === opened[0]) throw Object.assign(Error('fixture locked'), { code: 'EBUSY' });
    return fs.promises.rename(from, to);
  };
  await open();
  assert.notEqual(opened[1], opened[0]);
  assert.equal(path.extname(opened[1]), '.ppt');
  assert.deepEqual([...fs.readFileSync(opened[1])], [1, 2, 3]);
  for (type of ['application/octet-stream', 'constructor']) await assert.rejects(open(), /not a presentation/);
  type = 'text/html';
  await assert.rejects(open(), /page instead of the file|страницу вместо файла/);
  assert.equal(opened.length, 2);
  assert.equal(fs.readdirSync(path.join(dir, 'opened')).length, 2);
});

test('clearing cancels a presentation stream without launching or leaving a partial file', async t => {
  const { ses, opened, invoke, dir } = desktop(t);
  const started = Promise.withResolvers();
  ses.fetch = async () => new Response(new ReadableStream({
    pull() { started.resolve(); },
  }, { highWaterMark: 0 }), { headers: { 'content-type': 'application/vnd.ms-powerpoint' } });
  const pending = assert.rejects(invoke('openLocal', file, 'example.ppt'), /aborted/i);
  await started.promise;
  await invoke('clearCache');
  await pending;
  assert.equal(opened.length, 0);
  assert.equal(fs.existsSync(path.join(dir, 'opened')), false);
});
