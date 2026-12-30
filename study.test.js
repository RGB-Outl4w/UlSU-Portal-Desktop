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
  const win = new BrowserWindow({ show: false, width: 390, height: 820, useContentSize: true, webPreferences: { backgroundThrottling: false } });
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
  await debuggerClient.sendCommand('Fetch.enable', { patterns: [{ urlPattern: '*/app.js' }, { urlPattern: '*/practice-quiz.js' }] });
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
      const [plain] = await Study.collect([page], {
        read: async url => ({ url, type: 'text/plain; charset=UTF-8', bytes: new TextEncoder().encode('Введение') }),
      });
      if (plain.text !== 'Введение') throw new Error('Text response on a page was lost');
      const emptyBox = Study.htmlText('<div id="region-main"><div class="box generalbox"></div><div class="pagecontent">Тема</div></div>', 'page');
      if (!emptyBox.includes('Тема')) throw new Error('Empty Moodle box masked the page text');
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
      let budgetReads = 0;
      const bounded = await Study.collect([
        page, resource, { ...page, url: '/mod/page/view.php?id=3' }, restricted, { type: 'url' },
        { ...page, url: '/mod/page/view.php?id=4' }, page,
      ], {
        read: async url => {
          budgetReads++;
          return { url, type: 'text/plain', bytes: new TextEncoder().encode(url.includes('resource') ? 'too long' : 'abc') };
        },
        budget: 6,
      });
      const mutable = { name: 'Source', text: 'first <tag> sesskey=private' };
      const preview = (instruction) => Study.prompt({ instruction, omitTitles: true }, [mutable], (key) => key);
      const initial = preview('Initial');
      const editedTask = preview('Edited');
      mutable.text = 'revised <tag> &amp; password=private';
      const editedSource = preview('Edited');
      mutable.text = [
        'Authorization: Basic\\u00a0fixtureOne==', 'authorization:\\tBearer fixtureTwo',
        'db_password="fixtureThree with spaces"', 'x_access_token=fixtureFour',
        'пароль:\\nExample', 'password\\n= prose', 'notpassword=ordinary',
      ].join('\\n');
      const protectedSource = preview('proxy_authorization: basic fixtureFive');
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
      let pdfReads = 0;
      const [recovered] = await Study.collect([resource], {
        read: async url => {
          pdfReads++;
          return { url, type: 'application/octet-stream',
            bytes: new TextEncoder().encode(${JSON.stringify(samplePdf('BT /F1 12 Tf 30 700 Td (Readable) Tj ET /Missing Do'))}) };
        },
      });
      if (pdfReads !== 1 || recovered.text !== 'Readable' || recovered.status !== 'recovered')
        throw new Error('Bad PDF recovery ' + JSON.stringify(recovered));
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
        bounded: bounded.map((x) => x.status),
        budgetReads, initial, editedTask, editedSource, protectedSource,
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
    assert.equal(result.requests, 1, 'a full budget skips all remaining reads');
    assert.deepEqual(result.bounded, ['ok', 'budget', 'ok', 'restricted', 'link', 'budget', 'budget']);
    assert.equal(result.budgetReads, 3, 'a smaller item may still fit after an oversized one');
    assert.match(result.initial, /Initial[\s\S]*first &lt;tag&gt;/);
    assert.match(result.editedTask, /Edited[\s\S]*first &lt;tag&gt;/);
    assert.match(result.editedSource, /Edited[\s\S]*revised &lt;tag&gt; &amp;amp;/);
    assert.doesNotMatch(result.editedSource, /first/);
    assert.doesNotMatch(result.initial + result.editedTask + result.editedSource, /private|<tag>/);
    assert.doesNotMatch(result.protectedSource, /fixture|with spaces/);
    assert.equal(result.protectedSource.split('=[…]').length - 1, 5);
    assert.match(result.protectedSource, /пароль:\nExample\npassword\n= prose\nnotpassword=ordinary/);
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
      let finishRead;
      let rejectFile;
      window.settleStudyMotion = async (dialog) => {
        const animations = dialog.getAnimations();
        await Promise.race([
          Promise.allSettled(animations.map((animation) => animation.finished)),
          new Promise((resolve) => setTimeout(resolve, 320)),
        ]);
        for (const animation of animations) if (animation.playState === 'running') animation.finish();
      };
      localStorage.setItem('notice-v1', '1');
      localStorage.setItem('lang', 'en');
      const noop = () => {};
      window.portal = {
        platform: 'android', theme: noop, setLang: noop, about: async () => ({ version: '1.2.12' }),
        onBack: (callback) => { back = callback; }, onSession: noop, onUnread: noop, onNavigate: noop, onSignedIn: noop,
        onUpdateProgress: noop,
        get: async () => { throw new Error('OFFLINE'); }, ajax: async () => { throw new Error('OFFLINE'); },
        file: () => new Promise((_, reject) => { rejectFile = reject; }),
        studyRead: async (_id, url) => {
          if (url.endsWith('?id=2')) throw new Error('STUDY_RESTRICTED');
          if (url.endsWith('?id=3')) throw new Error('STUDY_INVALID');
          await new Promise((resolve) => { finishRead = resolve; });
          return {
            url, type: 'text/html', bytes: new TextEncoder().encode('<div role="main"><p>Реальные учебные данные</p></div>'),
          };
        },
        studyCancel: async () => {},
        gigaChat: async (action, data) => {
          calls.push({ action, data });
          return { message: '<b>Ответ</b>', tokens: 100 };
        },
        studyCopy: async (text) => calls.push({ copy: text }),
        saveData: async (name, text) => { calls.push({ name, text }); return name; },
        open: async (url) => calls.push({ open: url }),
      };
      for (const src of ['app.js', 'practice-quiz.js']) await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      window.portal.platform = 'win32';
      const readFile = openFile({ name: 'Local fixture.pdf', url: 'https://portal.ulsu.ru/pluginfile.php/1/mod_resource/content/1/fixture.pdf' }, 'pdf');
      const loading = document.querySelector('#reader-body .reader-loading[role="status"]');
      const fileLoading = loading?.textContent === 'Loading file…' && !!loading.querySelector('.reader-loading-track');
      rejectFile(new Error('Fixture file failure'));
      await readFile;
      const loaderCleared = !document.querySelector('#reader-body .reader-loading');
      document.querySelector('#reader').close();
      window.portal.platform = 'android';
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
      const entry = dlg.getAnimations().some((animation) => animation.transitionProperty === 'transform');
      await window.settleStudyMotion(dlg);
      if (!dlg.querySelector('button#study-template[aria-haspopup="menu"]')) throw new Error('Task templates must open the themed menu');
      const topic = dlg.querySelector('#study-topic');
      topic.click();
      back();
      const backClosesMenu = dlg.open && !dlg.querySelector(':popover-open');
      topic.click();
      dlg.querySelectorAll('#ctx button')[1].click();
      const picks = dlg.querySelectorAll('input:checked').length;
      const buttons = () => [...dlg.querySelectorAll('button')];
      const extract = buttons().find((button) => button.textContent === 'Extract text');
      extract.click();
      const activity = dlg.querySelector('.study-activity[role="status"]');
      const extracting = activity?.textContent === 'Extracting…' && !activity.hidden && extract.hidden;
      const reading = dlg.querySelector('[data-read=reading]');
      if (!reading || getComputedStyle(reading).animationName !== 'study-scan') throw new Error('Missing active material indicator');
      finishRead();
      await new Promise((resolve) => setTimeout(resolve, 30));
      const activityCleared = activity?.hidden && !extract.hidden;
      const preview = dlg.querySelector('textarea[readonly]').value;
      const withinViewport = dlg.getBoundingClientRect().width <= innerWidth && dlg.scrollWidth <= dlg.clientWidth;
      buttons().find((button) => button.textContent === 'Copy and open ChatGPT').click();
      buttons().find((button) => button.textContent === 'Save .txt').click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      dlg.querySelector('#study-mode').click();
      dlg.querySelectorAll('#ctx button')[1].click();
      const edit = dlg.querySelector('.study-body > label textarea[aria-label]');
      const consent = dlg.querySelector('.giga-panel input');
      const send = buttons().find(b => b.textContent === 'Send to GigaChat');
      if (!send.disabled || edit.readOnly || edit.value.includes('Topic 1.1') || !edit.value.includes('Реальные учебные данные'))
        throw new Error('Unsafe or missing study review');
      consent.click();
      edit.value = 'Edited excerpt';
      edit.dispatchEvent(new Event('input'));
      if (!send.disabled || consent.checked || calls.some(c => c.action)) throw new Error('Review must reset on edit');
      consent.click();
      send.click();
      const working = dlg.querySelector('.giga-panel[data-working]');
      const waiting = dlg.querySelector('.study-wait');
      if (!working || waiting.hidden || getComputedStyle(working, '::before').animationName !== 'study-trace') throw new Error('Missing request animation');
      send.click();
      await new Promise(resolve => setTimeout(resolve, 10));
      const requests = calls.filter(c => c.action === 'study');
      if (!waiting.hidden || working.hasAttribute('data-working') || getComputedStyle(dlg.querySelector('.study-answer')).animationName !== 'answer-land')
        throw new Error('Request animation did not transition to an answer');
      if (requests.length !== 1 || requests[0].data.prompt !== edit.value || !requests[0].data.confirmed ||
          dlg.querySelector('.study-reply').textContent !== '<b>Ответ</b>' || dlg.querySelector('.study-reply b')) throw new Error('Bad study request or reply');
      buttons().find(b => b.textContent === 'Copy answer').click();
      buttons().find(b => b.textContent === 'Save answer .txt').click();
      buttons().find(b => b.textContent === 'GigaChat setup').click();
      if (!document.querySelector('#practice').open) throw new Error('Missing setup shortcut');
      back();
      await new Promise(resolve => setTimeout(resolve, 20));
      if (!dlg.open || edit.value !== 'Edited excerpt') throw new Error('Setup lost draft');
      const chooseTemplate = index => {
        dlg.querySelector('#study-template').click();
        dlg.querySelectorAll('#ctx button')[index].click();
      };
      chooseTemplate(1);
      if (edit.value === 'Edited excerpt') throw new Error('Draft leaked to another task');
      const meter = dlg.querySelector('progress');
      for (const [size, level] of [[21600, 'near'], [24001, 'over']]) {
        edit.value = 'я'.repeat(size);
        edit.dispatchEvent(new Event('input'));
        if (meter.dataset.level !== level || consent.disabled !== (size > 24000)) throw new Error('Bad length warning');
      }
      chooseTemplate(0);
      const material = dlg.querySelector('.study-list input:checked');
      material.click();
      material.click();
      if (edit.value !== 'Edited excerpt' || consent.checked) throw new Error('Draft or consent mismatch');
      edit.value = 'Second excerpt';
      edit.dispatchEvent(new Event('input'));
      consent.click();
      send.click();
      await new Promise(resolve => setTimeout(resolve, 10));
      const saved = [...dlg.querySelectorAll('.study-answer pre')].map(el => el.textContent);
      if (saved.join('|') !== 'Second excerpt|Edited excerpt') throw new Error('Reply history mismatch');
      dlg.querySelector('#study-mode').click();
      dlg.querySelectorAll('#ctx button')[0].click();
      const picksList = dlg.querySelectorAll('.study-list input');
      for (const pick of picksList) if (pick.checked) pick.click();
      picksList[picksList.length - 1].click();
      extract.click();
      await new Promise(resolve => setTimeout(resolve, 20));
      const paste = dlg.querySelector('.study-body > label:not([hidden]) textarea:not([readonly])');
      if (!paste || edit.value) throw new Error('Missing extraction fallback');
      paste.value = 'Пример текста';
      paste.dispatchEvent(new Event('input'));
      if (!edit.value.includes('Пример текста')) throw new Error('Manual fallback lost text');
      const closeEvent = new Promise((resolve) => dlg.addEventListener('close', resolve, { once: true }));
      back();
      const exitDisplay = getComputedStyle(dlg).display;
      const closingAnimations = dlg.getAnimations();
      const exit = exitDisplay === 'flex' && !!dlg.childElementCount && closingAnimations.length > 0;
      await Promise.race([closeEvent, new Promise((resolve) => setTimeout(resolve, 2000))]);
      await window.settleStudyMotion(dlg);
      return { picks, preview, withinViewport, calls, backClosesMenu, fileLoading, loaderCleared, entry, exit,
        extracting, activityCleared, closed: !dlg.open && !dlg.childElementCount,
        open: dlg.open, retained: dlg.childElementCount, dialogs: [...document.querySelectorAll('dialog[open]')].map((el) => el.id),
        restored: document.activeElement === opener, beforeFocus, focused: document.activeElement?.outerHTML.slice(0, 120) };
    };
    const ui = await win.webContents.executeJavaScript('(' + verifyUi.toString() + ')()');
    assert.equal(ui.fileLoading, true);
    assert.equal(ui.loaderCleared, true);
    assert.equal(ui.entry, true);
    assert.equal(ui.exit, true);
    assert.equal(ui.extracting, true);
    assert.equal(ui.activityCleared, true);
    assert.equal(ui.picks, 2);
    assert.equal(ui.backClosesMenu, true);
    assert.match(ui.preview, /Explain the material[\s\S]*<material id="S1">[\s\S]*Реальные учебные данные/);
    assert.match(ui.preview, /<coverage>\s*Topic 1\.1 Notes — Access restricted\s*<\/coverage>/);
    assert.equal(ui.withinViewport, true);
    assert.ok(ui.calls.some((call) => call.copy === ui.preview));
    assert.ok(ui.calls.some(call => call.copy === '<b>Ответ</b>'));
    assert.ok(ui.calls.some(call => call.name === 'GigaChat-1.txt' && call.text === '<b>Ответ</b>'));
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
      await window.settleStudyMotion(dialog);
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
      await window.settleStudyMotion(dialog);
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
    await win.webContents.executeJavaScript(`(async () => {
      document.querySelector('.study-section-action button').click();
      await window.settleStudyMotion(document.querySelector('#study'));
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
    await win.webContents.executeJavaScript(`(async () => {
      const dialog = document.querySelector('#study');
      const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
      dialog.close();
      await closed;
      await window.settleStudyMotion(dialog);
    })()`);
    await debuggerClient.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const reduced = await win.webContents.executeJavaScript(`(async () => {
      document.querySelector('.study-section-action button').click();
      const dialog = document.querySelector('#study');
      const opens = dialog.open && dialog.getAnimations({ subtree: true }).length === 0;
      const row = dialog.querySelector('.study-row');
      row.dataset.read = 'reading';
      if (getComputedStyle(row).animationName !== 'none') throw new Error('Reduced motion must suppress scanning');
      const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
      dialog.close();
      await closed;
      return opens && dialog.getAnimations().length === 0 && !dialog.childElementCount;
    })()`);
    assert.equal(reduced, true, 'reduced motion should open and close without transitions');

    const verifyReader = async () => {
      const dialog = document.querySelector('#reader');
      const body = document.querySelector('#reader-body');
      const item = { name: 'Same title', url: 'https://portal.ulsu.ru/pluginfile.php/fixture/one' };
      const replacement = () => showReader({ ...item, url: item.url + '2' }, document.createTextNode('Current'));
      const data = { type: 'video/mp4', bytes: new Uint8Array(4) };
      let finish, fail;
      portal.file = () => new Promise((resolve, reject) => { finish = resolve; fail = reject; });
      const first = openFile(item, 'video');
      replacement();
      finish(data);
      await first;
      const staleSuccess = body.textContent;
      const second = openFile(item, 'video');
      replacement();
      fail(new Error('Fixture failure'));
      await second;
      const staleFailure = body.textContent;
      portal.openLocal = portal.file;
      const slides = openSlides(item);
      replacement();
      finish();
      await slides;
      const stillOpen = dialog.open;
      portal.get = portal.doc = portal.download = portal.file;
      for (const load of [
        () => openReader(item), () => openFolder(item), () => openDoc('README'), () => openFile(item, 'pdf'),
      ]) {
        const request = load();
        replacement();
        fail(new Error('Fixture failure'));
        await request;
        if (body.textContent !== 'Current') throw new Error('Stale preview error replaced the current reader');
      }
      const modes = [];
      portal.get = (url, mode) => { modes.push(mode); return portal.file(); };
      const grades = openGrades({ course: item.name, url: item.url });
      replacement();
      finish({ data: '<main>Cached</main>', at: 1 });
      await grades;
      if (modes.join() !== 'cache' || body.textContent !== 'Current') throw new Error('Stale grades started a live read');
      const pending = openFile(item, 'video');
      resetReader();
      finish(data);
      await pending;
      if (dialog.open || body.childElementCount) throw new Error('Reset reader retained a stale preview');
      const revoked = [];
      const revoke = URL.revokeObjectURL;
      URL.revokeObjectURL = (url) => { revoked.push(url); revoke(url); };
      portal.file = async () => data;
      await openFile(item, 'video');
      const firstUrl = body.querySelector('video').src;
      replacement();
      const releasedOnSwitch = revoked.length === 1 && revoked[0] === firstUrl;
      await openFile(item, 'video');
      const secondUrl = body.querySelector('video').src;
      const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
      dialog.close();
      await closed;
      await new Promise((resolve) => setTimeout(resolve, 330));
      URL.revokeObjectURL = revoke;
      const releasedOnClose = revoked.length === 2 && revoked[1] === secondUrl && !body.childElementCount
        && !document.querySelector('#reader-open').onclick && !document.querySelector('#reader-title').textContent;
      return { staleSuccess, staleFailure, stillOpen, releasedOnSwitch, releasedOnClose };
    };
    assert.deepEqual(await win.webContents.executeJavaScript('(' + verifyReader.toString() + ')()'), {
      staleSuccess: 'Current', staleFailure: 'Current', stillOpen: true, releasedOnSwitch: true, releasedOnClose: true,
    });

    const verifyExport = async () => {
      const item = { name: 'Lecture (1)', url: 'https://portal.ulsu.ru/mod/page/view.php?id=23' };
      const sources = ['a', 'b', 'a', 'bad', 'c', 'd', 'missing', 'bad', 'e'];
      portal.get = async () => '<main role="main"><p>Body' + sources.map((src, i) =>
        '<img src="/pluginfile.php/mock/' + src + '" alt="alt' + i + '">').join('') + '</p></main>';
      let pending = 0, peak = 0, count = 0;
      portal.file = async (src) => {
        count++;
        peak = Math.max(peak, ++pending);
        await new Promise((resolve) => setTimeout(resolve, src.endsWith('/a') ? 16 : 1));
        pending--;
        if (src.endsWith('/missing')) throw new Error('Fixture missing');
        return { type: src.endsWith('/bad') ? 'text/html' : 'image/png', bytes: new Uint8Array([0]) };
      };
      portal.saveData = portal.savePdf = async (name, text, files = []) => {
        const saved = { name, text, count, peak, files: files.map((f) => f.name) };
        count = peak = 0;
        return saved;
      };
      const saved = [];
      for (const fmt of ['md', 'html', 'pdf', 'txt']) saved.push(await savePage(item, fmt));
      portal.file = async () => { count++; await Promise.resolve(); accountEpoch++; throw new Error('Switched account'); };
      const cancelled = await savePage(item, 'md');
      return { saved, cancelled: !cancelled, count };
    };
    const exported = await win.webContents.executeJavaScript('(' + verifyExport.toString() + ')()');
    const [md, html, pdf, txt] = exported.saved;
    for (const saved of [md, html, pdf]) {
      assert.equal(saved.count, 7);
      assert.equal(saved.peak, 4);
      assert.match(saved.text, /alt3[\s\S]*alt6[\s\S]*alt7/);
      assert.doesNotMatch(saved.text, /pluginfile/);
    }
    assert.deepEqual(md.files, ['1.png', '2.png', '5.png', '6.png', '9.png']);
    assert.match(md.text, /!\[alt0\]\(Lecture%20%281%29_files\/1.png\).*?!\[alt2\]\(Lecture%20%281%29_files\/1.png\)/);
    assert.equal(html.text.match(/data:image\/png;base64,AA==/g)?.length, 6);
    assert.equal(pdf.text, html.text);
    assert.equal(txt.count, 0);
    assert.match(txt.text, /Body/);
    assert.equal(exported.cancelled, true);
    assert.equal(exported.count, 4, 'logout stops queued image downloads');
    console.log('Study Assistant tests passed');
    app.exit(0);
  } catch (e) {
    console.error(e);
    app.exit(1);
  }
});
