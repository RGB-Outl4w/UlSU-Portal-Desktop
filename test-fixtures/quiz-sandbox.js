// Offline practice fixture. The answer key is scripted, so this demo needs no AI service.
const answers = new Map([
  ['fixture-question-key', ['primary-key']],
  ['fixture-question-operations', ['select', 'join']],
]);
const notes = 'A primary key uniquely identifies each row. SELECT queries a relation. JOIN combines related rows.';
const $ = (selector) => document.querySelector(selector);
const pages = [...document.querySelectorAll('.quiz-page')];
const live = window.quizGigaChat;
const nav = [...document.querySelectorAll('.quiz-navigation [data-question]')];
const responses = new Map();
let livePages = [];
let liveWritten;
let page = 0;
let pending;
let liveRequest;

function readPage() {
  return [...pages[page].querySelectorAll('.que')].map((element) => {
    const controls = [...element.querySelectorAll('.answer input[type="radio"], .answer input[type="checkbox"]')];
    return {
      id: element.id,
      question: element.querySelector('.qtext').textContent.trim(),
      choices: controls.map((input) => ({
        id: input.value,
        text: input.labels[0].textContent.trim(),
        type: input.type,
        checked: input.checked,
      })),
    };
  });
}

function clearReview(message = '') {
  clearTimeout(pending);
  pending = undefined;
  $('#review-page').disabled = false;
  $('#stop').hidden = true;
  $('#review').replaceChildren();
  $('#prompt').value = '';
  $('#prompt-preview').hidden = true;
  $('#status').textContent = message;
  if (liveRequest) {
    liveRequest = undefined;
    live.cancel().catch(() => {});
  }
  $('#giga-result').replaceChildren();
  $('#written-result').replaceChildren();
}

function showPage(index) {
  clearReview();
  page = index;
  pages.forEach((element, number) => { element.hidden = number !== page; });
  $('#page-number').textContent = `Page ${page + 1} of ${pages.length}`;
  $('#previous').disabled = page === 0;
  $('#next').disabled = page === pages.length - 1;
  for (const [index, button] of nav.entries()) {
    if (index === 0 ? page === 0 : page === 1) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  updateGiga();
}

function renderReview(questions) {
  for (const { id, question, choices } of questions) {
    const section = document.createElement('section');
    section.className = 'card';
    section.dataset.question = id;
    const heading = document.createElement('h2');
    heading.textContent = question;
    section.append(heading);
    const suggested = answers.get(id);
    if (suggested && choices.length) {
      const list = document.createElement('ul');
      for (const choice of choices) {
        const row = document.createElement('li');
        row.dataset.choice = choice.id;
        const picked = suggested.includes(choice.id);
        row.classList.toggle('suggested', picked);
        const labels = [choice.text];
        if (picked) labels.push('Suggested');
        if (choice.checked) labels.push('Your choice');
        row.textContent = labels.join(' · ');
        list.append(row);
      }
      section.append(list);
    } else {
      section.append('Review manually in scripted mode.');
    }
    $('#review').append(section);
  }
}

$('#start').onclick = () => {
  $('#intro').hidden = true;
  $('#attempt').hidden = false;
  $('#assistant-toggle').hidden = false;
  $('#review-page').hidden = false;
  showPage(0);
};
$('#previous').onclick = () => showPage(page - 1);
$('#next').onclick = () => showPage(page + 1);
$('#stop').onclick = () => {
  clearReview('Review stopped.');
  updateGiga();
};
$('#review-page').onclick = () => {
  clearReview('Reviewing the visible page…');
  const questions = readPage();
  $('#review-page').disabled = true;
  $('#stop').hidden = false;
  pending = setTimeout(() => {
    renderReview(questions);
    const request = questions.filter(({ choices }) => choices.length)
      .map(({ question, choices }) => [question, ...choices.map(({ text }) => '- ' + text)].join('\n')).join('\n\n');
    if (request) {
      $('#prompt').value = Study.prompt({
        course: 'Database practice',
        topic: `Page ${page + 1}`,
        instruction: 'Explain the best choices for these practice questions. Cite the notes.\n\n' + request,
      }, [{ name: 'Synthetic course notes', text: notes }], (key, value) => (EN[key] || key).replace('{0}', value));
      $('#prompt-preview').hidden = false;
    }
    pending = undefined;
    $('#review-page').disabled = false;
    $('#stop').hidden = true;
    $('#status').textContent = 'Scripted suggestions ready.';
    updateGiga();
  }, 300);
};

for (const [index, button] of nav.entries()) {
  const flag = document.getElementById(button.dataset.question).querySelector('.flag');
  flag.onclick = () => {
    const marked = flag.getAttribute('aria-pressed') !== 'true';
    flag.setAttribute('aria-pressed', marked);
    flag.textContent = marked ? 'Remove flag' : 'Flag question';
    button.classList.toggle('flagged', marked);
  };
  button.onclick = () => {
    showPage(index === 0 ? 0 : 1);
    document.getElementById(button.dataset.question).scrollIntoView({ block: 'nearest' });
  };
}
$('#finish').onclick = () => {
  clearReview();
  showAssistant(false);
  $('#attempt').hidden = $('#assistant-toggle').hidden = true;
  const answered = [...document.querySelectorAll('.que')].filter((question) =>
    question.querySelector('input:checked') || question.querySelector('textarea')?.value.trim()).length;
  $('#completion').textContent = `${answered} of 3 answered. This attempt stays on this device.`;
  $('#fixture-summary').hidden = false;
  $('#resume').focus();
};
$('#resume').onclick = () => {
  $('#fixture-summary').hidden = true;
  $('#attempt').hidden = $('#assistant-toggle').hidden = false;
  showPage(page);
};

function showAssistant(open) {
  $('#assistant-panel').hidden = !open;
  $('#assistant-toggle').setAttribute('aria-expanded', open);
  if (open) $('#assistant-close').focus();
  else $('#assistant-toggle').focus();
}
const toggle = $('#assistant-toggle');
let drag;
let moved = false;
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
  toggle.style.left = `${Math.max(4, Math.min(innerWidth - toggle.offsetWidth - 4, drag.left + dx))}px`;
  toggle.style.top = `${Math.max(4, Math.min(innerHeight - toggle.offsetHeight - 4, drag.top + dy))}px`;
  toggle.style.right = toggle.style.bottom = 'auto';
};
toggle.onlostpointercapture = () => { drag = undefined; };
toggle.onclick = (event) => {
  if (!moved || event.detail === 0) showAssistant($('#assistant-panel').hidden);
  moved = false;
};
$('#assistant-close').onclick = () => showAssistant(false);
$('#assistant-panel').onkeydown = (event) => { if (event.key === 'Escape') showAssistant(false); };

function matchedQuestion() {
  const candidates = readPage().filter(({ choices }) => choices.length);
  if (candidates.length !== 1) return -1;
  const { question, choices } = candidates[0];
  return livePages.findIndex((fixture) => fixture.question === question && fixture.options.length === choices.length
    && fixture.options.every((text) => choices.some((choice) => choice.text === text
      && choice.type === (fixture.answer.length === 1 ? 'radio' : 'checkbox'))));
}

function renderGiga(result, fixture) {
  const written = !fixture.options;
  const box = $(written ? '#written-result' : '#giga-result');
  box.replaceChildren();
  const add = (tag, text, className = '', parent = box) => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    parent.append(node);
    return node;
  };
  add('strong', written ? 'GigaChat sample answer · written question' : 'GigaChat review');
  if (result.choices?.length) {
    const list = add('ul', '');
    for (const index of result.choices) add('li', fixture.options[index], '', list);
  } else {
    const empty = written ? 'GigaChat returned no text.' : 'GigaChat did not select a choice.';
    add(result.message && !written ? 'pre' : 'p', result.message || empty, written ? 'practice-explanation' : '');
  }
  if (result.explanation) add('p', result.explanation, 'practice-explanation');
  if (result.incomplete) add('p', 'GigaChat reached the output length limit.', 'sub');
  if (result.filtered) add('p', 'GigaChat restricted the reply content.', 'sub');
  if (result.tokens != null) add('p', `Tokens reported by GigaChat: ${result.tokens}`, 'sub giga-usage');
}

function writtenOnPage() {
  return Boolean(liveWritten && [...pages[page].querySelectorAll('.que.essay .qtext')]
    .some((element) => element.textContent.trim() === liveWritten.question));
}

function updateGiga() {
  const index = matchedQuestion();
  $('#giga-review').disabled = index < 0 || Boolean(liveRequest) || responses.has(index);
  $('#giga-request').hidden = index < 0;
  $('#giga-prompt').textContent = livePages[index]?.prompt || '';
  if (responses.has(index)) renderGiga(responses.get(index), livePages[index]);
  const hasWritten = writtenOnPage();
  $('#giga-written').hidden = $('#written-request').hidden = !hasWritten;
  $('#giga-written').disabled = Boolean(liveRequest) || responses.has('written');
  $('#written-prompt').textContent = hasWritten ? liveWritten.prompt : '';
  if (hasWritten && responses.has('written')) renderGiga(responses.get('written'), liveWritten);
}

async function askGiga(id, send) {
  if (liveRequest || responses.has(id)) return;
  clearReview('Asking GigaChat about the visible synthetic question…');
  const request = {};
  liveRequest = request;
  $('#review-page').disabled = true;
  $('#stop').hidden = false;
  updateGiga();
  const result = await send().catch(() => ({ error: 'network' }));
  if (liveRequest !== request) return;
  liveRequest = undefined;
  $('#review-page').disabled = false;
  $('#stop').hidden = true;
  $('#status').textContent = result.error
    ? `GigaChat could not review this question (${result.error}${result.status ? `, HTTP ${result.status}` : ''}).`
    : '';
  if (!result.error) responses.set(id, result);
  updateGiga();
}

$('#giga-review').onclick = () => {
  const index = matchedQuestion();
  if (index >= 0) return askGiga(index, () => live.review(index));
};
$('#giga-written').onclick = () => {
  if (writtenOnPage()) return askGiga('written', live.reviewWritten);
};

if (live) {
  Promise.all([live.status(), live.quiz()]).then(([status, quiz]) => {
    livePages = status.connected ? quiz.pages || [] : [];
    liveWritten = status.connected ? quiz.written : null;
    $('#giga-state').textContent = status.connected
      ? 'Personal GigaChat is connected. Only the previewed prompt for your selected action is sent.'
      : 'Connect a personal key in the app’s Practice quiz to try GigaChat here.';
    updateGiga();
  }).catch(() => { $('#giga-state').textContent = 'GigaChat connection could not be read.'; });
} else {
  $('#giga-state').textContent = 'Scripted review is available offline. Open the Electron quiz fixture to try GigaChat.';
}
