// Offline practice fixture. The answer key is scripted, so this demo needs no AI service.
const answers = new Map([
  ['fixture-question-key', ['primary-key']],
  ['fixture-question-operations', ['select', 'join']],
]);
const notes = 'A primary key uniquely identifies each row. SELECT queries a relation. JOIN combines related rows.';
const $ = (selector) => document.querySelector(selector);
const pages = [...document.querySelectorAll('.quiz-page')];
let page = 0;
let pending;

function readPage() {
  return [...pages[page].querySelectorAll('.que')].map((element) => {
    const controls = [...element.querySelectorAll('.answer input[type="radio"], .answer input[type="checkbox"]')];
    return {
      id: element.id,
      question: element.querySelector('.qtext').textContent.trim(),
      choices: controls.map((input) => ({
        id: input.value,
        text: input.labels[0].textContent.trim(),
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
}

function showPage(index) {
  clearReview();
  page = index;
  pages.forEach((element, number) => { element.hidden = number !== page; });
  $('#page-number').textContent = `Page ${page + 1} of ${pages.length}`;
  $('#previous').disabled = page === 0;
  $('#next').disabled = page === pages.length - 1;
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
      section.append('Review manually.');
    }
    $('#review').append(section);
  }
}

$('#start').onclick = () => {
  $('#start').hidden = true;
  $('#attempt').hidden = false;
  $('#review-page').hidden = false;
  showPage(0);
};
$('#previous').onclick = () => showPage(page - 1);
$('#next').onclick = () => showPage(page + 1);
$('#stop').onclick = () => clearReview('Review stopped.');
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
  }, 300);
};
