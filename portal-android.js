// Shared mobile bridge. iOS uses the isolated WKWebsiteDataStore belonging to the portal,
// never the Capacitor WebView's cookies. Android continues to use CapacitorHttp.
(() => {
  const ios = Capacitor.getPlatform?.() === 'ios';
  const BASE = 'https://portal.ulsu.ru';
  const RELOGIN = ['servicerequireslogin', 'invalidsesskey', 'requireloginerror'];
  const REPO_API = 'https://api.github.com/repos/RGB-Outl4w/UlSU-Portal-Desktop/releases';
  const native = (method, opts = {}) => Capacitor.nativePromise('UlPortal', method, opts);
  let sesskey, userid, loginPromise;
  let sessionRevision = 0, signingOut = false;
  let declined = false; // the user closed the sign-in page: background reads must not reopen it

  // WebView's localStorage (app.js prefs: welcome seen, language, recent courses…) never reached disk
  // before Android killed the app. Mirror it in SharedPreferences through UlPrefs (sync, see UlPortalPlugin).
  if (window.UlPrefs) {
    for (const [k, v] of Object.entries(JSON.parse(UlPrefs.load() || '{}'))) localStorage.setItem(k, v);
    const sync = () => UlPrefs.save(JSON.stringify({ ...localStorage }));
    for (const m of ['setItem', 'removeItem', 'clear']) {
      const orig = Storage.prototype[m];
      Storage.prototype[m] = function (...args) { orig.apply(this, args); if (this === localStorage) sync(); };
    }
  }

  // Older Android WebViews snapshot prefers-color-scheme at creation. Keep the
  // current page and forms alive on uiMode changes. Match the app's local colour
  // rules to the native mode without changing their width/rotation conditions.
  const colorRules = new Map();
  function applyAndroidTheme({ dark }) {
    if (typeof dark !== 'boolean') return;
    if (!colorRules.size) {
      for (const sheet of document.styleSheets) {
        for (const rule of sheet.cssRules) {
          if (rule.media?.mediaText.includes('prefers-color-scheme')) colorRules.set(rule, rule.media.mediaText);
        }
      }
    }
    for (const [rule, source] of colorRules) {
      rule.media.mediaText = source.replace(/\(prefers-color-scheme: (light|dark)\)/g,
        (_, mode) => (mode === 'dark') === dark ? '(min-width: 0px)' : '(max-width: 0px)');
    }
  }
  if (!ios) window.addEventListener?.('ulportaltheme', applyAndroidTheme);

  // Network failures (no connection, DNS, portal down) become one recognisable error for the renderer.
  async function net(url, opts = {}) {
    const revision = sessionRevision;
    if (ios && signingOut && !url.startsWith(BASE + '/login/logout.php?')) throw new Error('SESSION_CHANGED');
    let response;
    try {
      const request = { url, method: 'GET', responseType: 'text', ...opts };
      response = await (ios ? native('request', request) : Capacitor.nativePromise('CapacitorHttp', 'request', request));
    } catch (e) {
      throw new Error(`OFFLINE: ${e.message}`);
    }
    if (revision !== sessionRevision) throw new Error('SESSION_CHANGED');
    return response;
  }
  const header = (res, name) => Object.entries(res.headers || {}).find(([k]) => k.toLowerCase() === name)?.[1] || '';
  const text = (res) => (typeof res.data === 'string' ? res.data : JSON.stringify(res.data));
  const fromB64 = (s) => {
    const bin = atob(s), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  };
  const toB64 = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };

  // Disk copy of every read in IndexedDB (the WebView's own storage), so views open instantly and offline.
  // mode 'cache' answers from the copy only, as { at, data }.
  const db = new Promise((ok, fail) => {
    const r = indexedDB.open('cache', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('c');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
  const store = async (mode, fn) => {
    const s = (await db).transaction('c', mode).objectStore('c');
    return new Promise((ok, fail) => { const r = fn(s); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
  };
  async function cached(key, fetcher, mode) {
    const revision = cacheRevision;
    const k = JSON.stringify(key);
    if (mode === 'cache') {
      const hit = await store('readonly', (s) => s.get(k)).catch(() => null);
      if (!hit || revision !== cacheRevision) throw new Error('NOCACHE');
      return hit;
    }
    const data = await fetcher();
    if (revision !== cacheRevision || cacheClears) return data;
    store('readwrite', (s) => s.put({ at: Date.now(), data }, k)).catch((e) => console.warn('cache write failed', e));
    return data;
  }

  // Real portal login page in a native WebView; the user types everything, we only watch for landing logged in.
  function login() {
    if (declined && !loginPromise) return Promise.reject(new Error(T('Вход отменён')));
    const revision = sessionRevision;
    loginPromise ||= native('login').then(async () => {
      if (ios) {
        if (revision !== sessionRevision) throw new Error('SESSION_CHANGED');
        sesskey = userid = null;
        await get('/my/?lang=ru', true);
      }
      setTimeout(() => listeners.signedIn.forEach((cb) => cb()));
    }, (e) => {
      declined = true;
      listeners.session.forEach((cb) => cb('expired'));
      throw e;
    }).finally(() => { loginPromise = null; });
    return loginPromise;
  }

  const isMaintenance = (status, html) => status === 503 || /<body[^>]*\bpagelayout-maintenance\b/.test(html);

  async function get(p, afterLogin = false) {
    const res = await net(BASE + p);
    const html = text(res);
    if (isMaintenance(res.status, html)) throw new Error('MAINTENANCE');
    if (/<body[^>]*\bnotloggedin\b/.test(html)) {
      if (afterLogin) throw new Error(T('Вход отменён'));
      await login();
      return get(p, true);
    }
    sesskey = html.match(/"sesskey":"(\w+)"/)?.[1] || sesskey;
    const id = Number(html.match(/data-userid="(\d+)"/)?.[1] ||
      (ios && html.match(/\bM\.cfg\s*=\s*\{[^;]*?"userid"\s*:\s*"?(\d+)/)?.[1]));
    if (ios && id && localStorage.getItem('iosCacheOwner') !== String(id)) {
      if (localStorage.getItem('iosCacheOwner')) {
        const revision = ++sessionRevision;
        await clearUserCache();
        if (revision !== sessionRevision) throw new Error('SESSION_CHANGED');
        localStorage.setItem('iosCacheOwner', String(id));
        // Discard the previous student's rendered pages and outstanding user actions.
        signingOut = true;
        window.location.reload();
        throw new Error('SESSION_CHANGED');
      }
      localStorage.setItem('iosCacheOwner', String(id));
    }
    if (id && !userid) setTimeout(firstPoll, 2000); // first unread counts right after sign-in/startup
    userid = id || userid;
    return html;
  }

  // ponytail: whole file as base64 over the bridge; a native download-to-file path if big videos show up.
  async function file(url, afterLogin = false) {
    if (!url.startsWith(`${BASE}/`)) throw new Error('not a portal file');
    const res = await net(url, { responseType: 'arraybuffer' });
    const type = header(res, 'content-type');
    // CapacitorHttp parses an application/json reply whatever responseType asked for: give its bytes back.
    if (typeof res.data !== 'string') return { type, bytes: new TextEncoder().encode(JSON.stringify(res.data)) };
    if (type.startsWith('text/html')) {
      const html = new TextDecoder().decode(fromB64(res.data));
      if (/<body[^>]*\bnotloggedin\b/.test(html)) {
        if (afterLogin) throw new Error(T('Вход отменён'));
        await login();
        return file(url, true);
      }
      throw new Error(T('Портал вернул страницу вместо файла'));
    }
    return { type, bytes: fromB64(res.data) };
  }

  async function studyRead(id, url) {
    try {
      const reply = await native('studyRead', { id, url });
      return { url: reply.url, type: reply.type, bytes: fromB64(reply.data) };
    } catch (error) {
      if (error.message === 'STUDY_EXPIRED') listeners.session.forEach((cb) => cb('expired'));
      throw error;
    }
  }

  // Saved to Downloads and, unless open is false, opened in the system viewer; returns the file name.
  const savedNote = (name) => ios ? undefined : T('Сохранено в Загрузки: {0}', name);
  async function download(url, name, open = true) {
    const { type, bytes } = await file(url);
    return (await native('save', { name, type, data: toB64(bytes), open, note: savedNote(name) })).name;
  }

  // Octet-stream, whatever the file is: MediaStore keeps the name as given, and may add its own extension
  // for a type it matches differently (a.md as text/plain becomes a.md.txt).
  const RAW = 'application/octet-stream';
  async function saveData(name, data, files = [], dir) {
    for (const f of files) await native('save', { name: Parse.fileName(f.name), type: RAW, data: toB64(f.bytes), dir: Parse.fileName(dir), open: false });
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    return (await native('save', { name, type: RAW, data: toB64(bytes), open: false, note: savedNote(name) })).name;
  }

  async function saveFolder(name, files) {
    for (const [i, f] of files.entries()) {
      const { type, bytes } = await file(f.url);
      await native('save', {
        name: Parse.fileName(f.path.at(-1)), type, data: toB64(bytes), open: false,
        dir: [name, ...f.path.slice(0, -1)].map(Parse.fileName).join('/'),
        note: i === files.length - 1 ? savedNote(name) : undefined,
      });
    }
    return name;
  }

  async function upload({ itemid, filepath, name, bytes }) {
    if (!sesskey) await get('/my/');
    const fields = { sesskey, repo_id: '4', itemid, savepath: filepath, title: name, overwrite: '0', author: '', license: 'allrightsreserved' };
    const res = await net(`${BASE}/repository/repository_ajax.php?action=upload`, {
      method: 'POST',
      // CapacitorHttp skips the body without this header and adds the boundary itself.
      headers: { 'Content-Type': 'multipart/form-data' },
      dataType: 'formData',
      data: [
        ...Object.entries(fields).map(([key, value]) => ({ key, value: String(value), type: 'string' })),
        { key: 'repo_upload_file', value: toB64(bytes), type: 'base64File', fileName: name, contentType: 'application/octet-stream' },
      ],
      responseType: 'json',
    });
    const r = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    if (r.error) throw new Error(r.error);
    return r;
  }

  async function post(p, fields) {
    if (!sesskey) await get('/my/');
    const res = await net(BASE + p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: { ...fields, sesskey },
    });
    return text(res);
  }

  async function call(methodname, args) {
    const res = await net(`${BASE}/lib/ajax/service.php?sesskey=${sesskey}&info=${methodname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: [{ index: 0, methodname, args }],
    });
    const body = text(res);
    if (isMaintenance(res.status, body)) throw new Error('MAINTENANCE');
    return JSON.parse(body)[0];
  }

  async function ajax(methodname, args, retried) {
    if (!sesskey) await get('/my/');
    const r = await call(methodname, args);
    if (!r.error) return r.data;
    const code = r.exception?.errorcode || r.errorcode;
    if (code === 'sitemaintenance') throw new Error('MAINTENANCE');
    if (!retried && RELOGIN.includes(code)) {
      sesskey = null;
      if (ios && !/_get_/.test(methodname)) {
        listeners.session.forEach((cb) => cb('expired'));
        throw new Error(code);
      }
      const revision = sessionRevision;
      await get('/my/');
      if (revision !== sessionRevision) throw new Error('SESSION_CHANGED');
      return ajax(methodname, args, true);
    }
    throw new Error(r.exception?.message || code);
  }

  // Semver order, prereleases included (copy of main.js newer()).
  function newer(a, b) {
    const parse = (v) => {
      const m = String(v).replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/) || [];
      return { core: [1, 2, 3].map((i) => Number(m[i]) || 0), pre: m[4] ? m[4].split('.') : [] };
    };
    const x = parse(a), y = parse(b);
    for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] > y.core[i];
    if (!x.pre.length || !y.pre.length) return !x.pre.length && y.pre.length > 0;
    for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
      const [p, q] = [x.pre[i], y.pre[i]];
      if (p === undefined || q === undefined) return q === undefined;
      if (p === q) continue;
      const [np, nq] = [/^\d+$/.test(p), /^\d+$/.test(q)];
      if (np && nq) return Number(p) > Number(q);
      if (np !== nq) return nq;
      return p > q;
    }
    return false;
  }
  async function checkUpdate() {
    const current = (await native('info')).version;
    const beta = current.includes('-');
    const res = await net(beta ? `${REPO_API}?per_page=20` : `${REPO_API}/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': `ulportal/${current}` },
      responseType: 'json',
    });
    if (res.status === 404) return { current, latest: null };
    if (res.status >= 400) throw new Error(`GitHub: ${res.status}`);
    const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    const r = beta ? data.filter((x) => !x.draft).reduce((best, x) => (!best || newer(x.tag_name, best.tag_name) ? x : best), null) : data;
    if (!r) return { current, latest: null };
    const update = newer(r.tag_name, current);
    // the APK for installUpdate (UlPortalPlugin.update checks the URL and SHA-256 again)
    const name = `ULSU-Portal-Android-${r.tag_name.replace(/^v/, '')}.apk`;
    const a = !ios && update && r.assets?.find((x) => x.name === name && /^sha256:[0-9a-f]{64}$/.test(x.digest || ''));
    updateFile = a ? { name, url: a.browser_download_url, size: a.size, sha256: a.digest.slice(7) } : null;
    return { current, latest: r.tag_name.replace(/^v/, ''), url: r.html_url, update, asset: !!updateFile };
  }
  let updateFile = null;
  // 'permission': Android's "Install unknown apps" page opened; 'install': its install screen opened.
  const installUpdate = async () => ios ? 'unsupported' : (await native('update', updateFile)).state;

  // Unread check (PortalCheck.java, which also posts the notifications): every 3 min while the app is on
  // screen and whenever it comes back; WorkManager runs the same check every 15 min in the background.
  const POLL_MS = 3 * 60 * 1000;
  const listeners = { unread: [], session: [], signedIn: [] };
  // Foreground checks must never launch a sign-in sheet or retry a write.
  async function iosPoll() {
    if (!userid || !sesskey) return null;
    const owner = userid, key = sesskey;
    const [notes, conversations] = await Promise.all([
      call('message_popup_get_popup_notifications', { useridto: owner, newestfirst: true, limit: 10, offset: 0 }),
      call('core_message_get_conversations', { userid: owner, limitfrom: 0, limitnum: 20 }),
    ]);
    if (owner !== userid || key !== sesskey) return null;
    if ([notes, conversations].some((r) => RELOGIN.includes(r.exception?.errorcode || r.errorcode))) return { session: 'expired' };
    if (notes.error || conversations.error) return null;
    return {
      session: 'ok',
      notifications: notes.data.unreadcount ?? notes.data.notifications.filter((n) => !n.read).length,
      messages: conversations.data.conversations.filter((c) => c.unreadcount > 0).length,
    };
  }
  async function poll() {
    if (loginPromise) return null; // the sign-in page is open: the session is being replaced
    try {
      const r = await (ios ? iosPoll() : native('poll'));
      if (!r) return null;
      listeners.session.forEach((cb) => cb(r.session));
      if (r.session !== 'ok') return null;
      const unread = { notifications: r.notifications, messages: r.messages };
      listeners.unread.forEach((cb) => cb(unread));
      return unread;
    } catch {
      return null; // offline; the next tick retries
    }
  }
  function firstPoll() {
    poll();
    if (!ios) native('askNotifications'); // Android 13+: once
  }
  setInterval(() => { if (!document.hidden) poll(); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

  const clearCache = () => store('readwrite', (s) => s.clear());
  let widgetQueue = Promise.resolve();
  let widgetRevision = 0;
  let widgetWritten = 0;
  let cacheClears = 0;
  let cacheRevision = 0;

  function queueWidget(work) {
    widgetQueue = widgetQueue.catch(() => {}).then(work);
    return widgetQueue;
  }

  function resetWidget() {
    widgetWritten = ++widgetRevision;
    return queueWidget(() => native('clearScheduleWidget'));
  }

  async function scheduleWidgetWriter() {
    if (ios || cacheClears) return null;
    const revision = ++widgetRevision;
    const { generation } = await native('scheduleWidgetGeneration');
    return (schedule) => queueWidget(async () => {
      if (revision <= widgetWritten) return;
      await native('updateScheduleWidget', { ...schedule, generation });
      if (revision > widgetWritten) widgetWritten = revision;
    });
  }

  async function clearUserCache(beforeClear) {
    cacheRevision++;
    cacheClears++;
    const widget = ios ? null : resetWidget().catch(() => {});
    try {
      try { await beforeClear?.(); }
      finally { await clearCache(); }
    } finally {
      await widget;
      cacheClears--;
    }
  }

  const DOCS = ['PRIVACY.md', 'PRIVACY.ru.md', 'NOTICE.md', 'LICENSE', 'LICENSE.ru.md', 'THIRD_PARTY_NOTICES.md'];

  window.portal = {
    platform: ios ? 'ios' : 'android',
    get: (p, mode) => (mode === 'live' ? get(p) : cached(['get', p], () => get(p), mode)),
    post,
    file,
    studyRead,
    studyCancel: (id) => native('studyCancel', { id }),
    studyCopy: (text) => native('studyCopy', { text }),
    gigaChat: (action, args) => ios ? native('gigaChat', { ...args, action })
      : Capacitor.nativePromise('GigaChatPractice', 'run', { ...args, action }),
    download,
    saveData,
    saveFolder,
    openLocal: download, // saved to Downloads and opened in the system app
    keep: (key, data) => cached(['keep', key], async () => data, data === undefined ? 'cache' : undefined),
    upload,
    // Only reads are cached; writes (mark read, send, toggle) always hit the network.
    ajax: (m, a, mode) => (/_get_/.test(m) ? cached(['ajax', m, a], () => ajax(m, a), mode)
      : mode === 'cache' ? Promise.reject(new Error('NOCACHE')) : ajax(m, a)),
    open: (url) => native('open', { url }),
    logout: () => clearUserCache(async () => {
      if (ios) { signingOut = true; sessionRevision++; }
      if (sesskey) await net(`${BASE}/login/logout.php?sesskey=${sesskey}`).catch(() => {});
      sesskey = null;
      userid = null;
      declined = false;
      if (ios) localStorage.removeItem('iosCacheOwner');
      await native('clearCookies');
    }).finally(() => { signingOut = false; }),
    theme: async (mode) => {
      const result = await native('theme', { mode });
      if (!ios && result) applyAndroidTheme(result);
    },
    setLang: async () => {},
    async about() {
      const i = await native('info');
      if (ios) return { version: i.version, runtime: [['iOS', i.ios], ['WebView', 'WKWebView']], dataDir: null };
      return { version: i.version, runtime: [['Android', `${i.android} (API ${i.sdk})`], ['WebView', i.webview]], dataDir: null };
    },
    doc: (name) => (DOCS.includes(name) ? fetch(name).then((r) => r.text()) : Promise.resolve(null)),
    clearCache: () => clearUserCache(),
    scheduleWidgetWriter,
    checkUpdate,
    installUpdate,
    onUpdateProgress: (cb) => Capacitor.nativeCallback('UlPortal', 'addListener', { eventName: 'updateProgress' }, (d) => cb(d.p)),
    poll,
    allowLogin: async () => { declined = false; },
    onSignedIn: (cb) => listeners.signedIn.push(cb),
    onUnread: (cb) => listeners.unread.push(cb),
    onSession: (cb) => listeners.session.push(cb),
    // notification tap (UlPortalPlugin.handleOnNewIntent)
    onNavigate: (cb) => Capacitor.nativeCallback('UlPortal', 'addListener', { eventName: 'navigate' }, (d) => cb(d.view)),
    // Back button / gesture (UlPortalPlugin forwards it unless the portal overlay is open)
    onBack: (cb) => Capacitor.nativeCallback('UlPortal', 'addListener', { eventName: 'back' }, cb),
    minimize: () => ios ? Promise.resolve() : native('minimize'),
  };
})();
