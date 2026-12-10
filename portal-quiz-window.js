const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { isAttempt, prepare } = require('./portal-quiz-source');
const text = require('./portal-quiz-copy.json');

const preload = path.join(__dirname, 'portal-quiz-preload.js');

function launcherPalette(value) {
  const accent = typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : '#0d45ca';
  const [red, green, blue] = accent.slice(1).match(/../g).map((hex) => {
    const channel = parseInt(hex, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return { accent, foreground: 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.05 ? '#fff' : '#000' };
}

function createPortalQuizWindows(ipcMain, gigaChat, getLang, getAccent = () => undefined) {
  const windows = new Map();
  const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');
  const source = read('portal-quiz-source.js');
  const overlay = read('portal-quiz-overlay.js');
  const css = read('portal-quiz-overlay.css');
  let running;

  function current(event) {
    const frame = event.senderFrame;
    const owner = windows.get(event.sender.id);
    return owner && frame && !frame.parent && isAttempt(frame.url) && event.sender.getURL() === frame.url ? owner : null;
  }

  ipcMain.handle('portalQuiz:preview', async (event, snapshot) => {
    const owner = current(event);
    if (!owner || (running?.owner === owner && owner.ticket === running.ticket)) return { error: 'unsupported' };
    owner.ticket = null;
    const generation = owner.generation;
    const url = event.senderFrame.url;
    const lang = getLang();
    const page = prepare(snapshot, lang);
    if (!page) return { error: 'unsupported' };
    const status = await gigaChat('status');
    if (owner.generation !== generation || event.senderFrame?.url !== url) return { error: 'changed' };
    if (!status.connected) return { error: status.error || 'disconnected', prompt: page.prompt };
    const id = randomUUID();
    owner.ticket = { id, page, lang, url };
    return { id, prompt: page.prompt, options: page.options, rows: page.rows };
  });

  ipcMain.on('portalQuiz:remember', (event, state) => {
    const owner = current(event);
    if (!owner || !state) return;
    if (Number.isFinite(state.left) && Number.isFinite(state.top)) {
      owner.position = { left: state.left, top: state.top };
    }
    if (Number.isFinite(state.height) && state.height > 0) owner.height = state.height;
    if (typeof state.open === 'boolean') {
      owner.openAttempt = state.open ? new URL(event.senderFrame.url).searchParams.get('attempt') : null;
    }
  });

  ipcMain.handle('portalQuiz:review', async (event, id) => {
    const owner = current(event);
    const ticket = owner?.ticket;
    if (!ticket || ticket.id !== id || ticket.url !== event.senderFrame.url) return { error: 'changed' };
    if (running) return { error: 'busy' };
    if (ticket.result) return ticket.result;
    running = { owner, ticket };
    try {
      const reply = await gigaChat('reviewPortal', { snapshot: ticket.page, lang: ticket.lang, owner });
      if (owner.ticket !== ticket) return { error: 'changed' };
      if (!reply.error) ticket.result = reply;
      return reply;
    } finally { running = null; }
  });

  ipcMain.handle('portalQuiz:cancel', (event, id) => {
    const owner = current(event);
    if (running && running.owner === owner && running.ticket.id === id) return gigaChat('cancel', { owner });
    return {};
  });

  function attach(win) {
    const contents = win.webContents;
    const owner = { generation: 0, ticket: null };
    const id = contents.id;
    windows.set(id, owner);
    const invalidate = () => {
      owner.generation++;
      owner.ticket = null;
      if (running?.owner === owner) gigaChat('cancel', { owner });
    };
    contents.on('did-start-navigation', (_event, _url, _inPlace, mainFrame) => { if (mainFrame) invalidate(); });
    contents.once('destroyed', () => { invalidate(); windows.delete(id); });
    contents.on('did-finish-load', () => {
      const url = contents.getURL();
      if (!isAttempt(url)) {
        owner.openAttempt = null;
        return;
      }
      const copy = text[getLang() === 'en' ? 'en' : 'ru'];
      const palette = launcherPalette(getAccent());
      const open = owner.openAttempt === new URL(url).searchParams.get('attempt');
      const code = `(() => {
        const module = { exports: {} };
        ${source}
        globalThis.UlPortalQuizSource = module.exports;
        globalThis.ulPortalQuizConfig = ${JSON.stringify({ css, copy, palette, position: owner.position, height: owner.height, open })};
        ${overlay}
      })()`;
      contents.executeJavaScriptInIsolatedWorld(999, [{ code }]).catch(() => {});
    });
  }

  return { attach, preload };
}

module.exports = { createPortalQuizWindows };
