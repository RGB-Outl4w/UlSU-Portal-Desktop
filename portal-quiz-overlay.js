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
      <div id="lab-resize" role="separator" aria-orientation="horizontal" aria-controls="lab-panel" tabindex="0"></div>
      <header><div><h2 id="lab-title"></h2><p id="lab-provider"></p></div><button id="lab-close" type="button">✕</button></header>
      <div class="body">
        <p id="lab-scope"></p>
        <div id="lab-preview" hidden>
          <button id="lab-disclose" type="button" aria-expanded="false" aria-controls="lab-payload"></button>
          <div id="lab-payload" inert><div><pre id="lab-prompt"></pre></div></div>
        </div>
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
  const grip = $('#lab-resize');
  const ask = $('#lab-review');
  const stop = $('#lab-stop');
  const status = $('#lab-status');
  const box = $('#lab-result');
  const disclosure = $('#lab-disclose');
  const payload = $('#lab-payload');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let preview;
  let snapshot;
  let active;
  let completed = false;
  let openRevision = 0;
  let animation;
  let preferredHeight = config.height;
  toggle.setAttribute('aria-label', copy.title);
  toggle.title = copy.title;
  toggle.style.setProperty('--launcher-accent', palette.accent);
  toggle.style.setProperty('--launcher-text', palette.foreground);
  host.style.setProperty('--quiz-accent', palette.accent);
  host.style.setProperty('--quiz-on-accent', palette.foreground);
  $('#lab-title').textContent = copy.title;
  $('#lab-provider').textContent = copy.provider;
  $('#lab-close').setAttribute('aria-label', copy.close);
  grip.setAttribute('aria-label', copy.resize);
  grip.title = copy.resize;
  $('#lab-scope').textContent = copy.scope;
  disclosure.textContent = copy.preview;
  ask.textContent = copy.ask;
  stop.textContent = copy.stop;

  function disclose(open) {
    disclosure.setAttribute('aria-expanded', open);
    payload.inert = !open;
  }
  disclosure.onclick = () => disclose(disclosure.getAttribute('aria-expanded') === 'false');

  function controls() {
    ask.disabled = !preview?.id || Boolean(active) || completed;
    stop.hidden = !active;
    panel.toggleAttribute('data-working', Boolean(active));
    ask.hidden = completed || (!preview?.id && !active);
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
    if (reply.answerText) put('p', reply.answerText, box, 'quiz-answer');
    else if (reply.choices?.length) {
      const list = put('ul', '');
      for (const [row, index] of reply.choices.entries()) {
        const label = preview.options[index] || copy.noChoice;
        put('li', preview.rows ? `${preview.rows[row]} → ${label}` : label, list);
      }
    } else if (!reply.incomplete) put('p', reply.message || copy.noChoice);
    if (reply.explanation) put('p', reply.explanation, box, 'explanation');
    if (reply.incomplete) put('p', copy.incomplete);
    if (reply.filtered) put('p', copy.filtered);
    if (reply.tokens != null) put('p', `${copy.tokens}: ${reply.tokens}`, box, 'usage');
  }

  async function show(open, { focus = true, remember = true } = {}) {
    const revision = ++openRevision;
    const opacity = panel.hidden ? 0 : Number(getComputedStyle(panel).opacity);
    animation?.cancel();
    panel.hidden = false;
    panel.inert = !open;
    toggle.setAttribute('aria-expanded', open);
    if (remember) bridge.remember({ open });
    if (focus) (open ? $('#lab-close') : toggle).focus();
    if (!reduce.matches) {
      animation = panel.animate([{ opacity, transform: open ? 'translateY(6px)' : 'none' },
        { opacity: open ? 1 : 0, transform: open ? 'none' : 'translateY(6px)' }],
      { duration: open ? 185 : 135, easing: 'ease-out', fill: 'both' });
      animation.finished.then(() => {
        if (revision !== openRevision) return;
        if (!open) panel.hidden = true;
        animation.cancel();
      }, () => {});
    } else panel.hidden = !open;
    if (!open || active) return;
    const visible = source.read(document, location.href);
    const key = JSON.stringify(visible);
    if (preview?.id && key === snapshot) return;
    snapshot = key;
    preview = null;
    completed = false;
    $('#lab-preview').hidden = true;
    disclose(false);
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
  const leaveQuestion = () => {
    if (toggle.getAttribute('aria-expanded') === 'true') show(false, { focus: false, remember: false });
  };
  document.querySelector('#responseform')?.addEventListener('submit', leaveQuestion);
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href]');
    if (link && source.isAttempt(link.href)) leaveQuestion();
  });
  let drag;
  let moved = false;

  function panelLimits() {
    const max = Math.max(0, document.documentElement.clientHeight - 92);
    return { min: Math.min(160, max), max };
  }
  function sizePanel() {
    const { min, max } = panelLimits();
    const height = Math.round(Math.max(min, Math.min(max, preferredHeight ?? panel.offsetHeight)));
    if (preferredHeight != null) {
      panel.setAttribute('data-resized', '');
      panel.style.height = `${height}px`;
    }
    grip.setAttribute('aria-valuemin', min);
    grip.setAttribute('aria-valuemax', max);
    grip.setAttribute('aria-valuenow', height);
    return height;
  }
  function resizePanel(height) {
    preferredHeight = height;
    preferredHeight = sizePanel();
  }
  let resizing;
  grip.onpointerdown = (event) => {
    if (event.button !== 0 || resizing) return;
    resizing = { id: event.pointerId, y: event.clientY, height: panel.offsetHeight };
    grip.setPointerCapture(event.pointerId);
    grip.setAttribute('data-dragging', '');
  };
  grip.onpointermove = (event) => {
    if (resizing?.id === event.pointerId && (resizing.moved || event.clientY !== resizing.y)) {
      resizing.moved = true;
      resizePanel(resizing.height + resizing.y - event.clientY);
    }
  };
  grip.onlostpointercapture = (event) => {
    if (resizing?.id !== event.pointerId) return;
    resizing = undefined;
    grip.removeAttribute('data-dragging');
    if (preferredHeight != null) bridge.remember({ height: preferredHeight });
  };
  grip.onfocus = sizePanel;
  grip.onkeydown = (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    resizePanel(panel.offsetHeight + (event.key === 'ArrowUp' ? 24 : -24));
    bridge.remember({ height: preferredHeight });
  };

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
    toggle.setAttribute('data-pressing', '');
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
    toggle.removeAttribute('data-pressing');
    toggle.removeAttribute('data-dragging');
    if (moved) bridge.remember({ left: toggle.offsetLeft, top: toggle.offsetTop });
  };
  toggle.onclick = (event) => {
    if (!moved || event.detail === 0) show(toggle.getAttribute('aria-expanded') === 'false');
    moved = false;
  };
  window.addEventListener('resize', () => {
    if (toggle.style.left) place(toggle.offsetLeft, toggle.offsetTop);
    sizePanel();
  });
  if (config.position) place(config.position.left, config.position.top);
  sizePanel();
  if (config.open) show(true, { focus: false, remember: false });
})();
