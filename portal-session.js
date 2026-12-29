// Only the portal's own host-only session may outlive the process. Let Chromium
// apply the original flags, path, rotation and deletions as a single operation.
const PORTAL = 'https://portal.ulsu.ru';
const TTL = 30 * 24 * 60 * 60;

function remember(header) {
  const [pair, ...attributes] = header.split(';');
  if (!/^MoodleSession=.+$/.test(pair.trim()) || pair.trim() === 'MoodleSession=""') return header;
  if (attributes.some(item => /^\s*(domain|expires|max-age|discard|partitioned)\s*(=|$)/i.test(item))) return header;
  return header + '; Max-Age=' + TTL;
}

function installSessionPolicy(ses, origin = PORTAL) {
  const { cookies, webRequest } = ses;
  const { hostname } = new URL(origin);
  webRequest.onHeadersReceived({ urls: [origin + '/*'] }, ({ url, responseHeaders }, done) => {
    if (!responseHeaders || new URL(url).origin !== origin) return done({});
    const name = Object.keys(responseHeaders).find(key => key.toLowerCase() === 'set-cookie');
    if (!name) return done({});
    responseHeaders[name] = responseHeaders[name].map(remember);
    done({ responseHeaders });
  });
  const flush = () => cookies.flushStore().catch(() => {});
  cookies.on('changed', (_event, cookie) => {
    if (cookie.name === 'MoodleSession' && cookie.domain === hostname) void flush();
  });
  return flush;
}

// before-quit does not await promises. Delay the first quit, but never block
// shutdown indefinitely if the cookie store is unavailable.
function flushOnQuit(app, flush) {
  let pending = false;
  function beforeQuit(event) {
    event.preventDefault();
    if (pending) return;
    pending = true;
    const finish = () => {
      if (!pending) return;
      pending = false;
      clearTimeout(timer);
      app.off('before-quit', beforeQuit);
      app.quit();
    };
    const timer = setTimeout(finish, 2000);
    flush().then(finish, finish);
  }
  app.on('before-quit', beforeQuit);
}

module.exports = { installSessionPolicy, flushOnQuit, remember };
