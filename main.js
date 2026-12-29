const { app, BrowserWindow, ipcMain, session, shell, Tray, Menu, powerMonitor, nativeTheme, Notification, dialog, clipboard, safeStorage, net: electronNet } = require('electron');
const fs = require('fs');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const crypto = require('crypto');
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('node:url');
const StudySource = require('./study-source');
const { createGigaChat } = require('./gigachat');
const { createPortalQuizWindows } = require('./portal-quiz-window');
const QUIZ_FIXTURE = !app.isPackaged && process.argv.includes('--quiz-fixture');
const MOODLE_LAB = !app.isPackaged && process.argv.includes('--moodle-lab');
const LOCAL_QUIZ = QUIZ_FIXTURE || MOODLE_LAB;
const MOODLE_LAB_ORIGIN = 'http://127.0.0.1:39170';
const CLIENT_PAGE = QUIZ_FIXTURE ? 'test-fixtures/quiz-sandbox.html' : 'index.html';
const { courseGrades, changedGrades, deadlineReminders, notificationBody, DAY } = require('./alerts');

// Data folder stays %APPDATA%\ulportal whatever the installer's product name is, so updates and
// the dev build share one session and cache. Must run before anything reads userData (incl. the lock).
// Smoke tests (ULPORTAL_SMOKE) get a throwaway folder: no clash with a running copy or real session.
app.setPath('userData', process.env.ULPORTAL_SMOKE
  ? fs.mkdtempSync(path.join(os.tmpdir(), 'ulportal-smoke-'))
  : path.join(app.getPath('appData'), 'ulportal'));

const BASE = 'https://portal.ulsu.ru';
const PARTITION = 'persist:ulsu';
const RELOGIN = ['servicerequireslogin', 'invalidsesskey', 'requireloginerror'];
const { installSessionPolicy, flushOnQuit } = require('./portal-session');
const POLL_MS = 3 * 60 * 1000;   // unread check + keepalive interval; tune from session.log
// Dev runs electron.exe, so autostart must pass the app folder too.
const LOGIN_ARGS = app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'];

let ses, mainWin, tray, sesskey, userid, loginPromise, quitting = false, lastOk = Date.now();
let portalQuizWindows;
let declined = false; // the user closed the sign-in window: background reads must not reopen it
let seen = null; // newest notification/message ids already known, so only new ones toast
let sessionRevision = 0, resetting, loginWindow;

function checkSession(revision) {
  if (resetting || revision !== sessionRevision) throw new Error('SESSION_CHANGED');
}

// Main-process strings; the renderer tells us the UI language (setLang), remembered in lang.json.
const LANG_FILE = () => path.join(app.getPath('userData'), 'lang.json');
let lang = 'ru';
const MAIN_EN = {
  'Вход в портал УлГУ': 'Sign in to the ULSU portal',
  'Вход отменён': 'Sign-in cancelled',
  'Портал вернул страницу вместо файла': 'The portal returned a page instead of the file',
  'УлГУ · Портал студента': 'ULSU · Student Portal',
  '{0} непрочитанных': '{0} unread',
  'Новое сообщение': 'New message',
  'Приближаются дедлайны': 'Upcoming deadlines',
  'Дедлайнов в ближайшие 24 ч: {0}.': 'Deadlines in the next 24 hours: {0}.',
  'Обновились оценки': 'Grades updated',
  'Курсов с изменениями оценок: {0}.': 'Courses with grade changes: {0}.',
  'Открыть': 'Open',
  'Запускать с Windows': 'Start with Windows',
  'Открывать при входе в систему': 'Open at login',
  'Правка': 'Edit',
  'Вид': 'View',
  'Окно': 'Window',
  'Сессия на портале завершилась': 'Your portal session has ended',
  'Откройте приложение, чтобы войти снова.': 'Open the app to sign in again.',
  'Выход': 'Quit',
  'Файл обновления повреждён, попробуйте ещё раз': 'The update file is damaged, please try again',
  'Перетащите ULSU Portal Desktop в папку «Программы» и замените старую версию.': 'Drag ULSU Portal Desktop to the Applications folder and replace the old version.',
};
const t = (key, ...args) => ((lang === 'en' && MAIN_EN[key]) || key).replace(/\{(\d)\}/g, (_, i) => args[i]);

const log = (msg) => fs.appendFileSync(path.join(app.getPath('userData'), 'session.log'), `${new Date().toISOString()} ${msg}\n`);

// Network failures (no connection, DNS, portal down) become one recognisable error for the renderer.
async function net(url, opts) {
  const revision = sessionRevision;
  checkSession(revision);
  let response;
  try {
    response = await ses.fetch(url, opts);
  } catch (e) {
    throw new Error(`OFFLINE: ${e.message}`);
  }
  checkSession(revision);
  return response;
}

// Disk copy of every read (pages and *_get_* AJAX calls), one JSON file per request, so views
// open instantly and still work offline. mode 'cache' answers from disk only, as { at, data }.
const CACHE_DIR = () => path.join(app.getPath('userData'), 'cache');
const CLEAR_PENDING = () => path.join(app.getPath('userData'), 'cache-clear.pending');
const PREFS_FILE = () => path.join(app.getPath('userData'), 'prefs.json');
const ALERTS_FILE = () => path.join(app.getPath('userData'), 'alerts.json');
const OPEN_DIR = () => path.join(app.getPath('userData'), 'opened'); // files handed to the system app; apart, they can be locked
const cacheFile = key => path.join(CACHE_DIR(), `${crypto.createHash('sha1').update(JSON.stringify(key)).digest('hex')}.json`);
const cacheWrites = new Map();
const slideWrites = new Map();
let cacheRevision = 0, clearing, previousOwner, cacheAvailable = true;

// Invalidate outstanding fetches immediately. Drain only local writes, never wait on the network.
function clearDisk() {
  const revision = ++cacheRevision;
  // A locked directory must not make old snapshots readable after an unsuccessful logout.
  cacheAvailable = false;
  // Keep the marker outside the directory being removed. A failed or interrupted
  // logout must not make the previous account's snapshots readable on restart.
  try { fs.writeFileSync(CLEAR_PENDING(), ''); } catch { /* still try to remove the cache */ }
  for (const controller of slideWrites.keys()) controller.abort();
  const pending = Promise.allSettled([clearing, ...cacheWrites.values(), ...slideWrites.values()]).then(async () => {
    await fs.promises.rm(CACHE_DIR(), { recursive: true, force: true, maxRetries: 2 });
    if (revision === cacheRevision) {
      fs.rmSync(CLEAR_PENDING(), { force: true });
      cacheAvailable = true;
    }
    await fs.promises.rm(OPEN_DIR(), { recursive: true, force: true }).catch(() => {}); // locked until the next clear
  }).finally(() => { if (clearing === pending) clearing = null; });
  clearing = pending;
  return pending;
}

function saveCache(file, data, revision) {
  // Skip redundant queued copies. Readers see a complete old or new snapshot.
  const write = Promise.all([clearing, cacheWrites.get(file)]).then(async () => {
    if (!cacheAvailable || revision !== cacheRevision || cacheWrites.get(file) !== write) return;
    await fs.promises.mkdir(CACHE_DIR(), { recursive: true });
    if (revision !== cacheRevision || cacheWrites.get(file) !== write) return;
    await fs.promises.writeFile(file + '.tmp', JSON.stringify({ at: Date.now(), data }));
    await fs.promises.rename(file + '.tmp', file);
  }).catch(() => log('cache write failed')).finally(() => {
    if (cacheWrites.get(file) === write) cacheWrites.delete(file);
  });
  cacheWrites.set(file, write);
}

async function cached(key, fetcher, mode) {
  const session = sessionRevision, revision = cacheRevision;
  checkSession(session);
  const file = cacheFile(key);
  if (mode === 'cache') {
    if (!cacheAvailable) throw new Error('NOCACHE');
    const hit = await fs.promises.readFile(file, 'utf8').catch(() => null);
    checkSession(session);
    if (revision !== cacheRevision || !hit) throw new Error('NOCACHE');
    return JSON.parse(hit);
  }
  const data = await fetcher();
  checkSession(session);
  if (revision === cacheRevision) saveCache(file, data, revision);
  return data;
}

// Real portal login page: user types login/password and waits for the MAX code countdown.
// We never touch the form, only watch for landing on a logged-in page outside login/2FA paths.
function login() {
  const revision = sessionRevision;
  checkSession(revision);
  if (loginPromise) return loginPromise;
  if (declined) return Promise.reject(new Error(t('Вход отменён')));
  const pending = new Promise((resolve, reject) => {
    const visible = mainWin?.isVisible();
    const win = new BrowserWindow({
      width: 520, height: 760, parent: visible ? mainWin : undefined, modal: !!visible,
      title: t('Вход в портал УлГУ'), autoHideMenuBar: true,
      webPreferences: { partition: PARTITION },
    });
    loginWindow = win;
    let done = false;
    const leaving = (url) => url.startsWith(`${BASE}/`) && !/login|auth|mfa/i.test(new URL(url).pathname);
    // After the MAX code the portal may land on a bare file (raw text on black): hide before it can show.
    const hideOnLeave = (_e, url, _inPlace, main) => { if (main && leaving(url)) win.hide(); };
    win.webContents.on('did-start-navigation', hideOnLeave);
    win.webContents.on('did-redirect-navigation', hideOnLeave);
    const reveal = () => { if (!win.isVisible()) win.show(); };
    win.webContents.on('did-fail-load', (_e, code) => { if (code !== -3 && !done) reveal(); }); // -3: became a download
    // The real sign-in pages in the app's look (login.css): only styling, the form stays the portal's.
    win.webContents.on('dom-ready', () => {
      const url = win.webContents.getURL();
      if (url.startsWith(`${BASE}/`) && /login|auth|mfa/i.test(new URL(url).pathname)) {
        win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, 'login.css'), 'utf8')).catch(() => {});
      }
    });
    const ok = async () => {
      if (done || revision !== sessionRevision) return;
      done = true; lastOk = Date.now(); log('logged in'); setSession('ok'); win.close();
      // The sign-in page's RU | EN switch sets the whole session's language; the app reads pages in Russian.
      await net(`${BASE}/my/?lang=ru`).catch(() => {});
      await ses.cookies.flushStore().catch(() => {});
      if (revision !== sessionRevision) return reject(new Error('SESSION_CHANGED'));
      resolve();
      if (!quitting) mainWin?.webContents.send('signed-in');
    };
    win.webContents.on('did-finish-load', async () => {
      const url = win.webContents.getURL();
      if (done) return;
      if (!leaving(url)) return reveal(); // not the portal (offline page) or still logging in
      const guest = await win.webContents.executeJavaScript("document.body.classList.contains('notloggedin')").catch(() => true);
      if (done || win.isDestroyed()) return;
      if (guest) return reveal();
      ok();
    });
    // After sign-in Moodle opens the URL that asked for it. A file (e.g. sync.json) comes as a download,
    // not a page, so no did-finish-load: drop the download and count it as signed in; its request retries.
    const onDownload = (e, _item, wc) => { if (wc === win.webContents && !done) { e.preventDefault(); ok(); } };
    ses.on('will-download', onDownload);
    win.on('closed', () => {
      ses.off('will-download', onDownload);
      if (loginWindow === win) loginWindow = null;
      if (done) return;
      done = true;
      if (revision !== sessionRevision) return reject(new Error('SESSION_CHANGED'));
      declined = true;
      if (!quitting) setSession('expired'); // on quit the main window may be gone already
      reject(new Error(t('Вход отменён')));
    });
    guardOffline(win);
    win.loadURL(`${BASE}/login/index.php`);
  }).finally(() => { if (loginPromise === pending) loginPromise = null; });
  loginPromise = pending;
  return pending;
}

// Moodle under maintenance answers 503 or its "maintenance" page layout; treated like being offline
// (saved copies + a bar), never as "not logged in".
const isMaintenance = (status, html) => status === 503 || /<body[^>]*\bpagelayout-maintenance\b/.test(html);

// A dashboard fetch can be needed by several independent views and to bootstrap AJAX.
// Share only concurrent reads. Explicit live GETs and every other path remain independent.
let dashboardRead;
function get(p, live = false) {
  if (live || p !== '/my/') return requestPage(p);
  if (dashboardRead?.session === sessionRevision && dashboardRead.cache === cacheRevision) return dashboardRead.result;
  const read = { session: sessionRevision, cache: cacheRevision };
  read.result = requestPage(p).finally(() => { if (dashboardRead === read) dashboardRead = null; });
  dashboardRead = read;
  return read.result;
}

// A course or discussion can contain other people's data-userid attributes.
const pageOwner = (html, personal) => Number(html.match(/\bM\.cfg\s*=\s*\{[^;]*?"userid"\s*:\s*"?(\d+)/)?.[1] ||
  html.match(/<body\b[^>]*\bdata-userid="(\d+)"/i)?.[1] ||
  (personal && html.match(/data-userid="(\d+)"/)?.[1]));

async function requestPage(p) {
  const revision = sessionRevision;
  // session.fetch leaves res.url empty, so detect the login redirect by page content.
  const res = await net(BASE + p);
  const html = await res.text();
  checkSession(revision);
  if (isMaintenance(res.status, html)) throw new Error('MAINTENANCE');
  if (/<body[^>]*\bnotloggedin\b/.test(html)) {
    await login();
    checkSession(revision);
    return requestPage(p);
  }
  const id = pageOwner(html, /^\/my\/(?:[?#]|$)/.test(p));
  if (id && id !== userid) {
    // A saved dashboard is evidence of a past cache owner, never a live login.
    const saved = userid || await previousOwner;
    checkSession(revision);
    const owner = userid || saved;
    if (owner && owner !== id) {
      await resetAccount();
      if (!quitting) mainWin?.webContents.reload();
      throw new Error('SESSION_CHANGED');
    }
    if (!userid) setTimeout(() => {
      if (revision === sessionRevision && id === userid) poll();
    }, 2000);
  }
  sesskey = html.match(/"sesskey":"(\w+)"/)?.[1] || sesskey;
  userid = id || userid;
  return html;
}

// Portal file bytes for in-app viewing. A frame inside the app is cross-site to the portal, so
// the Lax session cookie isn't sent there (it lands on the login page); fetching here sends it.
// ponytail: whole file in memory; stream through a custom protocol if big videos show up.
async function file(url) {
  const revision = sessionRevision;
  const res = await fileReply(url);
  const bytes = new Uint8Array(await res.arrayBuffer());
  checkSession(revision);
  return { type: res.headers.get('content-type') || '', bytes };
}

// The portal's reply with the file still unread; its sign-in page signs in and asks again.
async function fileReply(url) {
  const revision = sessionRevision;
  if (!url.startsWith(`${BASE}/`)) throw new Error('not a portal file');
  const res = await net(url);
  if ((res.headers.get('content-type') || '').startsWith('text/html')) {
    const html = await res.text();
    checkSession(revision);
    if (/<body[^>]*\bnotloggedin\b/.test(html)) {
      await login();
      checkSession(revision);
      return fileReply(url);
    }
    throw new Error(t('Портал вернул страницу вместо файла'));
  }
  return res;
}

// Study requests use the same partition and cookies as the reader. Keep this path uncached
// and check redirects before following them, including redirects from pluginfile.php.
let studyRequest;
function studyBytes(chunks, size) {
  // Allocate just the IPC payload, with no second full-size Buffer or pooled padding.
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function studyRead(id, value) {
  checkSession(sessionRevision);
  const url = StudySource.url(value);
  if (!url || studyRequest) throw new Error('STUDY_INVALID');
  const htmlLimit = 2 * 1024 * 1024;
  const fileLimit = 20 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    let currentUrl = url;
    let redirects = 0;
    const request = electronNet.request({ url, session: ses, useSessionCookies: true, redirect: 'manual' });
    request.setHeader('Cache-Control', 'no-store, no-cache');
    const finish = (error, reply) => {
      if (studyRequest !== active) return;
      clearTimeout(timeout);
      studyRequest = null;
      if (error) {
        request.abort();
        if (error === 'EXPIRED') setSession('expired');
        reject(new Error('STUDY_' + error));
      } else {
        resolve(reply);
      }
    };
    const timeout = setTimeout(() => finish('OFFLINE'), 35000);
    const active = { id, cancel: () => finish('CANCELLED') };
    studyRequest = active;
    request.on('redirect', (_status, _method, target) => {
      if (studyRequest !== active) return;
      if (/^https:\/\/portal\.ulsu\.ru\/(?:login|auth)\//i.test(target)) return finish('EXPIRED');
      if (StudySource.url(target) !== target || ++redirects > 5) return finish('MISSING');
      currentUrl = target;
      request.followRedirect();
    });
    request.on('response', (response) => {
      if (studyRequest !== active) return;
      const { statusCode, headers } = response;
      if (statusCode === 401) return finish('EXPIRED');
      if (statusCode === 403) return finish('RESTRICTED');
      if (statusCode >= 500) return finish('OFFLINE');
      if (statusCode !== 200) return finish('MISSING');
      const type = headers['content-type']?.[0] || '';
      if (/^video\//i.test(type)) {
        finish(null, { url: currentUrl, type, bytes: new Uint8Array() });
        request.abort();
        return;
      }
      const limit = /html/i.test(type) ? htmlLimit : fileLimit;
      if (Number(headers['content-length']?.[0]) > limit) return finish('LIMIT');
      const chunks = [];
      let size = 0;
      response.on('data', (chunk) => {
        if (studyRequest !== active) return;
        size += chunk.length;
        if (size > limit) return finish('LIMIT');
        chunks.push(chunk);
      });
      response.on('error', () => finish('OFFLINE'));
      response.on('aborted', () => finish('OFFLINE'));
      response.on('end', () => {
        if (studyRequest === active) finish(null, { url: currentUrl, type, bytes: studyBytes(chunks, size) });
      });
    });
    request.on('error', () => finish('OFFLINE'));
    request.end();
  });
}

// Same rules as Parse.fileName in parse.js.
function safeName(s) {
  const ext = s.match(/\.\w{1,8}$/)?.[0] || '';
  return (s.slice(0, s.length - ext.length).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 120) || '_') + ext;
}

// Straight to disk, so a big video never sits in memory. A failed download leaves no half file behind.
async function writeBody(res, target, signal) {
  const part = signal ? path.join(OPEN_DIR(), `${crypto.randomUUID()}.part`) : `${target}.part`;
  try {
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(part), { signal });
    try {
      await fs.promises.rename(part, target);
    } catch (e) {
      // A presentation can be locked in PowerPoint. Never reopen an old user's copy.
      if (!signal || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      target = part.slice(0, -5) + path.extname(target);
      await fs.promises.rename(part, target);
    }
    return target;
  } catch (e) {
    await fs.promises.rm(part, { force: true });
    throw e;
  }
}

const savePath = async (name) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWin, { defaultPath: path.join(app.getPath('downloads'), safeName(name)) });
  return canceled ? null : filePath;
};
const busy = async (work) => { // a saving file shows in the taskbar or Dock
  mainWin.setProgressBar(2);
  try { return await work(); } finally { mainWin.setProgressBar(-1); }
};

// Save a portal file to disk (asks where); returns the saved path or null if cancelled.
// ponytail: the reply waits open during the dialog; a dialog left for many minutes can fail the download.
async function download(url, name) {
  const res = await fileReply(url);
  const filePath = await savePath(withExt(name, res));
  if (!filePath) { res.body?.cancel().catch(() => {}); return null; }
  await busy(() => writeBody(res, filePath));
  shell.showItemInFolder(filePath);
  return filePath;
}

// Text the app made (a page, a table). files go to the folder dir beside it: images of a Markdown page,
// which point at that folder by name, so the file itself can be renamed in the dialog.
async function saveData(name, data, files = [], dir) {
  const filePath = await savePath(name);
  if (!filePath) return null;
  await fs.promises.writeFile(filePath, data);
  if (files.length) {
    const folder = path.join(path.dirname(filePath), safeName(dir));
    await fs.promises.mkdir(folder, { recursive: true });
    for (const f of files) await fs.promises.writeFile(path.join(folder, safeName(f.name)), f.bytes);
  }
  shell.showItemInFolder(filePath);
  return filePath;
}

// A page as PDF: printed in a hidden window with scripts off. The page is a file, since a data: URL
// with images can be too long to load.
async function savePdf(name, html) {
  const filePath = await savePath(name);
  if (!filePath) return null;
  const tmp = path.join(OPEN_DIR(), `${crypto.randomUUID()}.html`);
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, partition: 'ulportal-print' } });
  try {
    await fs.promises.mkdir(OPEN_DIR(), { recursive: true });
    await fs.promises.writeFile(tmp, html);
    await win.loadFile(tmp);
    await fs.promises.writeFile(filePath, await win.webContents.printToPDF({ printBackground: true }));
  } finally {
    win.destroy();
    await fs.promises.rm(tmp, { force: true });
  }
  shell.showItemInFolder(filePath);
  return filePath;
}

// A portal folder into a folder of the same name; files: [{ path: ['sub', 'a.pdf'], url }].
async function saveFolder(name, files) {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, { defaultPath: app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] });
  if (canceled || !filePaths[0]) return null;
  const root = path.join(filePaths[0], safeName(name));
  await busy(async () => {
    for (const f of files) {
      const target = path.join(root, ...f.path.map(safeName));
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await writeBody(await fileReply(f.url), target);
    }
  });
  shell.showItemInFolder(root);
  return root;
}

// Presentations have no viewer in the app: the file is saved to OPEN_DIR and opened by the system app.
// Only these types, whatever else the portal serves: the extension decides what Windows runs.
const SLIDE_TYPES = {
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/vnd.openxmlformats-officedocument.presentationml.slideshow': '.ppsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.oasis.opendocument.presentation': '.odp',
};
const FILE_TYPES = {
  ...SLIDE_TYPES,
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.oasis.opendocument.text': '.odt',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.oasis.opendocument.spreadsheet': '.ods',
  'application/rtf': '.rtf',
  'application/zip': '.zip',
  'text/plain': '.txt',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/mpeg': '.mp3',
};
// A course item has a title, not a file name: the extension comes from the reply.
// (session.fetch leaves res.url empty, so the headers are all there is.)
function withExt(name, res) {
  const ext = res.headers.get('content-disposition')?.match(/\.\w{1,8}(?="?\s*(;|$))/)?.[0]
    || FILE_TYPES[(res.headers.get('content-type') || '').split(';')[0].trim()] || '';
  return name.toLowerCase().endsWith(ext.toLowerCase()) ? name : name + ext;
}

async function openLocal(url, name) {
  const revision = cacheRevision;
  const res = await fileReply(url);
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  if (clearing) await clearing;
  if (revision !== cacheRevision || !Object.hasOwn(SLIDE_TYPES, type)) {
    res.body?.cancel().catch(() => {});
    throw new Error(revision !== cacheRevision ? 'SESSION_CHANGED' : 'not a presentation');
  }
  const dest = path.join(OPEN_DIR(), safeName(name.replace(/\.\w{2,4}$/, '')) + SLIDE_TYPES[type]);
  const controller = new AbortController();
  const write = fs.promises.mkdir(OPEN_DIR(), { recursive: true })
    .then(() => writeBody(res, dest, controller.signal))
    .finally(() => slideWrites.delete(controller));
  slideWrites.set(controller, write);
  const target = await write;
  if (revision !== cacheRevision) throw new Error('SESSION_CHANGED');
  const err = await shell.openPath(target);
  if (err) throw new Error(err);
}

// Upload into a Moodle draft area (personal files); the caller then saves the files form to commit it.
async function upload({ itemid, filepath, name, bytes }) {
  const revision = sessionRevision;
  if (!sesskey) await get('/my/');
  checkSession(revision);
  const form = new FormData();
  for (const [k, v] of Object.entries({ sesskey, repo_id: '4', itemid, savepath: filepath, title: name, overwrite: '0', author: '', license: 'allrightsreserved' })) form.append(k, v);
  form.append('repo_upload_file', new Blob([bytes]), name);
  const res = await net(`${BASE}/repository/repository_ajax.php?action=upload`, { method: 'POST', body: form });
  const r = await res.json();
  checkSession(revision);
  if (r.error) throw new Error(r.error);
  return r;
}

// Only when the user presses "Проверить обновления": ask GitHub for the latest release.
// Plain request on the default session (no portal cookies); never runs on its own.
// Semver order, prereleases included: 1.1.0-beta.1 < 1.1.0-beta.2 < 1.1.0 < 1.1.1.
function newer(a, b) {
  const parse = (v) => {
    const m = String(v).replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/) || [];
    return { core: [1, 2, 3].map((i) => Number(m[i]) || 0), pre: m[4] ? m[4].split('.') : [] };
  };
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] > y.core[i];
  if (!x.pre.length || !y.pre.length) return !x.pre.length && y.pre.length > 0; // release beats its prerelease
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]];
    if (p === undefined || q === undefined) return q === undefined;
    if (p === q) continue;
    const [np, nq] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (np && nq) return Number(p) > Number(q);
    if (np !== nq) return nq; // numeric identifiers sort before text
    return p > q;
  }
  return false;
}
async function checkUpdate() {
  const current = app.getVersion();
  const beta = current.includes('-');
  // /releases/latest skips pre-releases, so beta builds look through the list to see newer betas too.
  const api = 'https://api.github.com/repos/RGB-Outl4w/UlSU-Portal-Desktop/releases';
  const res = await electronNet.fetch(beta ? `${api}?per_page=20` : `${api}/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': `ulportal/${current}` },
  }).catch((e) => { throw new Error(`OFFLINE: ${e.message}`); });
  if (res.status === 404) return { current, latest: null }; // no releases published yet
  if (!res.ok) throw new Error(`GitHub: ${res.status}`);
  const data = await res.json();
  const r = beta ? data.filter((x) => !x.draft).reduce((best, x) => (!best || newer(x.tag_name, best.tag_name) ? x : best), null) : data;
  if (!r) return { current, latest: null };
  const update = newer(r.tag_name, current);
  updateFile = update && app.isPackaged ? updateAsset(r) : null;
  return { current, latest: r.tag_name.replace(/^v/, ''), url: r.html_url, update, asset: !!updateFile };
}

// In-app update, only when the user presses «Установить»: the release file for this platform, from GitHub,
// checked against the SHA-256 GitHub lists for it. Windows: silent per-user install over this copy, then the
// installer starts the app again. macOS: the ad-hoc-signed build can't replace itself (Squirrel.Mac needs a
// real certificate), so the DMG opens and the app quits for the usual drag to Applications.
let updateFile = null; // set by checkUpdate; the renderer never passes a URL
const UPDATE_DIR = () => path.join(app.getPath('temp'), 'ulportal-update');
function updateAsset(r) {
  const v = r.tag_name.replace(/^v/, '');
  const name = { win32: `ULSU-Portal-Desktop-Setup-${v}.exe`, darwin: `ULSU-Portal-Desktop-${v}-${process.arch}.dmg` }[process.platform];
  const a = r.assets?.find((x) => x.name === name && /^sha256:[0-9a-f]{64}$/.test(x.digest || ''));
  return a && { name, url: a.browser_download_url, size: a.size, sha256: a.digest.slice(7) };
}
async function installUpdate() {
  const a = updateFile;
  if (!a) throw new Error('no update');
  await fs.promises.rm(UPDATE_DIR(), { recursive: true, force: true });
  await fs.promises.mkdir(UPDATE_DIR(), { recursive: true });
  const file = path.join(UPDATE_DIR(), a.name);
  const res = await electronNet.fetch(a.url, { headers: { 'User-Agent': `ulportal/${app.getVersion()}` } })
    .catch((e) => { throw new Error(`OFFLINE: ${e.message}`); });
  if (!res.ok) throw new Error(`GitHub: ${res.status}`);
  const hash = crypto.createHash('sha256');
  let got = 0, sent = 0;
  await pipeline(Readable.fromWeb(res.body), async function* (chunks) {
    for await (const c of chunks) {
      hash.update(c);
      got += c.length;
      if (Date.now() - sent > 250) { sent = Date.now(); mainWin?.webContents.send('update-progress', got / a.size); }
      yield c;
    }
  }, fs.createWriteStream(file));
  if (hash.digest('hex') !== a.sha256) {
    await fs.promises.rm(file, { force: true });
    throw new Error(t('Файл обновления повреждён, попробуйте ещё раз'));
  }
  mainWin?.webContents.send('update-progress', 1);
  if (process.platform === 'win32') {
    // --updated: install over the current folder without pages; --force-run: start the app when done.
    app.once('will-quit', () => spawn(file, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref());
  } else {
    await shell.openPath(file);
    await dialog.showMessageBox(mainWin, { message: t('Перетащите ULSU Portal Desktop в папку «Программы» и замените старую версию.') });
  }
  quitting = true;
  app.quit();
}

// Form POST to a portal page (e.g. manual completion toggle); sesskey is added here.
async function post(p, fields) {
  const revision = sessionRevision;
  if (!sesskey) await get('/my/');
  checkSession(revision);
  const res = await net(BASE + p, { method: 'POST', body: new URLSearchParams({ ...fields, sesskey }) });
  const text = await res.text();
  checkSession(revision);
  return text;
}

async function call(methodname, args, signal) {
  const revision = sessionRevision;
  const res = await net(`${BASE}/lib/ajax/service.php?sesskey=${sesskey}&info=${methodname}`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([{ index: 0, methodname, args }]),
  });
  const text = await res.text();
  checkSession(revision);
  if (isMaintenance(res.status, text)) throw new Error('MAINTENANCE');
  return JSON.parse(text)[0];
}

async function ajax(methodname, args, retried) {
  const revision = sessionRevision;
  if (!sesskey) await get('/my/');
  checkSession(revision);
  const key = sesskey;
  const r = await call(methodname, args);
  checkSession(revision);
  if (!r.error) return r.data;
  const code = r.exception?.errorcode || r.errorcode;
  if (code === 'sitemaintenance') throw new Error('MAINTENANCE');
  if (!retried && RELOGIN.includes(code)) {
    const expired = sesskey === key;
    if (expired) sesskey = null;
    if (!/_get_/.test(methodname) && methodname !== 'core_message_message_search_users') {
      if (expired) setSession('expired');
      throw new Error(code); // sending, deleting and other actions require a new user decision
    }
    if (!sesskey) await get('/my/');
    checkSession(revision);
    return ajax(methodname, args, true);
  }
  throw new Error(r.exception?.message || code);
}

const strip = (s = '') => s.replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();

function toast(title, body, view) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body: notificationBody(title, body), icon: path.join(__dirname, 'icon.png') });
  n.on('click', () => { showMain(); mainWin.webContents.send('navigate', view); });
  n.show();
  if (!mainWin.isFocused()) mainWin.flashFrame(true);
}

// Session state as seen by the background check: 'ok' | 'expired' | 'maintenance'.
// The window shows a bar; if it's hidden, one notification when the session ends.
let sessionState = 'ok';
function setSession(state) {
  if (state === sessionState) return;
  sessionState = state;
  mainWin?.webContents.send('session', state);
  if (state === 'expired' && !mainWin?.isVisible()) {
    toast(t('Сессия на портале завершилась'), t('Откройте приложение, чтобы войти снова.'), 'today');
  }
}

const readJson = (file) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { return {}; }
};
let alertCheck, alertsEpoch = 0;
let lastGradeCheck = null;
// Explicit logout also clears cookies. Switching owners after a successful sign-in
// keeps that new session, but invalidates the previous account's requests and files.
async function resetAccount(flushCookies) {
  if (resetting) await resetting;
  const key = sesskey;
  sessionRevision++;
  sesskey = userid = previousOwner = seen = lastGradeCheck = alertCheck = null;
  alertsEpoch++;
  declined = false;
  studyRequest?.cancel();
  loginWindow?.destroy();
  loginPromise = null;
  const removeLocal = Promise.all([
    clearDisk(),
    fs.promises.rm(ALERTS_FILE(), { force: true }).catch(() => {}),
    fs.promises.rm(ALERTS_FILE() + '.tmp', { force: true }).catch(() => {}),
  ]);
  const removeSession = async () => {
    if (!flushCookies) return;
    if (key) await ses.fetch(BASE + '/login/logout.php?sesskey=' + key).catch(() => {});
    // Keep localStorage for settings (layout, theme).
    await ses.clearStorageData({ storages: ['cookies', 'filesystem', 'indexdb', 'shadercache', 'serviceworkers', 'cachestorage'] });
    await flushCookies();
    log('logged out');
  };
  resetting = Promise.allSettled([removeLocal, removeSession()]).then(results => {
    const failed = results.find(item => item.status === 'rejected');
    if (failed) {
      if (!cacheAvailable && !quitting) mainWin?.webContents.reload();
      throw failed.reason;
    }
  }).finally(() => { resetting = null; });
  return resetting;
}

function pollAlerts(account, key) {
  if (alertCheck || !Notification.isSupported()) return;
  const settings = readJson(PREFS_FILE());
  const reminders = settings.deadlineReminders === 'on';
  const grades = settings.gradeAlerts === 'on' &&
    (lastGradeCheck?.account !== account || Date.now() - lastGradeCheck.at >= 15 * 60_000);
  if (!reminders && !grades) return;
  const epoch = alertsEpoch;
  const current = (setting) => !quitting && userid === account && sesskey === key && alertsEpoch === epoch &&
    readJson(PREFS_FILE())[setting] === 'on';
  const saved = readJson(ALERTS_FILE());
  let state = saved.account === account ? saved : { account };
  const commit = (next) => {
    const file = ALERTS_FILE();
    try {
      fs.writeFileSync(file + '.tmp', JSON.stringify(next));
      fs.renameSync(file + '.tmp', file);
      state = next;
    } finally {
      fs.rmSync(file + '.tmp', { force: true });
    }
  };
  alertCheck = (async () => {
    if (reminders) {
      try {
        const now = Math.floor(Date.now() / 1000);
        const reply = await call('core_calendar_get_action_events_by_timesort', {
          timesortfrom: now, timesortto: now + DAY, limitnum: 50, limittononsuspendedevents: true,
        }, AbortSignal.timeout(20_000));
        if (Array.isArray(reply.data?.events) && current('deadlineReminders')) {
          const result = deadlineReminders(reply.data.events, state.sent || {}, Math.floor(Date.now() / 1000));
          if (JSON.stringify(result.sent) !== JSON.stringify(state.sent || {})) {
            commit({ ...state, sent: result.sent });
            if (result.count) toast(t('Приближаются дедлайны'), t('Дедлайнов в ближайшие 24 ч: {0}.', result.count), 'deadlines');
          }
        }
      } catch {} // The reminders request can fail independently of the grades request.
    }
    if (grades && current('gradeAlerts')) {
      lastGradeCheck = { account, at: Date.now() };
      const reply = await net(BASE + '/grade/report/overview/index.php', {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000),
      });
      if (!reply.ok) return;
      const markup = await reply.text();
      // The portal cookie can change during sign-in. Keep this read bound to the successful poll.
      if (markup.match(/"sesskey":"(\w+)"/)?.[1] !== key) return;
      const fresh = courseGrades(markup);
      if (!fresh || !Object.keys(fresh).length || !current('gradeAlerts')) return;
      const previous = state.grades || {};
      const count = changedGrades(previous, fresh).length;
      const snapshot = { ...previous, ...fresh };
      if (JSON.stringify(snapshot) === JSON.stringify(previous)) return;
      commit({ ...state, grades: snapshot });
      if (count) toast(t('Обновились оценки'), t('Курсов с изменениями оценок: {0}.', count), 'grades');
    }
  })().catch(() => {}).finally(() => { if (epoch === alertsEpoch) alertCheck = null; });
}

// Checks unread notifications/messages; doubles as the keepalive that stops Moodle's idle timeout.
// Never opens the login window: a dead session is only logged; the next view load asks to log in.
// First run only records what exists, so old items don't toast on startup.
let activePoll;
function poll(afterMutation = false) {
  if (!sesskey || !userid || loginPromise || resetting) return Promise.resolve(null);
  const current = activePoll;
  if (current && current.account === userid && current.key === sesskey && current.revision === sessionRevision) {
    if (afterMutation !== true) return current.result;
    // A write may have finished after the server read the old counts. Refresh once more.
    return current.refresh ||= current.result.then(() =>
      current.account === userid && current.revision === sessionRevision ? poll() : null);
  }
  const task = { account: userid, key: sesskey, revision: sessionRevision };
  task.result = runPoll(task).finally(() => { if (activePoll === task) activePoll = null; });
  activePoll = task;
  return task.result;
}

async function runPoll({ account, key, revision }) {
  try {
    const signal = AbortSignal.timeout(20_000);
    const [notes, convs] = await Promise.all([
      call('message_popup_get_popup_notifications', { useridto: userid, newestfirst: true, limit: 10, offset: 0 }, signal),
      call('core_message_get_conversations', { userid, limitfrom: 0, limitnum: 20 }, signal),
    ]);
    if (revision !== sessionRevision || userid !== account || sesskey !== key) return null;
    const dead = [notes, convs].find((r) => r.error);
    if (dead) {
      const code = dead.exception?.errorcode || dead.errorcode;
      if (code === 'sitemaintenance') { setSession('maintenance'); return null; }
      if (!RELOGIN.includes(code)) return null; // unrelated service failures do not end a session
      log(`session lost (${code}), ${Math.round((Date.now() - lastOk) / 60000)} min after last ok poll`);
      sesskey = null;
      setSession('expired');
      return null;
    }
    lastOk = Date.now();
    setSession('ok');
    const list = notes.data.notifications;
    const conversations = convs.data.conversations;
    const unread = {
      notifications: notes.data.unreadcount ?? list.filter((n) => !n.read).length,
      messages: conversations.filter((c) => c.unreadcount).length,
    };
    mainWin.webContents.send('unread', unread);
    const total = unread.notifications + unread.messages;
    tray.setToolTip(t('УлГУ · Портал студента') + (total ? ` — ${t('{0} непрочитанных', total)}` : ''));

    const newNotes = seen ? list.filter((n) => !n.read && n.id > seen.note) : [];
    const newMsgs = seen ? conversations.filter((c) => c.unreadcount && c.messages[0]?.id > seen.msg && c.messages[0].useridfrom !== userid) : [];
    seen = {
      note: Math.max(seen?.note || 0, ...list.map((n) => n.id)),
      msg: Math.max(seen?.msg || 0, ...conversations.map((c) => c.messages[0]?.id || 0)),
    };
    for (const n of newNotes.slice(0, 3)) toast(strip(n.subject), strip(n.smallmessage || n.fullmessage), 'notifications');
    for (const c of newMsgs.slice(0, 3)) toast(c.name || c.members[0]?.fullname || t('Новое сообщение'), strip(c.messages[0].text), 'messages');
    pollAlerts(account, key);
    return unread;
  } catch (e) {
    if (revision !== sessionRevision || userid !== account || sesskey !== key) return null;
    if (/MAINTENANCE/.test(e.message)) setSession('maintenance');
    log(`poll failed: ${e.message}`); // offline; keep sesskey and retry next tick
    return null;
  }
}

// A portal/login window that can't reach the site shows offline.html (with Повторить) instead of white.
function guardOffline(win) {
  win.webContents.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = aborted: redirects, downloads
    win.loadFile(path.join(__dirname, 'offline.html'), { query: { url, err: desc, lang } });
  });
}

// A link opening a new window may turn out to be a download, which would leave a blank window behind.
// So a new window shows only once it has a page; on a download it stays hidden (see will-download).
function quietPopups(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'allow', overrideBrowserWindowOptions: {
    show: false, autoHideMenuBar: true,
    ...(portalQuizWindows && { webPreferences: { preload: portalQuizWindows.preload, contextIsolation: true, sandbox: true } }),
  } }));
  win.webContents.on('did-create-window', (child) => {
    portalQuizWindows?.attach(child);
    quietPopups(child);
    guardOffline(child);
    child.webContents.once('did-finish-load', () => child.show());
  });
}

function open(url) {
  if (!url.startsWith(BASE)) return shell.openExternal(url);
  const win = new BrowserWindow({ width: 1200, height: 850, autoHideMenuBar: true, webPreferences: {
    partition: PARTITION, plugins: true, preload: portalQuizWindows?.preload, contextIsolation: true, sandbox: true,
  } });
  portalQuizWindows?.attach(win);
  guardOffline(win);
  quietPopups(win);
  win.loadURL(url);
}

// A hidden window isn't painted. On macOS the vibrancy layer appears before the page repaints,
// so the window flashes half-transparent: show it invisible, wait for two painted frames, then reveal.
async function showMain() {
  if (!IS_MAC || mainWin.isVisible()) {
    mainWin.show();
    mainWin.focus();
    return;
  }
  mainWin.setOpacity(0);
  mainWin.show();
  await Promise.race([
    mainWin.webContents.executeJavaScript('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))'),
    new Promise((r) => setTimeout(r, 300)), // never stay invisible
  ]).catch(() => {});
  mainWin.setOpacity(1);
  mainWin.focus();
}

// Called again on language change: reuses the icon, rebuilds tooltip and menu.
// Windows: colour icon in the tray. macOS: monochrome template icon in the menu bar (the system tints it).
function createTray() {
  if (!tray) {
    tray = new Tray(path.join(__dirname, IS_MAC ? 'iconTemplate.png' : 'icon.png'));
    tray.on('click', showMain);
  }
  tray.setToolTip(t('УлГУ · Портал студента'));
  // macOS has no launch args for login items; the app just opens at login.
  // ponytail: no hidden start on macOS (wasOpenedAsHidden is deprecated with SMAppService).
  const login = IS_MAC ? {} : { args: LOGIN_ARGS };
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t('Открыть'), click: showMain },
    {
      label: t(IS_MAC ? 'Открывать при входе в систему' : 'Запускать с Windows'), type: 'checkbox',
      checked: app.getLoginItemSettings(login).openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, ...login }),
    },
    { type: 'separator' },
    { label: t('Выход'), click: () => app.quit() },
  ]));
}

// macOS needs an app menu: without it ⌘C/⌘V/⌘A/⌘Q/⌘W don't work. No reload item, so ⌘R stays the
// app's own refresh. Windows keeps no menu bar at all.
function appMenu() {
  if (!IS_MAC) return null;
  return Menu.buildFromTemplate([
    { role: 'appMenu' },
    { label: t('Правка'), submenu: [
      { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
    ] },
    { label: t('Вид'), submenu: [{ role: 'togglefullscreen' }] },
    { label: t('Окно'), submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'close' }, { role: 'front' }] },
  ]);
}

// One instance only: a second launch would fight over the same cookie store.
if (!app.requestSingleInstanceLock()) app.exit(0);
const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
// Windows toasts need an app id; in dev it must be the electron.exe path. (Windows-only API.)
if (IS_WIN) app.setAppUserModelId(app.isPackaged ? 'ru.ulportal.app' : process.execPath);
app.on('second-instance', showMain);
app.on('activate', () => mainWin && showMain()); // macOS: Dock icon click brings the window back

app.whenReady().then(() => {
  ses = session.fromPartition(PARTITION);
  previousOwner = fs.existsSync(CLEAR_PENDING())
    ? clearDisk().catch(() => null)
    : fs.promises.readFile(cacheFile(['get', '/my/']), 'utf8')
      .then(text => pageOwner(JSON.parse(text).data, true)).catch(() => null);
  try { lang = JSON.parse(fs.readFileSync(LANG_FILE(), 'utf8')); } catch { lang = app.getLocale().startsWith('ru') ? 'ru' : 'en'; }
  // Local-only evidence for reopen reports. A present cookie does not prove
  // that Moodle still accepts it. Never log the cookie, user, URL or error.
  ses.cookies.get({ url: BASE, name: 'MoodleSession' }).then(
    items => log('startup: portal cookie ' + (items.length ? 'present' : 'absent')),
    () => log('startup: portal cookie store unavailable')
  ).catch(() => {});
  const flushCookies = installSessionPolicy(ses);
  flushOnQuit(app, flushCookies);
  ses.on('will-download', (_e, item, wc) => {
    const win = BrowserWindow.fromWebContents(wc);
    if (win && win !== mainWin && !win.isVisible()) item.once('done', () => win.destroy()); // see quietPopups
  });
  // mode 'live': no disk copy (portal endpoints that change things over GET, e.g. /CDO/lib.php?API=sendQ)
  ipcMain.handle('get', (_e, p, mode) => (mode === 'live' ? get(p, true) : cached(['get', p], () => get(p), mode)));
  ipcMain.handle('download', (_e, url, name) => download(url, name));
  ipcMain.handle('saveData', (_e, name, data, files, dir) => saveData(name, data, files, dir));
  ipcMain.handle('savePdf', (_e, name, html) => savePdf(name, html));
  ipcMain.handle('saveFolder', (_e, name, files) => saveFolder(name, files));
  ipcMain.handle('openLocal', (_e, url, name) => openLocal(url, name));
  // A copy the app makes itself (data from POST reads, which aren't cached): with data saves, without reads.
  ipcMain.handle('keep', (_e, key, data) => cached(['keep', key], async () => data, data === undefined ? 'cache' : undefined));
  ipcMain.handle('upload', (_e, args) => upload(args));
  ipcMain.handle('post', (_e, p, fields) => post(p, fields));
  ipcMain.handle('file', (_e, url) => file(url));
  ipcMain.handle('studyRead', (_e, id, url) => studyRead(id, url));
  ipcMain.handle('studyCancel', (_e, id) => { if (studyRequest?.id === id) studyRequest.cancel(); });
  ipcMain.handle('studyCopy', (_e, text) => {
    if (typeof text !== 'string' || text.length > 750000) throw new Error('STUDY_LIMIT');
    clipboard.writeText(text);
  });
  const gigaKeyFile = path.join(app.getPath('userData'), 'gigachat-key');
  const pendingGigaKeyFile = gigaKeyFile + '.new';
  const gigaClientUrl = pathToFileURL(path.join(__dirname, CLIENT_PAGE)).href;
  const checkGigaStorage = () => {
    if (!safeStorage.isEncryptionAvailable() || safeStorage.getSelectedStorageBackend?.() === 'basic_text') {
      throw new Error('Secure storage unavailable');
    }
  };
  const gigaChat = createGigaChat({
    portalQuiz: !LOCAL_QUIZ,
    writtenQuestion: QUIZ_FIXTURE ? 'Explain when to add an index.' : undefined,
    extraPages: MOODLE_LAB ? require('./test-fixtures/moodle-lab/extra-questions.json') : undefined,
    read: () => {
      if (!fs.existsSync(gigaKeyFile)) return undefined;
      checkGigaStorage();
      return safeStorage.decryptString(fs.readFileSync(gigaKeyFile));
    },
    save: (key) => {
      checkGigaStorage();
      try {
        fs.writeFileSync(pendingGigaKeyFile, safeStorage.encryptString(key), { mode: 0o600 });
        fs.renameSync(pendingGigaKeyFile, gigaKeyFile);
      } finally { fs.rmSync(pendingGigaKeyFile, { force: true }); }
    },
    remove: () => {
      fs.rmSync(gigaKeyFile, { force: true });
      fs.rmSync(pendingGigaKeyFile, { force: true });
    },
  });
  if (!LOCAL_QUIZ) {
    portalQuizWindows = createPortalQuizWindows(ipcMain, gigaChat, () => lang, () => {
      try { return JSON.parse(fs.readFileSync(PREFS_FILE(), 'utf8'))?.accent; }
      catch { return undefined; }
    }, async (win, copy, overview) => {
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning', message: copy.databaseTitle, detail: copy.databaseHelp,
        buttons: [copy.retry, copy.browser, copy.closeQuiz], defaultId: 0, cancelId: 2,
      });
      if (response === 1) await shell.openExternal(overview);
      return ['retry', 'browser', 'close'][response];
    });
  }
  ipcMain.handle('gigaChat', (event, action, args) => {
    const frame = event.senderFrame;
    if (event.sender !== mainWin?.webContents || !frame || frame.parent || action === 'reviewPortal') {
      return { error: 'unsupported' };
    }
    if (MOODLE_LAB) {
      if (!URL.canParse(frame.url)) return { error: 'unsupported' };
      const url = new URL(frame.url);
      if (url.origin !== MOODLE_LAB_ORIGIN || url.pathname !== '/mod/quiz/attempt.php'
        || !/^\d+$/.test(url.searchParams.get('attempt') || '') || !['quiz', 'status', 'review', 'cancel'].includes(action)) {
        return { error: 'unsupported' };
      }
    } else if (frame.url !== gigaClientUrl) return { error: 'unsupported' };
    if (QUIZ_FIXTURE && !['quiz', 'status', 'review', 'reviewWritten', 'cancel'].includes(action)) return { error: 'unsupported' };
    return gigaChat(action, { ...args, owner: undefined });
  });
  // Only reads are cached; writes (mark read, send, toggle) always hit the network.
  ipcMain.handle('ajax', (_e, m, a, mode) => (/_get_/.test(m) ? cached(['ajax', m, a], () => ajax(m, a), mode)
    : mode === 'cache' ? Promise.reject(new Error('NOCACHE')) : ajax(m, a)));
  ipcMain.handle('open', (_e, url) => open(url));
  ipcMain.handle('poll', () => poll(true)); // renderer asks after marking things read
  ipcMain.handle('allowLogin', () => { declined = false; });
  // About screen: versions, bundled legal docs, data controls.
  ipcMain.handle('about', () => ({
    version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
    node: process.versions.node, v8: process.versions.v8, os: `${os.version()} (${os.release()}, ${process.arch})`,
    dataDir: app.getPath('userData'),
  }));
  const DOCS = ['PRIVACY.md', 'PRIVACY.ru.md', 'NOTICE.md', 'LICENSE', 'LICENSE.ru.md', 'THIRD_PARTY_NOTICES.md'];
  ipcMain.handle('doc', (_e, name) => (DOCS.includes(name) ? fs.promises.readFile(path.join(__dirname, name), 'utf8') : null));
  ipcMain.handle('clearCache', clearDisk);
  ipcMain.handle('openData', () => shell.openPath(app.getPath('userData')));
  ipcMain.handle('checkUpdate', () => checkUpdate());
  ipcMain.handle('installUpdate', () => installUpdate());
  // UI prefs mirror (preload.js / app.js pref()): written at once and atomically, read before the UI starts.
  const prefsFile = PREFS_FILE();
  let lastPersisted;
  ipcMain.on('prefs-load', (e) => {
    lastPersisted = fs.existsSync(prefsFile) ? fs.readFileSync(prefsFile, 'utf8') : undefined;
    e.returnValue = lastPersisted ?? '{}';
  });
  ipcMain.on('prefs-save', (_e, json) => {
    if (json === lastPersisted) return;
    try {
      fs.writeFileSync(prefsFile + '.tmp', json);
      fs.renameSync(prefsFile + '.tmp', prefsFile);
      lastPersisted = json;
    } catch (err) {
      log(`prefs write failed: ${err.message}`);
    }
  });
  ipcMain.handle('lang', async (_e, l) => {
    if (l === lang) return;
    lang = l;
    createTray();
    Menu.setApplicationMenu(appMenu());
    mainWin.setTitle(t('УлГУ · Портал студента'));
    await fs.promises.writeFile(LANG_FILE(), JSON.stringify(lang)).catch(() => {});
  });
  ipcMain.handle('logout', () => resetAccount(flushCookies));

  // Renderer picks system/light/dark; Mica, title bar buttons and prefers-color-scheme all follow nativeTheme.
  ipcMain.handle('theme', (_e, mode) => { nativeTheme.themeSource = mode; });
  const symbolColor = () => (nativeTheme.shouldUseDarkColors ? '#e4e8f1' : '#1b2333');
  nativeTheme.on('updated', () => { if (IS_WIN && !LOCAL_QUIZ) mainWin.setTitleBarOverlay({ symbolColor: symbolColor() }); });

  Menu.setApplicationMenu(appMenu()); // Windows: none (frees Ctrl+R for the app's refresh); macOS: Edit/Window roles
  mainWin = new BrowserWindow({
    width: 1240, height: 820, minWidth: 760, minHeight: 500,
    title: t('УлГУ · Портал студента'), icon: path.join(__dirname, 'icon.png'),
    show: !process.argv.includes('--hidden'),
    // Windows: custom title bar over Mica (ponytail: Mica needs Windows 11; Windows 10 gets the
    // transparent fallback). macOS: native traffic lights on a solid background for now (P2: vibrancy).
    ...(LOCAL_QUIZ ? {} : IS_WIN ? {
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#00000000', symbolColor: symbolColor(), height: 44 },
      backgroundMaterial: 'mica',
      backgroundColor: '#00000000',
    } : {
      // macOS: native traffic lights inside our 44px title strip, translucent sidebar material
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 18, y: 15 },
      vibrancy: 'sidebar',
      visualEffectState: 'active',
      backgroundColor: '#00000000',
    }),
    // Same partition so course images (pluginfile.php) load with the session cookie.
    // plugins: Chromium's PDF viewer only runs with it (otherwise PDFs render blank).
    webPreferences: LOCAL_QUIZ
      ? { partition: 'ulportal-quiz-lab', preload: path.join(__dirname, 'test-fixtures', 'quiz-preload.js') }
      : { partition: PARTITION, preload: path.join(__dirname, 'preload.js'), plugins: true },
  });
  if (MOODLE_LAB) {
    const contents = mainWin.webContents;
    const isLocal = (url) => new URL(url).origin === MOODLE_LAB_ORIGIN;
    contents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      callback({ cancel: !isLocal(details.url) });
    });
    const allowLocalOnly = (event, url) => { if (!isLocal(url)) event.preventDefault(); };
    contents.on('will-navigate', allowLocalOnly);
    contents.on('will-redirect', allowLocalOnly);
    contents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
      if (isMainFrame && !isInPlace) gigaChat('cancel');
    });
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    mainWin.loadURL(`${MOODLE_LAB_ORIGIN}/ulportal-quiz-lab/start.php`).catch(() => {
      dialog.showErrorBox('Local Moodle lab', 'Start the seeded Moodle site at http://127.0.0.1:39170 before opening the lab.');
      app.quit();
    });
  } else mainWin.loadFile(CLIENT_PAGE);
  if (LOCAL_QUIZ) {
    mainWin.on('closed', () => app.quit());
    return;
  }
  // CI smoke test: ULPORTAL_SMOKE=<file.png> → screenshot the window after it settles, then quit.
  if (process.env.ULPORTAL_SMOKE) {
    mainWin.webContents.once('did-finish-load', () => setTimeout(async () => {
      fs.writeFileSync(process.env.ULPORTAL_SMOKE, (await mainWin.webContents.capturePage()).toPNG());
      quitting = true;
      app.quit();
    }, 6000));
  }
  // Close = hide to tray, so keepalive keeps running. Real quit only from the tray menu.
  mainWin.on('close', (e) => { if (!quitting) { e.preventDefault(); mainWin.hide(); } });

  mainWin.on('focus', () => mainWin.flashFrame(false));

  createTray();
  fs.promises.rm(UPDATE_DIR(), { recursive: true, force: true }).catch(() => {}); // last update's installer
  setInterval(poll, POLL_MS);
  powerMonitor.on('resume', () => setTimeout(poll, 10_000)); // give network time to come back
});

app.on('before-quit', () => { quitting = true; });
// Main window only hides, so this fires just on quit; keep it from quitting early otherwise.
app.on('window-all-closed', () => {});
