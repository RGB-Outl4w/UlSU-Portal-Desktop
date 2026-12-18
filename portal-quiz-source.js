// Shared between the Electron isolated renderer and the Android WebView reader.
(() => {
  const ORIGIN = 'https://portal.ulsu.ru';
  const normalize = (text) => typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  const credential = /\b(?:MoodleSession\w*|PHPSESSID|sesskey|Authorization)\s*[:=]\s*\S+/i;
  const excluded = '.answernumber, .accesshide, .sr-only, [hidden], [aria-hidden="true"], script, style, input, textarea';
  const media = 'img, video, audio, canvas, math, iframe, svg';

  function isAttempt(value, origin = ORIGIN) {
    try {
      const url = new URL(value);
      return url.origin === origin && url.pathname === '/mod/quiz/attempt.php'
        && !url.username && !url.password && /^\d+$/.test(url.searchParams.get('attempt') || '');
    } catch { return false; }
  }

  function read(document, url, origin = ORIGIN) {
    if (!isAttempt(url, origin)) return null;
    const styleFor = (node) => document.defaultView.getComputedStyle(node);
    function displayed(node) {
      if (!node.getClientRects().length || node.closest('[hidden], [aria-hidden="true"]')) return false;
      const style = styleFor(node);
      return style.visibility === 'visible' && style.opacity !== '0';
    }
    function textOf(node) {
      if (node.nodeType === 3) return node.nodeValue;
      if (node.nodeType !== 1 || node.matches(excluded)) return '';
      const style = styleFor(node);
      if (style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0') return '';
      if (node.tagName === 'BR') return ' ';
      const content = [...node.childNodes].map(textOf).join('');
      return /^(inline|contents)/.test(style.display) ? content : ` ${content} `;
    }
    const questions = [...document.querySelectorAll('#responseform .que')].filter(displayed);
    if (questions.length !== 1) return null;
    const [question] = questions;
    const area = question.querySelector('.qtext');
    const readable = (node) => node && displayed(node) && ![...node.querySelectorAll(media)].some(displayed);
    if (!readable(area)) return null;
    const text = textOf(area);
    if (question.matches('.shortanswer')) {
      const inputs = [...question.querySelectorAll('input[type="text"]')].filter(displayed);
      return inputs.length === 1 && !inputs[0].readOnly && !inputs[0].disabled
        ? clean({ question: text, kind: 'short' }) : null;
    }
    if (question.matches('.match, .randomsamatch')) {
      const menus = [...question.querySelectorAll('.answer select')].filter(displayed);
      if (menus.length < 2 || menus.length > 10 || menus.some((menu) => menu.disabled || menu.multiple)) return null;
      const rowText = menus.map((menu) => menu.closest('tr')?.querySelector('.text'));
      if (!rowText.every(readable)) return null;
      const menuText = (menu) => [...menu.options].filter((option) =>
        !option.disabled && !option.hidden && option.value !== '0' && option.value !== ''
      ).map((option) => normalize(option.textContent));
      const options = menuText(menus[0]);
      if (menus.some((menu) => JSON.stringify(menuText(menu)) !== JSON.stringify(options))) return null;
      return clean({ question: text, kind: 'match', rows: rowText.map(textOf), options });
    }
    if (!question.matches('.multichoice, .truefalse')) return null;
    const controls = [...question.querySelectorAll('.answer input[type="radio"], .answer input[type="checkbox"]')];
    if (controls.length < 2 || controls.length > 12 || controls.some((input) => input.disabled || input.type !== controls[0].type)) return null;
    const options = controls.map((input) => {
      const label = document.getElementById(input.getAttribute('aria-labelledby')) || input.labels?.[0];
      if (!label || !question.contains(label) || !displayed(label) || [...label.querySelectorAll(media)].some(displayed)) return '';
      return textOf(label);
    });
    return clean({ question: text, options, single: controls[0].type === 'radio' });
  }

  function clean(snapshot) {
    const question = normalize(snapshot?.question);
    if (!question || question.length > 1200 || credential.test(question)) return null;
    if (snapshot.kind === 'short') return { question, kind: 'short' };
    const matching = snapshot.kind === 'match';
    if ((!matching && typeof snapshot.single !== 'boolean') || !Array.isArray(snapshot.options)
      || snapshot.options.length < 2 || snapshot.options.length > 12) return null;
    const options = snapshot.options.map(normalize);
    const rows = matching && Array.isArray(snapshot.rows) ? snapshot.rows.map(normalize) : [];
    if ((matching && (rows.length < 2 || rows.length > 10)) || new Set(options).size !== options.length
      || [...options, ...rows].some((text) => !text || text.length > 400 || credential.test(text))
      || question.length + options.join('').length + rows.join('').length > 3600) return null;
    if (matching) return { question, kind: 'match', rows, options };
    return { question, options, single: snapshot.single };
  }

  function prepare(snapshot, lang) {
    const page = clean(snapshot);
    if (!page) return null;
    const copy = require('./portal-quiz-copy.json')[lang === 'en' ? 'en' : 'ru'];
    const instruction = copy[page.kind === 'short' ? 'shortPrompt' : page.kind === 'match' ? 'matchPrompt'
      : page.single ? 'singlePrompt' : 'multiplePrompt'];
    const rows = (page.rows || []).map((text, index) => `${String.fromCharCode(65 + index)}. ${text}`);
    const options = (page.options || []).map((text, index) => `${index + 1}. ${text}`);
    return { ...page, oneBased: true, prompt: [instruction, copy.dataPrompt, page.question, ...rows, ...options].join('\n') };
  }

  // Moodle's fallback renderer can repeat the same message with no theme or error code.
  function databaseError(document) {
    if (!document.body || document.querySelector('#responseform, .que, input[type="password"], textarea')) return false;
    const message = /^(?:(?:error reading from database|ошибка чтения из базы данных|ошибка чтения базы данных)[.!]?\s*)+$/i;
    if (message.test(normalize(document.body.innerText))) return true;
    return [...document.querySelectorAll('.errorbox, .errormessage, .alert-danger, [data-rel="fatalerror"]')]
      .some(el => message.test(normalize(el.innerText)) || /\bdmlreadexception\b/i.test(el.innerText));
  }

  const api = { isAttempt, read, prepare, databaseError };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.UlPortalQuizSource = api;
})();
