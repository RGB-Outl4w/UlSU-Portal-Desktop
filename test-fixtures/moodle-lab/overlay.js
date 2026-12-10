(() => {
  const ORIGIN = 'http://127.0.0.1:39170';

  function readQuestion(document, form) {
    const questions = [...form.querySelectorAll('.que')].filter((question) => question.getClientRects().length);
    if (questions.length !== 1 || !questions[0].matches('.multichoice, .truefalse')) return null;
    const [question] = questions;
    const controls = [...question.querySelectorAll('.answer input[type="radio"], .answer input[type="checkbox"]')];
    const choices = controls.map((input) => {
      const label = document.getElementById(input.getAttribute('aria-labelledby')) || input.labels?.[0];
      if (!label || !question.contains(label)) return '';
      const copy = label.cloneNode(true);
      copy.querySelectorAll('.answernumber, .accesshide').forEach((item) => item.remove());
      return copy.textContent.trim().replace(/\s+/g, ' ');
    });
    if (!choices.length || choices.some((choice) => !choice) || controls.some((input) => input.disabled || input.type !== controls[0].type)) return null;
    return { question: question.querySelector('.qtext')?.textContent.trim().replace(/\s+/g, ' '), choices, single: controls[0].type === 'radio' };
  }

  function mount({ document, url, fixture, provider }) {
    const courseModule = fixture?.courseModule;
    if (url.origin !== ORIGIN || url.pathname !== '/mod/quiz/attempt.php' || !/^\d+$/.test(url.searchParams.get('attempt') || '')
      || !Number.isInteger(courseModule) || !document.body.classList.contains(`cmid-${courseModule}`)
      || (url.searchParams.has('cmid') && url.searchParams.get('cmid') !== String(courseModule))) return null;
    const form = document.querySelector('#responseform');
    if (!form || document.querySelector('#ulportal-quiz-lab')) return null;

    const host = document.createElement('div');
    host.id = 'ulportal-quiz-lab';
    host.hidden = true;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <link rel="stylesheet" href="${ORIGIN}/ulportal-quiz-lab/overlay.css">
      <button id="lab-toggle" type="button" aria-controls="lab-panel" aria-expanded="false" title="Open or drag the quiz assistant">AI</button>
      <aside id="lab-panel" aria-labelledby="lab-title" hidden>
        <header><div><h2 id="lab-title">Quiz assistant</h2><p>Local Moodle lab</p></div>
          <button id="lab-close" type="button" aria-label="Close quiz assistant">✕</button></header>
        <div class="body">
          <p id="lab-scope">Checking the visible question…</p>
          <details id="lab-preview" hidden><summary>Preview the request</summary><pre id="lab-prompt"></pre></details>
          <div class="actions">
            <button id="lab-review" type="button" disabled>Ask GigaChat</button>
            <button id="lab-stop" type="button" hidden>Stop review</button>
          </div>
          <p id="lab-status" role="status"></p>
          <div id="lab-result" role="status"></div>
        </div>
      </aside>`;
    root.querySelector('link').addEventListener('load', () => { host.hidden = false; }, { once: true });
    document.body.append(host);
    const $ = (selector) => root.querySelector(selector);
    let active;
    let completed = false;
    let online = false;
    let pages = fixture.pages || [];

    function matchedIndex() {
      const visible = readQuestion(document, form);
      if (!visible) return -1;
      return pages.findIndex((approved) => approved.question === visible.question
        && (approved.answer.length === 1) === visible.single && approved.options.length === visible.choices.length
        && approved.options.every((text) => visible.choices.includes(text)));
    }

    function refresh() {
      const item = pages[matchedIndex()];
      $('#lab-scope').textContent = !item ? 'Review this question manually.' : online
        ? 'Only this synthetic question is sent to GigaChat. Your answers stay in Moodle.'
        : 'Local check uses the synthetic answer key. No request goes to GigaChat.';
      $('#lab-review').textContent = online ? 'Ask GigaChat' : 'Check locally';
      $('#lab-review').disabled = !item || Boolean(active) || completed;
      $('#lab-preview').hidden = !item;
      $('#lab-prompt').textContent = item?.prompt || (item ? [item.question, ...item.options].join('\n') : '');
      $('#lab-stop').hidden = !active;
    }

    function render(result, item) {
      const box = $('#lab-result');
      function put(tag, text, parent = box, className = '') {
        const node = document.createElement(tag);
        node.textContent = text;
        node.className = className;
        parent.append(node);
        return node;
      }
      box.replaceChildren();
      put('strong', online ? 'GigaChat review' : 'Local answer key');
      if (result.choices?.length) {
        const list = put('ul', '');
        for (const index of result.choices) put('li', item.options[index], list);
      } else {
        put('p', result.message || 'No choice was returned.');
      }
      if (result.explanation) put('p', result.explanation, box, 'explanation');
      if (result.incomplete) put('p', 'GigaChat reached the output length limit.');
      if (result.tokens != null) put('p', `Tokens reported by GigaChat: ${result.tokens}`, box, 'usage');
    }

    $('#lab-review').onclick = async () => {
      const index = matchedIndex();
      if (index < 0 || active || completed) return;
      const request = {};
      active = request;
      refresh();
      $('#lab-status').textContent = online ? 'Reviewing the visible question…' : '';
      const item = pages[index];
      const result = online ? await provider.review(index).catch(() => ({ error: 'network' }))
        : { choices: item.answer, explanation: item.explanation };
      if (active !== request) return;
      active = undefined;
      completed = !result.error;
      $('#lab-status').textContent = result.error ? 'Could not review this question. You can continue in Moodle.' : '';
      if (completed) render(result, item);
      refresh();
    };
    function stop() {
      if (!active) return;
      active = undefined;
      provider?.cancel().catch(() => {});
      $('#lab-status').textContent = 'Review stopped.';
      refresh();
    }
    $('#lab-stop').onclick = stop;

    const toggle = $('#lab-toggle');
    function show(open) {
      $('#lab-panel').hidden = !open;
      toggle.setAttribute('aria-expanded', open);
      (open ? $('#lab-close') : toggle).focus();
    }
    $('#lab-close').onclick = () => show(false);
    root.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !$('#lab-panel').hidden) show(false); });
    let drag;
    let moved = false;
    function place(left, top) {
      const viewport = document.documentElement;
      toggle.style.left = `${Math.max(4, Math.min(viewport.clientWidth - toggle.offsetWidth - 4, left))}px`;
      toggle.style.top = `${Math.max(4, Math.min(viewport.clientHeight - toggle.offsetHeight - 4, top))}px`;
      toggle.style.right = toggle.style.bottom = 'auto';
    }
    toggle.onpointerdown = (event) => {
      if (event.button !== 0) return;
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
      place(drag.left + dx, drag.top + dy);
    };
    toggle.onlostpointercapture = () => { drag = undefined; };
    toggle.onclick = (event) => {
      if (!moved || event.detail === 0) show($('#lab-panel').hidden);
      moved = false;
    };
    document.defaultView.addEventListener('resize', () => {
      if (toggle.style.left) place(toggle.offsetLeft, toggle.offsetTop);
    });

    refresh();
    if (provider) {
      Promise.all([provider.status(), provider.quiz()]).then(([status, quiz]) => {
        if (status.connected && quiz.pages?.length && !completed) {
          pages = quiz.pages;
          online = true;
          $('#lab-preview').open = true;
        }
        refresh();
      }).catch(() => {});
    }
    document.defaultView.addEventListener('pagehide', stop, { once: true });
    return host;
  }

  if (typeof module !== 'undefined') module.exports = mount;
  else mount({ document, url: new URL(window.location.href), fixture: window.ulportalQuizFixture, provider: window.quizGigaChat });
})();
