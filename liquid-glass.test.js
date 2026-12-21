// Run with npx electron liquid-glass.test.js. Optional screenshots: ULPORTAL_GLASS_SHOTS=<dir>.
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'ulportal-glass-')));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, useContentSize: true, width: 1200, height: 800,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, offscreen: true } });
  const wc = win.webContents;
  const run = script => wc.executeJavaScript(script);
  wc.session.webRequest.onBeforeRequest({ urls: ['https://*/*', 'http://*/*'] }, (_, done) => done({ cancel: true }));
  let prefs = JSON.stringify({ lang: 'ru', 'notice-v1': '1' });
  ipcMain.on('prefs-load', event => { event.returnValue = prefs; });
  ipcMain.on('prefs-save', (_, value) => { prefs = value; });
  ipcMain.handle('get', () => ({ at: Date.now(), data: '<html></html>' }));
  ipcMain.handle('ajax', () => ({ at: Date.now(), data: [] }));
  for (const key of ['theme', 'lang', 'checkUpdate', 'about', 'keep']) ipcMain.handle(key, () => ({}));
  async function shot(name) {
    if (!process.env.ULPORTAL_GLASS_SHOTS) return;
    await wait(550);
    fs.writeFileSync(path.join(process.env.ULPORTAL_GLASS_SHOTS, name + '.png'), (await wc.capturePage()).toPNG());
  }
  nativeTheme.themeSource = 'light';
  await win.loadFile(path.join(__dirname, 'index.html'));
  await wait(300);
  assert.equal(await run('document.documentElement.hasAttribute("data-glass")'), false);
  await run(`
    cache.today = {
      userid: 1, profile: {name: 'Тест Анна'}, unread: 2,
      weeks: {current: {parity: 1, days: [{date: new Date(Date.now() + 86400000), pairs: [
        {time:'09:00 - 10:30', type:'Лекция', subject:'Математика', place:'Ауд. 204', link:'#'},
        {time:'11:00 - 12:30', type:'Практика', subject:'Информатика', place:'Ауд. 302'},
        {time:'21:00 - 23:59', type:'Лекция', subject:'Компьютерная графика', place:'Онлайн', link:'#'}
      ]}]}},
      debts: {academic:'0', finance:'0'},
      events: ['Лабораторная работа', 'Практическое задание'].map(name => ({name, timesort:Date.now()/1000+3600})),
      notes: [{subject:'Добавлены материалы занятия', timecreated:Date.now()/1000}]
    };
    cache.schedule = cache.today.weeks;
    paint('today', true);
    document.querySelector('[popovertarget=settings]').click();
    document.querySelector('[data-style=glass]').click();
  `);
  await wait(400);
  assert.equal(await run('document.documentElement.dataset.glass'), 'clear');
  assert.equal(await run('!!document.querySelector("#lens-settings")'), true);
  await shot('settings');
  await run("$('#refresh').dispatchEvent(new PointerEvent('pointermove', {bubbles:true, pointerType:'mouse'}))");
  assert.ok(await run("$('#refresh').style.getPropertyValue('--shine-x')"));
  wc.debugger.attach('1.3');
  await wc.debugger.sendCommand('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await wait(100);
  assert.equal(await run("$('#refresh').style.getPropertyValue('--shine-x')"), '');
  assert.equal(await run("getComputedStyle($('#nav .ind')).transitionDuration"), '0s');
  wc.debugger.detach();
  for (const mode of ['light', 'dark']) {
    nativeTheme.themeSource = mode;
    const colors = await run(`[...document.querySelectorAll('#accents button')].map(button => {
      button.click();
      return getComputedStyle(document.body).backgroundImage;
    })`);
    assert.equal(new Set(colors).size, 6);
    await run(`document.querySelectorAll('#accents button')[${mode === 'light' ? 2 : 1}].click(); $('#settings').hidePopover()`);
    await shot(mode);
    await run("$('#settings').showPopover()");
  }
  await run("$('#glass-opacity input').click()");
  assert.equal(await run('getComputedStyle($("#settings")).backdropFilter'), 'none');
  await shot('solid');
  await run("$('#glass-opacity input').click(); $('#settings').hidePopover(); $('#palette-btn').click()");
  await shot('search');
  assert.equal(await run("$('#palette').open"), true);
  await run(`
    $('#palette').close();
    void formBox('Заметка', [h('label', {class:'field'}, 'Описание', h('textarea', {placeholder:'Текст'}))], 'Сохранить');
    $('#confirm textarea').focus();
  `);
  assert.equal(await run("document.activeElement.tagName"), 'TEXTAREA');
  await shot('form');
  await run("$('#confirm').close('cancel')");
  await run(`
    cache.today.notes = Array.from({length: 16}, (_,i) => ({subject:'Материал ' + (i+1), timecreated:Date.now()/1000}));
    paint('today', true);
    $('#content').scrollTop = 320;
  `);
  await shot('scroll');
  await run("$('#tools .tool-btn').click()");
  assert.ok(await run("!!$('.editing .tile-size')"));
  await shot('edit');
  await run(`
    $('#tools .btn').click();
    const sampleCourse = { sections: [{id:1, name:'Основы курса', activities:
      ['Введение', 'Практическое занятие'].map((name,i) => ({
        name, type:'page', url:'#', icon:'logo.svg', completion:{done:!i}
      }))}] };
    const cards = views.courses.render({courses: ['Информатика', 'Математика', 'История'].map((fullname,i) => ({
      id:i+1, fullname, coursecategory:'Кафедра', courseimage:'logo.svg', hasprogress:true, progress:70
    }))});
    $('#content').replaceChildren(...cards.filter(Boolean), contentTab(sampleCourse), ...materialsTab(sampleCourse).filter(Boolean));
    $('#content').scrollTop = 0;
  `);
  await shot('courses');
  assert.ok(await run("!!$('.section .act .check.done') && !!$('.mat')"));
  const reflection = await run(`(async () => {
    const [a,b] = document.querySelectorAll('.course');
    const light = el => Number(getComputedStyle(el).getPropertyValue('--light'));
    const move = el => el.dispatchEvent(new PointerEvent('pointermove', {bubbles:true, pointerType:'mouse'}));
    move(a);
    await new Promise(resolve => setTimeout(resolve, 240));
    move(b);
    for (const [el,ms] of [[a,170],[b,80]]) {
      const animation = el.getAnimations().find(x => x.effect.getKeyframes().some(k => '--light' in k));
      animation.pause();
      animation.currentTime = ms;
    }
    const values = [light(a), light(b)];
    for (const el of [a,b]) for (const animation of el.getAnimations()) animation.finish();
    return values;
  })()`);
  assert.ok(reflection.every(value => value > 0 && value < 1));
  await run(`
    $('#content').replaceChildren(h('div', {class:'card chat'},
      h('div', {class:'feed'},
        h('div', {class:'bubble'}, 'Добрый день!'),
        h('div', {class:'bubble mine'}, 'Спасибо за материалы!', h('small', {}, '12:00'))),
      h('div', {class:'composer'}, h('textarea', {rows:1}), h('button', {class:'send'}, icon('send')))));
  `);
  await shot('chat');
  assert.ok(await run("['.bubble.mine','.send'].every(s => getComputedStyle($(s)).backgroundImage.includes('radial-gradient'))"));
  await run("paint('today', true)");
  win.setContentSize(390, 820);
  await wait(350);
  await shot('phone');
  assert.ok(await run(`$('.hero-btn').getBoundingClientRect().top >= $('.hero-when').getBoundingClientRect().bottom`));
  await run("$('#tabbar [data-view=schedule]').click()");
  await wait(450);
  assert.ok(await run(`Math.abs($('#tabbar .ind').getBoundingClientRect().x - $('#tabbar .active').getBoundingClientRect().x) < 1`));
  await shot('schedule');
  await run("$('#more').click()");
  await shot('more');
  await run("pref('lang', 'en')");
  await win.loadFile(path.join(__dirname, 'index.html'));
  await wait(300);
  assert.equal(await run('document.documentElement.dataset.glass'), 'clear');
  assert.equal(await run('$("#styles button").textContent'), 'Classic');
  await run("$('#settings').showPopover()");
  await shot('phone-settings');
  await run("$('#glass-opacity input').click()");
  assert.equal(await run('getComputedStyle($("#tabbar")).backdropFilter'), 'none');
  await run("document.querySelector('[data-style=classic]').click()");
  assert.equal(await run('!!document.querySelector("[data-glass], #lens-settings")'), false);
  assert.equal(await run('pref("accent")'), '#7048e8');
  console.log('Liquid Glass settings, palettes, reload, phone navigation and Classic reset passed');
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
