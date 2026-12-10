(() => {
  const { ulPortalQuizConfig: config, ulPortalQuiz: bridge, UlPortalQuizSource: source } = globalThis;
  if (!bridge || !source.isAttempt(location.href) || document.querySelector('#ulp-quiz-assistant')) return;
  const { css, copy, palette } = config;
  const host = document.createElement('div');
  host.id = 'ulp-quiz-assistant';
  host.className = 'portal-quiz';
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = css;
  root.innerHTML = `
    <button id="lab-toggle" type="button" aria-controls="lab-panel" aria-expanded="false"><span class="launcher-face" aria-hidden="true">AI</span></button>
    <aside id="lab-panel" aria-labelledby="lab-title" hidden>
      <header><h2 id="lab-title"></h2><button id="lab-close" type="button">✕</button></header>
      <div class="body">
        <p id="lab-scope"></p>
        <details id="lab-preview" hidden open><summary></summary><pre id="lab-prompt"></pre></details>
        <div class="actions">
          <button id="lab-review" type="button" disabled></button>
          <button id="lab-stop" type="button" hidden></button>
        </div>
        <p id="lab-status" role="status"></p>
        <div id="lab-result" role="status"></div>
      </div>
    </aside>`;
  root.prepend(style);
  document.body.append(host);
  const $ = (selector) => root.querySelector(selector);
  const toggle = $('#lab-toggle');
  const panel = $('#lab-panel');
  const ask = $('#lab-review');
  const stop = $('#lab-stop');
  const status = $('#lab-status');
  const box = $('#lab-result');
  let preview;
  let snapshot;
  let active;
  let completed = false;
  let openRevision = 0;
  toggle.setAttribute('aria-label', copy.title);
  toggle.title = copy.title;
  toggle.style.setProperty('--launcher-accent', palette.accent);
  toggle.style.setProperty('--launcher-text', palette.foreground);
  $('#lab-title').textContent = copy.title;
  $('#lab-close').setAttribute('aria-label', copy.close);
  $('#lab-scope').textContent = copy.scope;
  $('#lab-preview summary').textContent = copy.preview;
  ask.textContent = copy.ask;
  stop.textContent = copy.stop;

  function controls() {
    ask.disabled = !preview?.id || Boolean(active) || completed;
    stop.hidden = !active;
  }

  function render(reply) {
    const put = (tag, text, parent = box, className = '') => {
      const el = document.createElement(tag);
      el.textContent = text;
      el.className = className;
      parent.append(el);
      return el;
    };
    box.replaceChildren();
    put('strong', copy.result);
    if (reply.choices?.length) {
      const list = put('ul', '');
      for (const index of reply.choices) put('li', preview.options[index], list);
    } else put('p', reply.message || copy.noChoice);
    if (reply.explanation) put('p', reply.explanation, box, 'explanation');
    if (reply.incomplete) put('p', copy.incomplete);
    if (reply.filtered) put('p', copy.filtered);
    if (reply.tokens != null) put('p', `${copy.tokens}: ${reply.tokens}`, box, 'usage');
  }

  async function show(open) {
    const revision = ++openRevision;
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open);
    (open ? $('#lab-close') : toggle).focus();
    if (!open || active) return;
    const visible = source.read(document, location.href);
    const key = JSON.stringify(visible);
    if (preview?.id && key === snapshot) return;
    snapshot = key;
    preview = null;
    completed = false;
    $('#lab-preview').hidden = true;
    box.replaceChildren();
    status.textContent = visible ? copy.checking : copy.unsupported;
    controls();
    if (!visible) return;
    const result = await bridge.preview(visible).catch(() => ({ error: 'failed' }));
    if (revision !== openRevision) return;
    preview = result;
    $('#lab-preview').hidden = !preview.prompt;
    $('#lab-prompt').textContent = preview.prompt || '';
    status.textContent = result.error ? copy[result.error] || copy.failed : '';
    controls();
  }

  ask.onclick = async (event) => {
    if (!event.isTrusted || !preview?.id || active || completed) return;
    if (JSON.stringify(source.read(document, location.href)) !== snapshot) {
      preview = null;
      controls();
      status.textContent = copy.changed;
      return;
    }
    const request = {};
    active = request;
    controls();
    status.textContent = copy.working;
    const reply = await bridge.review(preview.id).catch(() => ({ error: 'failed' }));
    if (active !== request) return;
    active = null;
    completed = !reply.error;
    status.textContent = reply.error ? (reply.error === 'cancelled' ? copy.stopped : copy[reply.error] || copy.failed) : '';
    if (completed) render(reply);
    controls();
  };
  stop.onclick = () => {
    if (!active) return;
    active = null;
    bridge.cancel(preview.id).catch(() => {});
    status.textContent = copy.stopped;
    controls();
  };

  $('#lab-close').onclick = () => show(false);
  root.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !panel.hidden) show(false); });
  let drag;
  let moved = false;
  function place(left, top) {
    const viewport = document.documentElement;
    toggle.style.left = `${Math.max(4, Math.min(viewport.clientWidth - toggle.offsetWidth - 4, left))}px`;
    toggle.style.top = `${Math.max(4, Math.min(viewport.clientHeight - toggle.offsetHeight - 4, top))}px`;
    toggle.style.right = toggle.style.bottom = 'auto';
  }
  toggle.onpointerdown = (event) => {
    if (event.button !== 0 || drag) return;
    const box = toggle.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: box.left, top: box.top };
    moved = false;
    toggle.setPointerCapture(event.pointerId);
  };
  toggle.onpointermove = (event) => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    moved = true;
    toggle.setAttribute('data-dragging', '');
    place(drag.left + dx, drag.top + dy);
  };
  toggle.onlostpointercapture = (event) => {
    if (drag?.id !== event.pointerId) return;
    drag = undefined;
    toggle.removeAttribute('data-dragging');
  };
  toggle.onclick = (event) => {
    if (!moved || event.detail === 0) show(panel.hidden);
    moved = false;
  };
  window.addEventListener('resize', () => { if (toggle.style.left) place(toggle.offsetLeft, toggle.offsetTop); });
})();
