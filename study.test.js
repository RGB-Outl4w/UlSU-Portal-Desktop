// Run with node build-study-vendor.js followed by npx electron study.test.js.
const { app, BrowserWindow, nativeTheme } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'ulportal-study-')));

function samplePdf(content) {
  return pdfWithObjects([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ]);
}

function pdfWithObjects(objects) {
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((obj, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
    return offset;
  });
  const size = objects.length + 1;
  return pdf + `xref\n0 ${size}\n0000000000 65535 f \n${offsets.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
}

function textBoxPdf(tagged = true) {
  const lines = [
    ['количественн', 30, 700], ['ые', 66, 686],
    ['порядковые', 30, 655], ['неупорядочен', 130, 658], ['ные', 162.4, 644],
    ['по', 30, 610], ['времени', 12, 596],
  ];
  const glyphs = [...new Set(lines.flatMap(([label]) => [...label]))];
  const code = (character) => (65 + glyphs.indexOf(character)).toString(16);
  const map = `begincmap\n1 begincodespacerange\n<00> <ff>\nendcodespacerange\n${glyphs.length} beginbfchar\n` +
    glyphs.map((character) => `<${code(character)}> <${character.charCodeAt(0).toString(16).padStart(4, '0')}>`).join('\n') + '\nendbfchar\nendcmap';
  const content = lines.map(([label, x, y], i) =>
    `/Span << /MCID ${i} >> BDC BT /F1 12 Tf ${x} ${y} Td <${[...label].map(code).join('')}> Tj ET EMC`).join('\n');
  return pdfWithObjects([
    tagged ? '<< /Type /Catalog /Pages 2 0 R /StructTreeRoot 7 0 R /MarkInfo << /Marked true >> >>'
      : '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /StructParents 0 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /ToUnicode 6 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Length ${map.length} >>\nstream\n${map}\nendstream`,
    '<< /Type /StructTreeRoot /K [8 0 R 9 0 R 10 0 R] /ParentTree 14 0 R /RoleMap << /Textbox /Sect >> >>',
    ...[11, 12, 13].map((p) => `<< /Type /StructElem /S /Textbox /P 7 0 R /Pg 3 0 R /K [${p} 0 R] >>`),
    ...[[8, '0 1'], [9, '2 3 4'], [10, '5 6']].map(([box, ids]) => `<< /Type /StructElem /S /P /P ${box} 0 R /Pg 3 0 R /K [${ids}] >>`),
    '<< /Nums [0 [11 0 R 11 0 R 12 0 R 12 0 R 12 0 R 13 0 R 13 0 R]] >>',
  ]);
}

app.whenReady().then(async () => {
  nativeTheme.themeSource = 'dark';
  const win = new BrowserWindow({ show: false, width: 390, height: 820, useContentSize: true });
  win.webContents.on('console-message', (event) => {
    if (event.level === 'error') console.error(event.message);
  });
  // Use the actual file origin, CSP and script URLs, while keeping the app disconnected.
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['https://*/*', 'http://*/*'] }, (_details, done) => done({ cancel: true }));
  const fixture = path.join(__dirname, 'index.html');
  await win.webContents.debugger.attach();
  const debuggerClient = win.webContents.debugger;
  debuggerClient.on('message', async (_event, method, params) => {
    if (method === 'Fetch.requestPaused') await debuggerClient.sendCommand('Fetch.failRequest', { requestId: params.requestId, errorReason: 'Aborted' });
  });
  await debuggerClient.sendCommand('Fetch.enable', { patterns: [{ urlPattern: '*/app.js' }] });
  try {
    await win.loadFile(fixture);
    const result = await win.webContents.executeJavaScript(`(async () => {
      const page = { type: 'page', name: '1.1 Базы данных', url: '/mod/page/view.php?id=1' };
      const resource = { type: 'resource', name: '1.1 Конспект', url: '/mod/resource/view.php?id=2' };
      const restricted = { type: 'page', name: 'Closed', restricted: 'Locked' };
      const section = { name: 'Раздел', summary: '<p>Цель</p>', activities: [
        page, resource, restricted, { type: 'quiz', name: 'Test' }, { type: 'label', content: '<p>Тема</p>' },
      ] };
      const selected = Study.sectionItems(section, (key) => key);
      const softWrap = await Study.collect([{
        type: 'label', name: 'Wrapped text',
        content: '<p>количественн&shy;<br>ые</p><p>упорядоченн<br>ые</p><p>северо-<br>западный</p>',
      }], { budget: 5000 });
      const markup = '<main role="main"><div class="box generalbox"><p>Привет &amp; мир</p><script>hidden secret</script><form>private<input value="MAX"></form><a href="/?sesskey=private">ссылка</a></div></main>';
      const failures = await Study.collect([page, restricted, resource], {
        read: async (url) => {
          if (url.includes('resource')) throw new Error('STUDY_MISSING');
          return { url, type: 'text/html', bytes: new TextEncoder().encode(markup) };
        },
        signal: new AbortController().signal, budget: 5000,
      });
      const sessionReads = [];
      const sessionResults = await Study.collect([page, resource, { ...page, url: '/mod/page/view.php?id=3' }, selected[0], page], {
        read: async (url) => {
          sessionReads.push(url);
          if (url.includes('resource')) throw new Error('STUDY_EXPIRED');
          return { url, type: 'text/html', bytes: new TextEncoder().encode(markup) };
        },
        budget: 5000,
      });
      const abort = new AbortController();
      const cancelled = await Study.collect([page, resource], {
        read: async () => { abort.abort(); return { type: 'text/html', bytes: new TextEncoder().encode(markup) }; },
        signal: abort.signal, budget: 5000,
      });
      let requests = 0;
      const duplicates = await Study.collect([page, page, { ...page, url: '/mod/page/view.php?id=3' }], {
        read: async (url) => { requests++; return { url, type: 'text/html', bytes: new TextEncoder().encode(markup) }; },
        signal: new AbortController().signal, budget: 20,
      });
      const book = { type: 'book', name: 'Book', url: '/mod/book/view.php?id=4&chapterid=8' };
      const bookFallback = await Study.collect([book], {
        read: async (url) => {
          if (url.includes('/print/')) throw new Error('STUDY_RESTRICTED');
          return { url, type: 'text/html', bytes: new TextEncoder().encode('<main role="main"><div class="book_content">Chapter eight</div></main>') };
        },
        budget: 5000,
      });
      const resourceRequests = [];
      const wrapped = await Study.collect([resource], {
        read: async (url) => {
          resourceRequests.push(url);
          if (url.includes('/mod/resource/view.php')) return {
            url, type: 'text/html', bytes: new TextEncoder().encode('<div id="region-main"><a href="/pluginfile.php/1/mod_page/content/1/example.pdf">Illustration</a><p class="resourceworkaround"><a href="/pluginfile.php/2/mod_resource/content/3/lecture.mp4">Main resource</a></p></div>'),
          };
          return { type: 'video/mp4' };
        },
        budget: 5000,
      });
      const z = await Study.loadZip();
      const office = async (format, entries) => {
        const writer = new z.ZipWriter(new z.Uint8ArrayWriter(), { useWebWorkers: false });
        for (const [name, xml] of Object.entries(entries)) await writer.add(name, new z.TextReader(xml));
        const data = await writer.close();
        return Study.documentText({ bytes: data, url: 'https://portal.ulsu.ru/file.' + format, type: '' }, new AbortController().signal, (key, value) => key.replace('{0}', value));
      };
      const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
      const slide = 'http://schemas.openxmlformats.org/drawingml/2006/main';
      const docx = await office('docx', { 'word/document.xml': '<w:document xmlns:w="' + word + '"><w:p><w:r><w:t>Кириллица</w:t></w:r></w:p></w:document>' });
      const pptx = await office('pptx', {
        'ppt/slides/slide10.xml': '<s:p xmlns:s="' + slide + '"><s:t>Десять</s:t></s:p>',
        'ppt/slides/slide2.xml': '<a:p xmlns:a="' + slide + '"><a:t>Два</a:t></a:p>',
      });
      const wordLayout = await office('docx', { 'word/document.xml': '<w:p xmlns:w="' + word + '"><w:r><w:t>SELECT</w:t><w:tab/><w:t>column</w:t><w:br/><w:t>FROM table</w:t></w:r></w:p>' });
      const slideLayout = await office('pptx', { 'ppt/slides/slide1.xml': '<a:p xmlns:a="' + slide + '"><a:r><a:t>First line</a:t></a:r><a:br/><a:r><a:t>Second line</a:t></a:r></a:p>' });
      const splitPdf = await Study.documentText({ type: 'application/pdf', bytes: new TextEncoder().encode(${JSON.stringify(samplePdf('BT /F1 12 Tf 30 700 Td (Tr) Tj /F1 11.8 Tf (uncate) Tj /F1 12 Tf ( table) Tj 0 -18 Td (SELECT 1) Tj ET'))}) });
      const validPdf = await Study.documentText({ type: 'application/pdf', bytes: new TextEncoder().encode(${JSON.stringify(samplePdf('BT /F1 12 Tf 30 700 Td (Study assistant) Tj ET'))}) });
      const boxPdf = await Study.documentText({ type: 'application/pdf', bytes: new TextEncoder().encode(${JSON.stringify(textBoxPdf())}) });
      const untaggedBoxPdf = await Study.documentText({ type: 'application/pdf', bytes: new TextEncoder().encode(${JSON.stringify(textBoxPdf(false))}) });
      const scanned = await Study.documentText({ type: 'application/pdf', bytes: new TextEncoder().encode(${JSON.stringify(samplePdf(''))}) });
      const pdf = await import('./study-vendor/pdf.min.mjs');
      const bad = await office('docx', { 'word/document.xml': '<!DOCTYPE a [<!ENTITY leak "private">]><a>&leak;</a>' })
        .then(() => '', (e) => e.message);
      const older = await Study.documentText({ type: 'application/msword', bytes: new Uint8Array(), url: 'https://portal.ulsu.ru/file.doc' })
        .then(() => '', (e) => e.message);
      return {
        selected: selected.map((item) => item.type),
        softWrap: softWrap[0].text,
        grouping: Study.topics(selected).map((g) => g.items.length),
        numberedTopics: Study.topics([
          page, { ...resource, name: 'Тема 1.1 — конспект' },
          { ...page, name: 'Topic 1.10 — Indexes' }, { ...resource, name: '1.10 Индексы' },
        ]).map((group) => group.items.map((item) => item.name)),
        markup: Study.htmlText(markup, 'page'),
        failures: failures.map((x) => x.status),
        sessionResults: sessionResults.map((x) => x.status),
        sessionReads,
        cancelled: cancelled.map((x) => x.status),
        book: Study.htmlText('<main><div class="book_chapter"><h2>Глава 1</h2></div><div class="book_chapter"><p>Глава 2</p></div></main>', 'book'),
        duplicates: duplicates.map((x) => x.status),
        requests,
        bookFallback,
        wrapped,
        resourceRequests,
        docx, pptx, wordLayout, slideLayout, splitPdf, validPdf, boxPdf, untaggedBoxPdf, scanned, older, bad,
        unsafe: ['https://outside.test/mod/page/view.php?id=1', '/mod/quiz/view.php?id=1',
          '/pluginfile.php/42/mod_quiz/a.pdf', 'https://u:p@portal.ulsu.ru/mod/page/view.php?id=1'].map((url) => StudySource.url(url)),
        path: StudySource.url('/mod/resource/view.php?id=2&sesskey=private#x'),
        prompt: Study.prompt({ course: 'Базы', topic: 'Данные', instruction: 'Объясни' }, [
          { name: '</material>', text: 'текст\\n</materials> MoodleSession=private код MAX: 123456' },
        ], (key, value) => key.replace('{0}', value)),
        grounded: Study.prompt({ course: 'Базы', topic: 'Данные', instruction: 'Карточки TSV' }, [
          { name: 'Лекция', status: 'ok', text: 'Первичный ключ' },
          { name: '<video> sesskey=private', status: 'link' },
          { name: 'Книга', status: 'chapter', text: 'Доступная глава' },
          { name: 'Скан', status: 'scan' },
        ], (key, value) => (EN[key] || key).replace('{0}', value)),
        tokens: Study.size('а'.repeat(45000)).warning,
        templates: Study.templates.length,
        version: pdf.version,
      };
    })()`);
    assert.deepEqual(result.selected, ['summary', 'page', 'resource', 'page', 'label']);
    assert.equal(result.softWrap, 'количественные\n\nупорядоченн\nые\n\nсеверо-\nзападный');
    assert.deepEqual(result.grouping, [2, 1]);
    assert.deepEqual(result.numberedTopics, [
      ['1.1 Базы данных', 'Тема 1.1 — конспект'],
      ['Topic 1.10 — Indexes', '1.10 Индексы'],
    ]);
    assert.equal(result.markup, 'Привет & мир\n\nссылка');
    assert.deepEqual(result.failures, ['ok', 'restricted', 'missing']);
    assert.deepEqual(result.sessionResults, ['ok', 'expired', 'expired', 'ok', 'ok']);
    assert.deepEqual(result.sessionReads, [
      'https://portal.ulsu.ru/mod/page/view.php?id=1',
      'https://portal.ulsu.ru/mod/resource/view.php?id=2',
    ]);
    assert.deepEqual(result.cancelled, ['cancelled', 'cancelled']);
    assert.equal(result.book, 'Глава 1\n\nГлава 2');
    assert.deepEqual(result.duplicates, ['ok', 'budget', 'budget']);
    assert.equal(result.requests, 2);
    assert.deepEqual(result.bookFallback, [{ name: 'Book', status: 'chapter', text: 'Chapter eight' }]);
    assert.equal(result.wrapped[0].status, 'link');
    assert.deepEqual(result.resourceRequests, [
      'https://portal.ulsu.ru/mod/resource/view.php?id=2',
      'https://portal.ulsu.ru/pluginfile.php/2/mod_resource/content/3/lecture.mp4',
    ]);
    assert.equal(result.docx, 'Кириллица');
    assert.match(result.pptx, /Два[\s\S]*Десять/);
    assert.equal(result.splitPdf, 'Truncate table\nSELECT 1');
    assert.equal(result.boxPdf, 'количественные\nпорядковые\nнеупорядоченные\nпо\nвремени');
    assert.match(result.untaggedBoxPdf, /количественн\nые/);
    assert.equal(result.wordLayout, 'SELECT\tcolumn\nFROM table');
    assert.equal(result.slideLayout, 'Слайд 1\nFirst line\nSecond line');
    assert.equal(result.validPdf, 'Study assistant');
    assert.equal(result.scanned, '');
    assert.equal(result.bad, 'STUDY_INVALID');
    assert.equal(result.older, 'STUDY_UNSUPPORTED');
    assert.deepEqual(result.unsafe, [null, null, null, null]);
    assert.equal(result.path, 'https://portal.ulsu.ru/mod/resource/view.php?id=2');
    assert.match(result.prompt, /Базы[\s\S]*Объясни[\s\S]*&lt;\/materials&gt;/);
    assert.doesNotMatch(result.prompt, /private/);
    assert.doesNotMatch(result.prompt, /123456/);
    assert.match(result.grounded, /<task>\s*Карточки TSV\s*<\/task>/);
    assert.match(result.grounded, /<material id="S1">\s*<title>Лекция<\/title>\s*Первичный ключ/);
    assert.match(result.grounded, /<material id="S2">\s*<title>Книга<\/title>\s*Доступная глава/);
    assert.match(result.grounded, /<coverage>[\s\S]*&lt;video&gt; sesskey=\[…\][\s\S]*\[S2\][\s\S]*Скан[\s\S]*<\/coverage>/);
    assert.match(result.grounded, /Only the available book chapter was extracted/);
    assert.match(result.grounded, /PDF has no selectable text/);
    assert.match(result.grounded, /Cite sources by ID/);
    assert.doesNotMatch(result.grounded, /private|id="S3"/);
    assert.doesNotMatch(result.prompt, /<coverage>/);
    assert.equal(result.tokens, true);
    assert.equal(result.templates, 6);
    assert.ok(result.version);

    await debuggerClient.sendCommand('Fetch.disable');
    const verifyUi = async () => {
      const calls = [];
      let back;
      localStorage.setItem('notice-v1', '1');
      localStorage.setItem('lang', 'en');
      const noop = () => {};
      window.portal = {
        platform: 'android', theme: noop, setLang: noop, about: async () => ({ version: '1.2.12' }),
        onBack: (callback) => { back = callback; }, onSession: noop, onUnread: noop, onNavigate: noop, onSignedIn: noop,
        onUpdateProgress: noop,
        get: async () => { throw new Error('OFFLINE'); }, ajax: async () => { throw new Error('OFFLINE'); },
        studyRead: async (_id, url) => {
          if (url.endsWith('?id=2')) throw new Error('STUDY_RESTRICTED');
          return {
            url, type: 'text/html', bytes: new TextEncoder().encode('<div role="main"><p>Реальные учебные данные</p></div>'),
          };
        },
        studyCancel: async () => {},
        studyCopy: async (text) => calls.push({ copy: text }),
        saveData: async (name, text) => { calls.push({ name, text }); return name; },
        open: async (url) => calls.push({ open: url }),
      };
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'app.js';
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      ui.course.tab = 'content';
      const course = views.course.render({ sections: [{ id: 'section-1', name: 'Databases', summary: '<p>Цель</p>', activities: [
        { name: '1.1 Data', type: 'page', url: 'https://portal.ulsu.ru/mod/page/view.php?id=1' },
        { name: 'Topic 1.1 Notes', type: 'page', url: 'https://portal.ulsu.ru/mod/page/view.php?id=2' },
        { name: 'Other', type: 'page', url: 'https://portal.ulsu.ru/mod/page/view.php?id=3' },
      ] }] });
      document.querySelector('#content').replaceChildren(...course);
      const opener = document.querySelector('.study-section-action button');
      opener.focus();
      const beforeFocus = document.activeElement === opener;
      opener.click();
      const dlg = document.querySelector('#study');
      if (!dlg.querySelector('button#study-template[aria-haspopup="menu"]')) throw new Error('Task templates must open the themed menu');
      const topic = dlg.querySelector('#study-topic');
      topic.click();
      back();
      const backClosesMenu = dlg.open && !dlg.querySelector(':popover-open');
      topic.click();
      dlg.querySelectorAll('#ctx button')[1].click();
      const picks = dlg.querySelectorAll('input:checked').length;
      const buttons = () => [...dlg.querySelectorAll('button')];
      buttons().find((button) => button.textContent === 'Extract text').click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      const preview = dlg.querySelector('textarea[readonly]').value;
      const withinViewport = dlg.getBoundingClientRect().width <= innerWidth && dlg.scrollWidth <= dlg.clientWidth;
      buttons().find((button) => button.textContent === 'Copy and open ChatGPT').click();
      buttons().find((button) => button.textContent === 'Save .txt').click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      const closeEvent = new Promise((resolve) => dlg.addEventListener('close', resolve, { once: true }));
      back();
      await Promise.race([closeEvent, new Promise((resolve) => setTimeout(resolve, 2000))]);
      return { picks, preview, withinViewport, calls, backClosesMenu, closed: !dlg.open && !dlg.childElementCount,
        open: dlg.open, retained: dlg.childElementCount, dialogs: [...document.querySelectorAll('dialog[open]')].map((el) => el.id),
        restored: document.activeElement === opener, beforeFocus, focused: document.activeElement?.outerHTML.slice(0, 120) };
    };
    const ui = await win.webContents.executeJavaScript('(' + verifyUi.toString() + ')()');
    assert.equal(ui.picks, 2);
    assert.equal(ui.backClosesMenu, true);
    assert.match(ui.preview, /Explain the material[\s\S]*<material id="S1">[\s\S]*Реальные учебные данные/);
    assert.match(ui.preview, /<coverage>\s*Topic 1\.1 Notes — Access restricted\s*<\/coverage>/);
    assert.equal(ui.withinViewport, true);
    assert.ok(ui.calls.some((call) => call.copy === ui.preview));
    assert.ok(ui.calls.some((call) => call.name === '1.1 Data.txt' && call.text === ui.preview));
    assert.ok(ui.calls.some((call) => call.open === 'https://chatgpt.com/'));
    assert.equal(ui.closed, true, JSON.stringify({ open: ui.open, retained: ui.retained, dialogs: ui.dialogs }));
    assert.equal(ui.restored, true, JSON.stringify({ beforeFocus: ui.beforeFocus, focused: ui.focused }));

    const measureDialog = async () => {
      const openers = [
        document.querySelector('.study-section-action button'),
        [...document.querySelectorAll('.hero-actions button')].find((button) => button.textContent === 'AI Study Assistant'),
      ];
      const gaps = openers.map((button) => {
        const label = [...button.childNodes].find((node) => node.textContent === 'AI Study Assistant');
        const range = document.createRange();
        range.selectNodeContents(label);
        return range.getBoundingClientRect().left - button.querySelector('svg').getBoundingClientRect().right;
      });
      openers[0].click();
      const dialog = document.querySelector('#study');
      const style = getComputedStyle(dialog);
      const background = style.backgroundColor;
      const opacity = style.opacity;
      const template = dialog.querySelector('#study-template');
      const custom = dialog.querySelector('textarea:not([readonly])');
      const initiallyHidden = custom.getBoundingClientRect().height === 0;
      template.focus();
      template.click();
      const menu = dialog.querySelector('#ctx:popover-open');
      const menuBackground = getComputedStyle(menu).backgroundColor;
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      const keyboardSelection = document.activeElement.textContent;
      [...menu.querySelectorAll('button')].find((button) => button.textContent === 'Custom instructions').click();
      const height = custom.getBoundingClientRect().height;
      const fits = dialog.getBoundingClientRect().width <= innerWidth && dialog.scrollWidth <= dialog.clientWidth;
      const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
      dialog.close();
      await closed;
      return { viewport: innerWidth, gaps, background, menuBackground, keyboardSelection, opacity, initiallyHidden, height, fits };
    };
    const layouts = [];
    for (const [width, height, theme] of [[390, 650, 'dark'], [1244, 820, 'dark'], [1244, 820, 'light']]) {
      nativeTheme.themeSource = theme;
      win.setContentSize(width, height);
      layouts.push(await win.webContents.executeJavaScript('(' + measureDialog.toString() + ')()'));
    }
    assert.deepEqual(layouts.map(({ viewport }) => viewport), [390, 1244, 1244]);
    for (const layout of layouts) {
      assert.match(layout.background, /^rgb\(/, 'dialog surface should be opaque');
      assert.equal(layout.menuBackground, layout.background, 'dropdown should use the current theme surface');
      assert.equal(layout.keyboardSelection, 'Test my knowledge');
      assert.equal(layout.opacity, '1', 'opening the dialog should keep it opaque');
      assert.ok(layout.gaps.every((gap) => Math.round(gap) >= 6), JSON.stringify(layout));
      assert.equal(layout.initiallyHidden, true);
      assert.ok(layout.height >= 100, JSON.stringify(layout));
      assert.equal(layout.fits, true);
    }

    win.setContentSize(390, 650);
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.study-section-action button').click();
      document.querySelector('#study-template').scrollIntoView({ block: 'end' });
    })()`);
    const openerPosition = () => win.webContents.executeJavaScript(`(() => {
      const r = document.querySelector('#study-template').getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    const clickOpener = async () => {
      const point = await openerPosition();
      await debuggerClient.sendCommand('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
      await debuggerClient.sendCommand('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
    };
    await clickOpener();
    const menuTop = () => win.webContents.executeJavaScript("parseFloat(document.querySelector('#ctx:popover-open').style.top)");
    const before = { opener: (await openerPosition()).y, menu: await menuTop() };
    await win.webContents.executeJavaScript(`(async () => {
      document.querySelector('.study-body').scrollTop += 24;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    })()`);
    const after = { opener: (await openerPosition()).y, menu: await menuTop() };
    assert.ok(after.opener < before.opener, 'the study panel should scroll');
    assert.equal(Math.round(after.menu - before.menu), after.opener - before.opener, 'menu should follow its opener on scroll');
    await clickOpener();
    assert.equal(await win.webContents.executeJavaScript("document.querySelector('#ctx:popover-open') === null"), true, 'second tap closes the menu');
    console.log('Study Assistant tests passed');
    app.exit(0);
  } catch (e) {
    console.error(e);
    app.exit(1);
  }
});
