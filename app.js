const BASE = 'https://portal.ulsu.ru';
const isMobile = portal.platform === 'android' || portal.platform === 'ios';
if (isMobile) document.documentElement.classList.add('mobile');

// ---- language ----
// UI strings are written in Russian and wrapped in T(); English comes from EN in i18n.js.
// Switching language reloads the window, so T() at load time is enough.
const LANG = (() => { try { return localStorage.getItem('lang'); } catch { return null; } })()
  || (navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en');
const LOCALE = LANG === 'en' ? 'en-GB' : 'ru-RU';
document.documentElement.lang = LANG;
function T(key, ...args) {
  const s = (LANG === 'en' && EN[key]) || key;
  return args.length ? s.replace(/\{(\d)\}/g, (_, i) => args[i]) : s;
}

const $ = (s) => document.querySelector(s);
const html = (s) => new DOMParser().parseFromString(s, 'text/html');
const txt = (el, s) => el?.querySelector(s)?.textContent.trim() || '';
const ACCENTS = ['#0d45ca', '#7048e8', '#0c8f7f', '#e8590c', '#d6336c', '#5c677d']; // first = ULSU blue
const rel = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const weekday = (d) => cap(d.toLocaleDateString(LOCALE, { weekday: 'long' }));

// Child lists may nest and hold null/false from conditionals; DOM append would print those as text.
const clean = (list) => list.flat(Infinity).filter((k) => k != null && k !== '' && k !== false);

// Scope cache mode and timestamps to a single load. A disk preview must never
// redirect concurrent live reads or actions into the cache.
let accountEpoch = 0;
let navigation = 0;
function makeReads(disk = false, valid = () => true) {
  const reads = {
    disk, at: null,
    get: (path, onCache) => read((mode) => portal.get(path, mode), onCache),
    ajax: (method, args) => read((mode) => portal.ajax(method, args, mode), null, /_get_/.test(method)),
  };
  async function read(call, onCache, cacheable = true) {
    const epoch = accountEpoch;
    const check = () => { if (!valid() || epoch !== accountEpoch) throw new Error('Superseded read'); };
    check();
    let copy, failure;
    if (disk && !cacheable) throw new Error('NOCACHE');
    if (disk) copy = await call('cache');
    else {
      try {
        const data = await call();
        check();
        return data;
      } catch (e) {
        check();
        if (!cacheable || !isOffline(e)) throw e;
        failure = e;
        copy = await call('cache').catch(() => { throw e; });
      }
    }
    check();
    onCache?.();
    const at = reads === liveReads ? copy.at : Math.min(reads.at ?? Infinity, copy.at);
    if (reads !== liveReads) reads.at = at;
    if (failure) offline(at, failure);
    return copy.data;
  }
  return reads;
}
const liveReads = makeReads();
const { get: pget, ajax: pajax } = liveReads;

async function fromDisk(load, valid) {
  const reads = makeReads(true, valid);
  try {
    const data = await load(reads);
    return { data, at: reads.at ?? Infinity };
  } catch {
    return null; // nothing saved yet for some part of this view
  }
}

// Builds DOM safely: strings become text nodes, never HTML.
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v != null && v !== false) el.setAttribute(k, v);
  }
  el.append(...clean(kids));
  return el;
}

function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const use = document.createElementNS(NS, 'use');
  svg.setAttribute('class', 'i');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

// Per-viewer UI prefs only; storage may be unavailable.
// Desktop also mirrors them to a file at once (portal.savePrefs): Chromium writes localStorage to disk
// later, so a forced quit (the update installer, a task kill) lost recent changes, e.g. the Сегодня layout.
function pref(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
    portal.savePrefs?.(JSON.stringify({ ...localStorage }));
  } catch {}
}

// Recent errors in this window, for bug reports and, when switched on, automatic error reports
// (autoReport, below). Paths are cut to the file name: a full path holds the Windows/macOS user name.
const appErrors = [];
const noPaths = (s) => String(s || '').replace(/(?:file:\/\/\/?|\b[A-Za-z]:[\\/]|\/(?:Users|home)\/)[^\s)'"]*[\\/]([^\\/\s)'"]+)/g, '$1');
function noteError(e) {
  const message = noPaths(e?.message || e).slice(0, 300);
  if (!message || /OFFLINE|MAINTENANCE/.test(message)) return; // expected states, already shown to the user
  if (appErrors.some((x) => x.message === message)) return;
  const stack = noPaths(e?.stack).slice(0, 1500);
  appErrors.push({ message, stack, at: new Date().toISOString() });
  if (appErrors.length > 20) appErrors.shift();
  autoReport(message, stack);
}
window.addEventListener('error', (e) => noteError(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => noteError(e.reason));

// Children of el animate in one after another (see .stagger in app.css).
function stagger(el) {
  [...el.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 14)));
  el.classList.add('stagger');
  return el;
}

// Moves the .ind pill of a nav/segmented control under its .active child.
function slide(box) {
  const a = box?.querySelector('.active');
  const ind = box?.querySelector('.ind');
  if (!a || !ind) return;
  const first = !ind.style.transform; // a freshly built control: place the pill without growing it from zero
  if (first) ind.style.transition = 'none';
  Object.assign(ind.style, {
    width: `${a.offsetWidth}px`, height: `${a.offsetHeight}px`,
    transform: `translate(${a.offsetLeft}px, ${a.offsetTop}px)`,
  });
  if (first) { ind.getBoundingClientRect(); ind.style.transition = ''; } // apply, then re-enable sliding
}

function seg(items, active, onpick) {
  const box = h('div', { class: 'seg' }, h('span', { class: 'ind' }), items.map(([key, label]) =>
    h('button', { class: key === active ? 'active' : null, 'data-key': key, onclick: () => {
      box.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.key === key));
      slide(box);
      onpick(key);
    } }, label)));
  return box;
}

// ---- parsers (take a Document from the portal) ----

function parseSchedule(doc) {
  const n = Number(txt(doc, '.card__heading-second-note--week').match(/(\d)-я/)?.[1]);
  const weeks = {};
  for (const panel of doc.querySelectorAll('[data-schedule-week-panel]')) {
    const key = panel.dataset.scheduleWeekPanel;
    const days = [...panel.querySelectorAll('a.schedule__item')].map((a) => {
      const id = a.getAttribute('href').slice(1); // dayYYYYMMDD
      const [, y, m, d] = id.match(/(\d{4})(\d\d)(\d\d)/);
      const date = new Date(y, m - 1, d);
      const pairs = [...(doc.getElementById(id)?.querySelectorAll('tbody tr') || [])].map((tr) => ({
        time: txt(tr, '.schedule-table_time'),
        place: txt(tr, '.schedule-table_adress'),
        type: txt(tr, '.schedule-table_type'),
        subject: txt(tr, '.schedule-table_exam'),
        teacher: txt(tr, '.schedule-table_category'),
        link: tr.querySelector('.schedule-table_vcs-button-column a')?.href,
      })).filter((p) => p.time);
      return { date, pairs };
    });
    const range = txt(doc, `[data-schedule-week="${key}"] .schedule-week-switch__range`);
    weeks[key] = { range, days };
  }
  // Portal shows parity of the current week only; next week flips it.
  if (n) {
    if (weeks.current) weeks.current.parity = n;
    if (weeks.next) weeks.next.parity = n === 1 ? 2 : 1;
  }
  return weeks;
}

function parseGrades(doc) {
  return [...doc.querySelectorAll('#overview-grade tbody tr:not(.emptyrow)')].map((tr) => ({
    course: txt(tr, '.c0'),
    url: tr.querySelector('.c0 a')?.href,
    grade: txt(tr, '.c1'),
  })).filter((g) => g.course);
}

// /my/ block "proffesional_info": table#table_info rows of label | value.
function parseProfile(doc) {
  const fields = [...doc.querySelectorAll('#table_info tr')]
    .filter((tr) => tr.cells.length >= 2)
    .map((tr) => [tr.cells[0].textContent.trim(), tr.cells[tr.cells.length - 1].textContent.trim()])
    .filter(([, v]) => v);
  const get = (re) => fields.find(([k]) => re.test(k))?.[1] || '';
  return { name: get(/ФИО/), group: get(/Группа/), year: get(/^Курс/), fields: fields.filter(([k]) => !/ФИО/.test(k)) };
}

function parseDebts(doc) {
  return { academic: txt(doc, '.academy-counter'), finance: txt(doc, '.finance-counter') };
}

// Links in a parsed page resolve against the renderer's file:// URL, so rebuild them on the portal.
const abs = (a) => a && new URL(a.getAttribute('href'), BASE).href;
const links = (cell) => [...cell?.querySelectorAll('a') || []].map((a) => ({ title: a.textContent.trim(), url: abs(a) }));

// Both CDO pages are Bootstrap tabs "N семестр" -> pane with one table.
function semesterTabs(doc) {
  return [...doc.querySelectorAll('a[data-toggle][href^="#"]')].filter((a) => /семестр/.test(a.textContent))
    .map((a) => ({ name: a.textContent.trim(), pane: doc.getElementById(a.getAttribute('href').slice(1)) }));
}

// /blocks/buttons/academic_progress.php: Оценка качества | Дисциплина | Дата | Вид контроля | Отметка | Пересдача | Преподаватель
function parseProgress(doc) {
  return semesterTabs(doc).map(({ name, pane }) => ({
    name,
    rows: [...pane?.querySelectorAll('tbody tr') || []].filter((tr) => tr.cells.length >= 7).map((tr) => {
      const c = (i) => tr.cells[i].textContent.trim();
      return {
        survey: abs(tr.cells[0].querySelector('a')), subject: c(1), date: c(2).replace(/г\.?$/, ''),
        control: c(3), mark: c(4), retake: c(5),
        teachers: [...tr.cells[6].childNodes].map((n) => n.textContent.trim()).filter(Boolean),
      };
    }),
  }));
}

// /CDO/eduplan.php: № | Код | Дисциплина (syllabus link) | Форма контроля | Всего | Лек | Пр | Лаб | СРС | Методические материалы | Файлы
function parsePlan(doc) {
  return semesterTabs(doc).map(({ name, pane }) => ({
    name,
    rows: [...pane?.querySelectorAll('tbody tr') || []].filter((tr) => tr.cells.length >= 11).map((tr) => {
      const c = (i) => tr.cells[i].textContent.trim();
      const n = (i) => Number(c(i)) || 0;
      return {
        code: c(1), name: c(2), syllabus: abs(tr.cells[2].querySelector('a')), control: c(3).replace(/\s+/g, ' '),
        total: n(4), lect: n(5), pract: n(6), lab: n(7), self: n(8),
        materials: links(tr.cells[9]), files: links(tr.cells[10]),
      };
    }),
  }));
}

// ---- views: load() fetches, tools()/render() build DOM from the cached result ----

// /my/ holds week parity and profile; the timetable itself is loaded by the schedule block via AJAX.
async function loadMy(reads = liveReads) {
  const epoch = accountEpoch;
  const updateWidget = !reads.disk && portal.scheduleWidgetWriter ? await portal.scheduleWidgetWriter().catch(() => null) : null;
  if (epoch !== accountEpoch) throw new Error('Account changed');
  let usedCache = false;
  const markCached = () => { usedCache = true; };
  const [my, sched] = await Promise.all([reads.get('/my/', markCached), reads.get('/blocks/schedule/ajax_schedule.php', markCached)]);
  if (epoch !== accountEpoch) throw new Error('Account changed');
  const doc = html(my + JSON.parse(sched).html);
  const data = { weeks: parseSchedule(doc), profile: parseProfile(doc), userid: Number(doc.querySelector('[data-userid]')?.dataset.userid) };
  renderProfile(data.profile);
  const displayed = profileData;
  // Own picture from the database, as in chats: the portal's page header shows the picture this session
  // started with, so a change made on another device didn't appear until signing in again.
  if (data.userid) {
    reads.ajax('core_message_get_member_info', { referenceuserid: data.userid, userids: [data.userid] }).then(([m]) => {
      if (epoch !== accountEpoch || profileData !== displayed) return;
      const url = m?.profileimageurl;
      renderProfile({ ...data.profile, picture: url && !url.includes('/theme/image.php') ? url : null });
    }).catch(() => {});
  }
  mySesskey = my.match(/"sesskey":"(\w+)"/)?.[1] || mySesskey;
  myContext = my.match(/"contextid":(\d+)/)?.[1] || myContext; // /my/ is in the user's own context
  myUserid = data.userid || myUserid;
  if (updateWidget && data.userid && !usedCache) updateWidget(Parse.widgetSchedule(data.weeks)).catch(() => {});
  return data;
}

// Absolute start/end for every pair in the loaded weeks, in time order.
function allPairs(weeks) {
  const at = (date, hhmm) => { const d = new Date(date); d.setHours(...hhmm.split(':').map(Number), 0, 0); return d; };
  return Object.values(weeks).flatMap((w) => w.days.flatMap((d) => d.pairs.map((p) => {
    const [from, to] = p.time.split(/\s*-\s*/);
    return { ...p, day: d, start: at(d.date, from), end: at(d.date, to) };
  }))).sort((a, b) => a.start - b.start);
}

function pairRow(p, isToday, nowMin) {
  const [from, to] = p.time.split(/\s*-\s*/);
  const state = !isToday ? '' : nowMin >= minutes(to) ? ' past' : nowMin >= minutes(from) ? ' now' : '';
  return h('div', { class: 'pair' + state },
    h('div', { class: 'time' }, `${from}–${to}`),
    h('div', { class: 'subj' }, h('span', { class: 'badge ' + typeClass(p.type) }, T(p.type)), p.subject),
    h('div', { class: 'meta' }, [p.place, p.teacher].filter(Boolean).join(' · '),
      p.link ? h('div', {}, h('a', { href: '#', class: 'online', onclick: (e) => { e.preventDefault(); portal.open(p.link); } },
        icon('video'), T('Подключиться онлайн'))) : null));
}

function dayCard(d, now = new Date()) {
  const isToday = d.date.toDateString() === now.toDateString();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return h('div', { class: 'card day' + (isToday ? ' today' : '') },
    h('h3', {}, weekday(d.date), h('small', {}, d.date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' })),
      isToday ? h('span', { class: 'chip' }, T('Сегодня')) : null),
    d.pairs.map((p) => pairRow(p, isToday, nowMin)));
}

let week = new Date().getDay() === 0 ? 'next' : 'current'; // Sunday: show upcoming week, like the portal
const roman = (n) => (n === 1 ? 'I' : 'II');
const minutes = (hhmm) => { const [hh, mm] = hhmm.split(':').map(Number); return hh * 60 + mm; };

function typeClass(t) {
  if (/лекц/i.test(t)) return 'lecture';
  if (/практ|семин/i.test(t)) return 'practice';
  if (/лаб/i.test(t)) return 'lab';
  return '';
}

// Toolbar state for the list views; sort/filter choices are remembered.
const ui = {
  courses: { q: '', grouping: null, sort: null }, // null until loaded: the portal's saved choice
  course: { id: null, info: null, closed: new Set(), tab: 'content', q: '', todo: false }, // course opened inside the app; closed = collapsed section ids; todo = Материалы shows only what isn't viewed
  grades: { q: '', sort: pref('sort-grades') || 'name', only: pref('only-graded') || 'all' },
  progress: { sem: 'all', tab: 'marks' },
  plan: { q: '', sem: null }, // null = pick the current semester from the profile
  notes: { filter: 'all', open: null },
  cal: { y: new Date().getFullYear(), m: new Date().getMonth(), sel: new Date().toDateString(), show: 'all' },
  chat: { q: '', open: null, draft: null, box: 'inbox' }, // draft = person to write to with no conversation yet; box = inbox | archive
  svc: { tab: 'orders', path: '/', fs: null, flash: null }, // Сервисы: sub-tab, files folder, files draft area
};
const byName = (a = '', b = '') => a.localeCompare(b, 'ru');
// start of today (not "now") so the request, and its disk-cache key, is the same all day
const deadlineArgs = () => ({ timesortfrom: Math.floor(new Date().setHours(0, 0, 0, 0) / 1000) - 14 * 86400, limitnum: 50 });

// The portal's course overview: groupings and sorts exactly as on /my/ (key, label, API sort).
const COURSE_GROUPINGS = [['all', T('Все')], ['inprogress', T('Текущие')], ['future', T('Предстоящие')], ['past', T('Прошедшие')],
  ['favourites', T('Помеченные')], ['hidden', T('Скрытые')]];
const COURSE_SORTS = [['title', T('Название курса'), 'fullname'], ['lastaccessed', T('Последнее посещение'), 'ul.timeaccess desc']];
// Saved in the portal's own preferences (the website reads the same ones), then the list reloads.
function setCourseView(what, value) {
  ui.courses[what] = value;
  pajax('core_user_update_user_preferences', { userid: myUserid, preferences: [{ type: `block_myoverview_user_${what}_preference`, value }] }).catch(() => {});
  show('courses', true);
}
const matches = (text, q) => text.toLowerCase().includes(q.toLowerCase());

// Search hides cards in place (no re-render, so no replayed animation per keystroke).
function search(placeholder, state) {
  return h('input', { type: 'search', placeholder, value: state.q, oninput: (e) => {
    state.q = e.target.value;
    if (state === ui.course && state.q) {
      for (const section of document.querySelectorAll('#content details.section:not([open])')) {
        section.dispatchEvent(new Event('materialize'));
      }
    }
    for (const el of document.querySelectorAll('#content [data-name]')) el.hidden = !matches(el.dataset.name, state.q);
  } });
}

// Dropdown in the app's look: a button showing the value, its options in the ctxMenu popover.
// Forms read the choice from the button's .value, as from a <select>.
function select(options, value, onchange) {
  const [first, name] = options.find(([v]) => v === value) || options[0] || ['', ''];
  const btn = h('button', { type: 'button', class: 'select', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (event) => {
    // The target tells light dismissal that this button belongs to the open popover.
    event.preventDefault();
    const menu = btn.popoverTargetElement;
    if (menu?.matches(':popover-open')) return menu.hidePopover();
    ctxMenu({ anchor: btn }, options.map(([v, label]) => [label, v === btn.value ? 'check' : null, () => {
      if (v === btn.value) return;
      btn.value = v;
      btn.textContent = label;
      onchange(v);
    }]));
  } }, name);
  btn.value = first;
  return btn;
}

// Changes an element's content, then eases its height to the new size instead of jumping.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function morph(el, change) {
  const from = el.offsetHeight;
  el.morphing?.cancel();
  change();
  const to = el.offsetHeight;
  if (from && from !== to && !calm.matches) {
    el.morphing = el.animate({ height: [`${from}px`, `${to}px`] }, { duration: 280, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }
}
const fillReader = (...nodes) => morph($('#reader'), () => $('#reader-body').replaceChildren(...nodes));

const hhmm = (d) => d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
const relTime = (sec) => {
  const left = sec - Date.now() / 1000;
  return Math.abs(left) < 86400 ? rel.format(Math.round(left / 3600), 'hour') : rel.format(Math.round(left / 86400), 'day');
};
function duration(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  if (m < 60) return T('{0} мин', m);
  const hrs = Math.floor(m / 60);
  if (hrs < 24) return m % 60 ? T('{0} ч {1} мин', hrs, m % 60) : T('{0} ч', hrs);
  return T('{0} дн.', Math.round(hrs / 24));
}

// "Now / next pair" banner on the Today screen; rebuilt every 30 s by the ticker below.
function hero(pairs) {
  const now = new Date();
  const cur = pairs.find((p) => p.start <= now && now < p.end);
  const p = cur || pairs.find((x) => x.start > now);
  if (!p) return h('div', { class: 'hero' }, h('div', { class: 'hero-label' }, T('Занятий не запланировано')), h('div', { class: 'hero-title' }, T('Можно отдохнуть')));
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  const dayWord = p.start.toDateString() === now.toDateString() ? T('сегодня')
    : p.start.toDateString() === tomorrow.toDateString() ? T('завтра')
    : p.start.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
  return h('div', { class: 'hero' + (cur ? ' live' : '') },
    h('div', { class: 'hero-label' }, cur ? h('span', { class: 'live-dot' }) : null, cur ? T('Идёт сейчас') : T('Следующая пара')),
    h('div', { class: 'hero-title' }, p.subject),
    h('div', { class: 'hero-meta' }, [p.type, p.place, p.teacher].filter(Boolean).join(' · ')),
    h('div', { class: 'hero-when' }, cur
      ? T('до {0} · осталось {1}', hhmm(p.end), duration(p.end - now))
      : T('{0} в {1} · через {2}', dayWord, hhmm(p.start), duration(p.start - now))),
    cur ? h('div', { class: 'hero-bar' }, h('i', { style: `width:${((now - p.start) / (p.end - p.start)) * 100}%` })) : null,
    p.link ? h('button', { class: 'hero-btn', onclick: () => portal.open(p.link) }, icon('video'), T('Подключиться')) : null);
}

function paneHead(iconName, title, extra, onMore) {
  return h('div', { class: 'pane-head' }, icon(iconName), h('h3', {}, title), extra,
    onMore ? h('button', { class: 'more', onclick: onMore }, T('Все →')) : null);
}

const gradeNum = (g) => parseFloat(g.grade.replace(',', '.')); // "12,50" -> 12.5, "-" -> NaN
function gradeList(grades) {
  const ungraded = (a, b) => isNaN(gradeNum(a)) - isNaN(gradeNum(b)); // ungraded always last
  return grades.filter((g) => ui.grades.only === 'all' || !isNaN(gradeNum(g))).sort({
    name: (a, b) => byName(a.course, b.course),
    'grade-desc': (a, b) => ungraded(a, b) || gradeNum(b) - gradeNum(a),
    'grade-asc': (a, b) => ungraded(a, b) || gradeNum(a) - gradeNum(b),
  }[ui.grades.sort]);
}

const views = {
  today: {
    title: T('Сегодня'),
    sk: 'grid',
    tools: (d) => dashTools(d.userid),
    async load(reads = liveReads) {
      const [my, deadlines, debts] = await Promise.all([loadMy(reads), views.deadlines.load(reads), reads.get('/blocks/buttons/debts.php')]);
      warmView('schedule', my.weeks, reads);
      warmView('deadlines', deadlines, reads);
      const [unread, notes] = my.userid ? await Promise.all([
        reads.ajax('message_popup_get_unread_popup_notification_count', { useridto: my.userid }),
        reads.ajax('message_popup_get_popup_notifications', { useridto: my.userid, newestfirst: true, limit: 5, offset: 0 }),
      ]) : [0, { notifications: [] }];
      return { ...my, events: deadlines.events, debts: parseDebts(html(debts)), unread, notes: notes.notifications };
    },
    render(d) {
      const now = new Date();
      const hr = now.getHours();
      const hello = hr < 5 ? T('Доброй ночи') : hr < 12 ? T('Доброе утро') : hr < 18 ? T('Добрый день') : T('Добрый вечер');
      const first = d.profile.name.split(/\s+/)[1];
      const parity = d.weeks.current?.parity;
      const pairs = allPairs(d.weeks);
      const todayDay = Object.values(d.weeks).flatMap((w) => w.days).find((x) => x.date.toDateString() === now.toDateString());
      const nextDay = pairs.find((p) => p.start > now && p.day !== todayDay)?.day;
      const upcoming = d.events.filter((e) => e.timesort * 1000 > now).slice(0, 4);
      const overdue = d.events.length - d.events.filter((e) => e.timesort * 1000 > now).length;
      const debtsOk = /^0\D*$/.test(d.debts.academic) && /^0([,.]0+)?\D*$/.test(d.debts.finance);
      const debtsPage = () => portal.open(`${BASE}/blocks/buttons/debts.php`);

      const tiles = {
        hero: () => hero(pairs),

        pairs: () => h('div', { class: 'card pane' },
          paneHead('schedule', todayDay ? T('Пары сегодня') : T('Ближайшие занятия'),
            !todayDay && nextDay ? h('span', { class: 'pill' }, nextDay.date.toLocaleDateString(LOCALE,
              { weekday: 'short', day: 'numeric', month: phoneMq.matches ? 'numeric' : 'short' })) : null, // "ср, 18.11": fits beside the title on a phone
            () => show('schedule')),
          (todayDay || nextDay)
            ? (todayDay || nextDay).pairs.map((p) => pairRow(p, !!todayDay, now.getHours() * 60 + now.getMinutes()))
            : h('div', { class: 'empty' }, d.weeks.next && !d.weeks.next.days.length
              ? T('На портале пока нет расписания на следующую неделю') : T('Пар на ближайшие дни нет'))),

        deadlines: () => h('div', { class: 'card pane' },
          paneHead('deadlines', T('Дедлайны'), overdue ? h('span', { class: 'pill danger' }, T('{0} просрочено', overdue)) : null, () => show('deadlines')),
          upcoming.length ? upcoming.map((e) => h('button', { class: 'mini', onclick: () => portal.open(e.url) },
            h('span', { class: 'dot' }),
            h('div', { class: 'main' }, h('div', { class: 't' }, e.name), h('div', { class: 'sub' }, [e.course?.fullname, relTime(e.timesort)].filter(Boolean).join(' · ')))))
            : h('div', { class: 'empty' }, T('Нет предстоящих дедлайнов'))),

        notes: () => h('div', { class: 'card pane' },
          paneHead('bell', T('Уведомления'), d.unread ? h('span', { class: 'pill' }, T('{0} новых', d.unread)) : null,
            () => show('notifications')),
          d.notes.length ? d.notes.map((n) => h('button', { class: 'mini' + (n.read ? ' read' : ''), onclick: () => portal.open(n.contexturl || `${BASE}/message/output/popup/notifications.php?notificationid=${n.id}`) },
            h('span', { class: 'dot' }),
            h('div', { class: 'main' }, h('div', { class: 't' }, n.shortenedsubject || n.subject), h('div', { class: 'sub' }, relTime(n.timecreated)))))
            : h('div', { class: 'empty' }, T('Уведомлений нет'))),

        debts: () => h('div', { class: 'card pane' },
          paneHead('wallet', T('Задолженности'), h('span', { class: 'pill ' + (debtsOk ? 'ok' : 'danger') }, debtsOk ? T('Всё чисто') : T('Есть долги')), debtsPage),
          h('div', { class: 'stats' },
            h('button', { class: 'stat' + (/^0\D*$/.test(d.debts.academic) ? '' : ' bad'), onclick: debtsPage },
              h('b', {}, d.debts.academic || '—'), h('span', {}, T('академических долгов'))),
            h('button', { class: 'stat' + (/^0([,.]0+)?\D*$/.test(d.debts.finance) ? '' : ' bad'), onclick: debtsPage },
              h('b', {}, d.debts.finance || '—'), h('span', {}, T('финансовая задолженность'))))),
      };

      return [
        h('p', { class: 'greet' }, h('b', {}, first ? `${hello}, ${first}` : hello),
          ` · ${now.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })}`,
          parity ? h('span', { class: 'week-num' }, T('{0} неделя', roman(parity))) : null),
        dashGrid(d.userid, tiles),
      ];
    },
  },

  schedule: {
    title: T('Расписание'),
    sk: 'grid',
    load: async (reads = liveReads) => (await loadMy(reads)).weeks,
    tools(weeks) {
      if (!weeks[week]) week = Object.keys(weeks)[0];
      return [seg(Object.entries(weeks).map(([k, v]) =>
        [k, (k === 'current' ? T('Текущая') : T('Следующая')) + (v.parity ? ` · ${roman(v.parity)}` : '')]), week,
      (k) => { week = k; swap(views.schedule.render(weeks), true); }),
      exportBtn(() => {
        const w = weeks[week];
        return [`${T('Расписание')} ${w?.range || ''}`.trim(), [T('Дата'), T('Время'), T('Занятие'), T('Вид'), T('Аудитория'), T('Преподаватель')],
          (w?.days || []).flatMap((d) => d.pairs.map((p) => [d.date.toLocaleDateString(LOCALE), p.time, p.subject, T(p.type), p.place, p.teacher]))];
      })];
    },
    render(weeks) {
      const w = weeks[week];
      if (!w) return msg(T('Расписание не найдено на портале'));
      return [
        h('div', { class: 'week-line' }, w.parity ? h('span', { class: 'week-num' }, T('{0} неделя', roman(w.parity))) : null, w.range),
        w.days.length ? stagger(h('div', { class: 'days' }, w.days.map((d) => dayCard(d))))
          : msg(week === 'next' ? T('На портале пока нет расписания на следующую неделю') : T('Занятий нет')),
      ];
    },
  },

  courses: {
    title: T('Курсы'),
    sk: 'grid',
    // Same filter and sort as the portal's "Обзор курсов" (block_myoverview), kept in the same Moodle
    // preferences, so the choice is shared with the website and every device.
    async load(reads = liveReads) {
      const uid = await myId(reads);
      const prefs = await reads.ajax('core_user_get_user_preferences', { userid: uid }).then((r) => r.preferences, () => []);
      const saved = (name) => prefs.find((p) => p.name === `block_myoverview_user_${name}_preference`)?.value;
      const grouping = ui.courses.grouping || (COURSE_GROUPINGS.some(([k]) => k === saved('grouping')) ? saved('grouping') : 'all');
      const sort = ui.courses.sort || (COURSE_SORTS.some(([k]) => k === saved('sort')) ? saved('sort') : 'title');
      const [{ courses }, recent] = await Promise.all([
        reads.ajax('core_course_get_enrolled_courses_by_timeline_classification',
          { classification: grouping, limit: 0, offset: 0, sort: COURSE_SORTS.find(([k]) => k === sort)[2] }),
        reads.ajax('core_course_get_recent_courses', { userid: uid, limit: RECENT_MAX }).catch(() => []),
      ]);
      return { courses, recent, grouping, sort };
    },
    tools: (d) => [
      search(T('Поиск курса'), ui.courses),
      select(COURSE_GROUPINGS, d.grouping, (v) => setCourseView('grouping', v)),
      select(COURSE_SORTS.map(([k, label]) => [k, label]), d.sort, (v) => setCourseView('sort', v)),
    ],
    render({ courses, recent, grouping }) {
      const byId = Object.fromEntries(courses.map((c) => [c.id, c]));
      const recentRow = recent?.length ? h('div', { class: 'recent' },
        h('span', { class: 'tool-label' }, T('Недавние')),
        recent.slice(0, RECENT_MAX).map((r) => h('button', { class: 'chip-btn', title: r.fullname, onclick: () => openCourse(byId[r.id] || r) }, r.fullname))) : null;
      if (!courses.length) return [recentRow, msg(grouping === 'favourites' ? T('Нет помеченных курсов: отметьте звёздочкой') : T('Нет курсов'))];
      return [recentRow, stagger(h('div', { class: 'courses' }, courses.map((c) =>
        h('div', { class: 'card course lift', role: 'button', tabindex: 0, 'data-name': c.fullname.toLowerCase(), hidden: !matches(c.fullname, ui.courses.q),
          onclick: () => openCourse(c), onkeydown: (e) => { if (e.key === 'Enter') openCourse(c); } },
          h('div', { class: 'img', style: `background-image:url("${c.courseimage}")` },
            favButton(c)),
          h('div', { class: 'body' },
            h('div', { class: 'cat' }, c.coursecategory),
            h('div', { class: 'name' }, c.fullname),
            c.hasprogress ? [
              h('div', { class: 'bar' }, h('i', { style: `width:${c.progress}%` })),
              h('div', { class: 'pct' }, T('{0}% пройдено', Math.round(c.progress))),
            ] : null)))))];
    },
  },

  deadlines: {
    title: T('Дедлайны'),
    sk: 'rows',
    load: (reads = liveReads) => reads.ajax('core_calendar_get_action_events_by_timesort', deadlineArgs()),
    render({ events }) {
      if (!events.length) return msg(T('Нет предстоящих дедлайнов'));
      const now = Date.now() / 1000;
      const out = h('div', { class: 'list' });
      let last;
      for (const e of events) {
        const d = new Date(e.timesort * 1000);
        const day = d.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
        if (day !== last) out.append(h('h4', {}, (last = day)));
        const left = e.timesort - now;
        const when = relTime(e.timesort);
        out.append(h('button', { class: 'card row lift' + (left < 0 ? ' overdue' : ''), onclick: () => portal.open(e.url) },
          h('span', { class: 'dot' }),
          h('div', { class: 'main' }, h('div', {}, e.name), h('div', { class: 'sub' }, [e.course?.fullname, when].filter(Boolean).join(' · '))),
          h('div', { class: 'right' }, left < 0 ? T('просрочено') : d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }))));
      }
      return stagger(out);
    },
  },

  grades: {
    title: T('Оценки'),
    sk: 'rows',
    load: async (reads = liveReads) => parseGrades(html(await reads.get('/grade/report/overview/index.php'))),
    tools: () => [
      exportBtn(() => [T('Оценки'), [T('Предмет'), T('Оценка')], gradeList(cache.grades).map((g) => [g.course, g.grade])]),
      search(T('Поиск предмета'), ui.grades),
      select([['all', T('Все предметы')], ['graded', T('Только с оценкой')]],
        ui.grades.only, (v) => { ui.grades.only = v; pref('only-graded', v); swap(views.grades.render(cache.grades), true); }),
      select([['name', T('По названию')], ['grade-desc', T('Сначала высокие')], ['grade-asc', T('Сначала низкие')]],
        ui.grades.sort, (v) => { ui.grades.sort = v; pref('sort-grades', v); swap(views.grades.render(cache.grades), true); }),
    ],
    render(grades) {
      const list = gradeList(grades);
      if (!list.length) return msg(T('Оценок нет'));
      return stagger(h('div', { class: 'list' }, list.map((g) => {
        const none = isNaN(gradeNum(g));
        return h('button', { class: 'card row lift', 'data-name': g.course.toLowerCase(), hidden: !matches(g.course, ui.grades.q), onclick: () => g.url && openGrades(g) },
          h('div', { class: 'main' }, g.course),
          h('div', { class: 'right grade' + (none ? ' none' : '') }, none ? '—' : g.grade));
      })));
    },
  },

  progress: {
    title: T('Успеваемость'),
    sk: 'rows',
    load: async (reads = liveReads) => {
      const [sems, now] = await Promise.all([reads.get('/blocks/buttons/academic_progress.php'), reads.get('/CDO/academic_progress_inside.php').catch(() => null)]);
      return { sems: parseProgress(html(sems)), now: now && Parse.currentProgress(html(now)) };
    },
    tools: (d) => [
      seg([['marks', T('Экзамены и зачёты')], ['now', T('Текущая')]], ui.progress.tab, (k) => {
        ui.progress.tab = k;
        tools(views.progress.tools(d));
        swap(views.progress.render(d), true);
      }),
      ui.progress.tab === 'marks' ? seg([['all', T('Все')], ...d.sems.map((s, i) => [String(i), s.name])], ui.progress.sem,
        (k) => { ui.progress.sem = k; swap(views.progress.render(d), true); }) : null,
      ui.progress.tab === 'marks' && d.sems.length ? exportBtn(() => {
        const pick = ui.progress.sem === 'all' ? d.sems : [d.sems[ui.progress.sem]].filter(Boolean);
        return [[T('Успеваемость'), pick.length === 1 ? pick[0].name : ''].filter(Boolean).join(' – '),
          [T('Семестр'), T('Дисциплина'), T('Форма контроля'), T('Дата'), T('Оценка'), T('Пересдача'), T('Преподаватели')],
          pick.flatMap((s) => s.rows.map((r) => [s.name, r.subject, T(r.control), r.date, T(r.mark), r.retake, r.teachers.join(', ')]))];
      }) : null,
    ],
    render({ sems, now }) {
      if (ui.progress.tab === 'now') return currentTab(now);
      if (!sems.length) return msg(T('Нет данных об успеваемости'));
      const pick = ui.progress.sem === 'all' ? sems : [sems[ui.progress.sem]].filter(Boolean);
      const rows = pick.flatMap((s) => s.rows);
      const exams = rows.filter((r) => markScore(r.mark));
      const credits = rows.filter((r) => !markScore(r.mark));
      const gpa = exams.length ? exams.reduce((a, r) => a + markScore(r.mark), 0) / exams.length : null;
      const top = exams.filter((r) => markScore(r.mark) === 5).length;
      return [
        h('div', { class: 'kpis' },
          kpi(gpa ? gpa.toFixed(2).replace('.', ',') : '—', T('средний балл'), T('по экзаменам')),
          kpi(String(exams.length), T('экзаменов'), top ? T('{0} на «отлично»', top) : ''),
          kpi(`${credits.filter((r) => /^зачтено$/i.test(r.mark)).length}/${credits.length}`, T('зачётов сдано')),
          kpi(String(rows.filter((r) => r.retake).length), T('пересдач'))),
        stagger(h('div', { class: 'list' }, pick.map((s) => [
          pick.length > 1 ? h('h4', {}, s.name) : null,
          s.rows.map((r) => h('div', { class: 'card row' },
            h('div', { class: 'main' },
              h('div', {}, r.subject),
              h('div', { class: 'sub' }, [T(r.control), r.date, r.teachers.join(', ')].filter(Boolean).join(' · ')),
              r.retake ? h('div', { class: 'sub warn' }, T('Пересдача: {0}', r.retake)) : null),
            r.survey ? h('button', { class: 'more', title: T('Оценить качество преподавания'), onclick: () => portal.open(r.survey) }, T('Оценить')) : null,
            h('div', { class: 'mark ' + markClass(r.mark) }, T(r.mark) || '—'))),
        ]))),
      ];
    },
  },

  plan: {
    title: T('Учебный план'),
    sk: 'rows',
    load: async (reads = liveReads) => parsePlan(html(await reads.get('/CDO/eduplan.php'))),
    tools: (sems) => [
      search(T('Поиск дисциплины'), ui.plan),
      h('span', { class: 'tool-label' }, T('Семестр')),
      seg(sems.map((s, i) => [String(i), s.name.replace(/\D+/g, '')]), planSem(sems),
        (k) => { ui.plan.sem = k; swap(views.plan.render(sems), true); }),
      exportBtn(() => {
        const s = sems[planSem(sems)];
        return [`${T('Учебный план')} – ${s?.name || ''}`,
          [T('Код'), T('Дисциплина'), T('Форма контроля'), T('Всего часов'), T('Лекции'), T('Практика'), T('Лабораторные'), T('Самостоятельная работа')],
          (s?.rows || []).map((r) => [r.code, r.name, r.control, r.total, r.lect, r.pract, r.lab, r.self])];
      }),
    ],
    render(sems) {
      const s = sems[planSem(sems)];
      if (!s) return msg(T('Учебный план не найден'));
      const sum = (k) => s.rows.reduce((a, r) => a + r[k], 0);
      const count = (re) => s.rows.filter((r) => re.test(r.control)).length;
      const load = Object.fromEntries(HOURS.map(([k]) => [k, sum(k)]));
      return [
        h('div', { class: 'kpis' },
          kpi(String(s.rows.length), T('дисциплин')),
          kpi(String(sum('total')), T('часов всего'), T('{0} аудиторных', sum('total') - sum('self'))),
          kpi(String(count(/экзамен/i)), T('экзаменов')),
          kpi(String(count(/зач/i)), T('зачётов'), count(/курсов/i) ? T('курсовых: {0}', count(/курсов/i)) : '')),
        h('div', { class: 'card pane load' },
          h('div', { class: 'pane-head' }, h('h3', {}, T('Нагрузка семестра')), h('span', { class: 'hours-total' }, T('{0} ч', sum('total')))),
          hoursBar(load), hoursLegend(load)),
        stagger(h('div', { class: 'list' }, s.rows.map(planRow))),
      ];
    },
  },
};

// ---- notifications & messages ----

let myUserid;
let mySesskey; // from /my/; some portal forms want it in the URL
let myContext; // user context id: the private files area (sync file)
const myId = async (reads = liveReads) => myUserid || (await loadMy(reads)).userid;
const textOf = (src) => {
  const text = String(src || '');
  return (/[<&\0]/.test(text) ? html(text).body.textContent : text).replace(/\s+/g, ' ').trim();
};

// Portal HTML (messages, notifications, course pages) rebuilt from a tag whitelist: no scripts,
// styles or attributes survive; links open through portal.open.
// media: course pages may show portal-hosted images; embeds (video players) become an "open" button.
const { RICH_TAGS } = Parse;
function rich(src, media = false) {
  const walk = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) to.append(n.textContent);
      if (n.nodeType !== Node.ELEMENT_NODE) continue;
      if (media && n.tagName === 'IMG') {
        const url = new URL(n.getAttribute('src') || '', BASE).href;
        if (url.startsWith(`${BASE}/`)) to.append(portalImg(url, { alt: n.getAttribute('alt') || '' }));
        continue;
      }
      if (media && /^(IFRAME|VIDEO|AUDIO)$/.test(n.tagName)) {
        const url = new URL(n.getAttribute('src') || n.querySelector('source')?.getAttribute('src') || '', BASE).href;
        if (/^https?:/.test(url)) to.append(h('button', { class: 'embed-btn', onclick: () => portal.open(url) }, icon('video'), T('Открыть встроенное видео / материал')));
        continue;
      }
      if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|IMG|VIDEO|AUDIO)$/.test(n.tagName)) continue;
      if (!RICH_TAGS.has(n.tagName)) { walk(n, to); continue; } // unwrap, keep text
      const el = document.createElement(n.tagName);
      if (n.tagName === 'A') {
        const url = abs(n);
        if (/^https?:/.test(url)) { el.href = '#'; el.title = url; el.addEventListener('click', (e) => { e.preventDefault(); portal.open(url); }); }
      }
      walk(n, el);
      to.append(el);
    }
  };
  const box = h('div', { class: 'rich' });
  walk(html(src || '').body, box);
  return box;
}

// Session-protected images (pluginfile.php) load through the main process like files: the app
// page is cross-site to the portal, so the browser won't send the session cookie itself.
// Chat lists, readers and profile pictures share a bounded cache and up to four
// concurrent requests. A failed request is retried twice while still current.
const imgCache = new Map();
let imgActive = 0;
const imgWaiting = [];
const imgSlot = () => (imgActive < 4 ? (imgActive++, Promise.resolve()) : new Promise((r) => imgWaiting.push(r)));
const imgFree = () => { const next = imgWaiting.shift(); if (next) next(); else imgActive--; };
// Only unreferenced blobs are evicted. A long document can exceed the budget
// while mounted. Watch for its removal only for as long as that is necessary.
const IMG_LIMIT = 8 * 1024 * 1024;
let imgBytes = 0, imgTrim;
const overBudget = () => imgBytes > IMG_LIMIT || imgCache.size > 96;
const imgObserver = new MutationObserver(scheduleTrim);
function scheduleTrim() {
  if (!imgTrim && overBudget()) imgTrim = setTimeout(() => trimImages(), 100);
}
function trimImages(clear = false, logout = false) {
  clearTimeout(imgTrim);
  imgTrim = null;
  imgObserver.disconnect();
  const used = new Set(logout ? [] : Array.from(document.images, (img) => img.src));
  for (const [url, entry] of imgCache) {
    if (!clear && !overBudget()) break;
    if ((!entry.src && !clear) || used.has(entry.src)) continue;
    if (entry.src) {
      URL.revokeObjectURL(entry.src);
      imgBytes -= entry.size;
    }
    imgCache.delete(url);
  }
  if (overBudget()) imgObserver.observe(document.body, { childList: true, subtree: true });
}
function loadImg(url) {
  if (!url.includes('/pluginfile.php/')) return Promise.resolve(url); // theme images are public
  const existing = imgCache.get(url);
  if (existing) {
    imgCache.delete(url);
    imgCache.set(url, existing);
    return existing.promise;
  }
  const entry = {};
  const active = () => imgCache.get(url) === entry;
  imgCache.set(url, entry);
  entry.promise = (async () => {
    for (let i = 0; ; i++) {
      await imgSlot();
      try {
        if (!active()) throw new Error('Image cleared');
        const { type, bytes } = await portal.file(url);
        if (!active()) throw new Error('Image cleared');
        const blob = new Blob([bytes], { type });
        entry.src = URL.createObjectURL(blob);
        entry.size = blob.size;
        imgBytes += blob.size;
        scheduleTrim();
        return entry.src;
      } catch (e) {
        if (!active() || i >= 2) throw e;
      } finally {
        imgFree();
      }
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  })();
  entry.promise.catch(() => { if (active()) imgCache.delete(url); });
  return entry.promise;
}
function portalImg(url, attrs = {}) {
  const img = h('img', { alt: '', ...attrs });
  loadImg(url).then((src) => { img.src = src; }, () => img.remove());
  return img;
}

// A list with an optional detail (.split.pick.detail, app.css): phones show one of the two, wider screens
// squeeze the list beside the detail. This button closes the detail, and so do Esc and Android back.
const splitBack = (close) => h('button', { class: 'icon-btn split-back', title: phoneMq.matches ? T('Назад') : T('Закрыть'), onclick: () => close() }, phoneMq.matches ? '‹' : '✕');
// Empties the detail once the list has covered it, unless another item opened meanwhile.
const clearPane = (split, pane) => setTimeout(() => { if (!split.classList.contains('detail')) pane.replaceChildren(); }, 300);

function setBadge(view, count) {
  for (const b of document.querySelectorAll(`#nav [data-view="${view}"], #tabbar [data-view="${view}"]`)) {
    b.querySelector('.count')?.remove();
    if (count) b.append(h('span', { class: 'count' }, count > 99 ? '99+' : String(count)));
  }
}
portal.onUnread((c) => {
  setBadge('notifications', c.notifications);
  // ponytail: adds the app's own "unread" marks to the portal's count; a marked chat that also got new
  // messages counts twice until it's opened.
  setBadge('messages', c.messages + (myUserid ? Object.keys(chatState(myUserid).unread.marks).length : 0));
  if (current === 'messages' && !document.hidden) chatLive?.refresh();
  syncNow().catch(() => {}); // pins/archive/marks changed on another device show up within one check
});
portal.onNavigate((view) => show(view, true));

const NEWS = 'block_cdo_notif_center'; // university notice center ("Мои уведомления") items

Object.assign(views, {
  notifications: {
    title: T('Уведомления'),
    sk: 'rows',
    load: async (reads = liveReads) => reads.ajax('message_popup_get_popup_notifications', { useridto: await myId(reads), newestfirst: true, limit: 50, offset: 0 }),
    tools: (d) => [
      seg([['all', T('Все')], ['unread', T('Непрочитанные')], ['news', T('Объявления')]], ui.notes.filter,
        (k) => { ui.notes.filter = k; swap(views.notifications.render(d), true); }),
      d.notifications.some((n) => !n.read) ? h('button', { class: 'tool-btn', onclick: async (e) => {
        e.currentTarget.disabled = true;
        await pajax('core_message_mark_all_notifications_as_read', { useridto: await myId() });
        d.notifications.forEach((n) => { n.read = true; });
        paint('notifications');
        portal.poll();
      } }, T('Прочитать все')) : null,
    ],
    render(d) {
      const list = d.notifications.filter((n) => ({ all: true, unread: !n.read, news: n.component === NEWS })[ui.notes.filter]);
      if (!list.length) return msg(T('Уведомлений нет'));
      const reader = h('div', { class: 'card reader' });
      const close = () => {
        ui.notes.open = null;
        split.classList.remove('detail');
        split.querySelector('.sel')?.classList.remove('sel');
        clearPane(split, reader);
      };
      const open = (n, item) => {
        ui.notes.open = n.id;
        split.classList.add('detail');
        item.parentNode.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
        item.classList.add('sel');
        reader.replaceChildren(...clean([
          h('div', { class: 'reader-head' }, splitBack(close),
            h('span', { class: 'pill' + (n.component === NEWS ? ' ok' : '') }, n.component === NEWS ? T('Объявление') : T('Портал')),
            h('h2', {}, textOf(n.subject)),
            h('div', { class: 'sub' }, new Date(n.timecreated * 1000).toLocaleString(LOCALE, { dateStyle: 'long', timeStyle: 'short' }))),
          rich(n.fullmessagehtml || n.text),
          n.contexturl ? h('button', { class: 'btn', onclick: () => portal.open(n.contexturl) }, n.contexturlname ? T('Открыть: {0}', textOf(n.contexturlname)) : T('Открыть на портале')) : null]));
        reader.scrollTop = 0;
      };
      const items = list.map((n) => {
        const item = h('button', { class: 'inbox-item' + (n.read ? '' : ' unread'), onclick: async () => {
          if (ui.notes.open === n.id) return close();
          open(n, item);
          if (n.read) return;
          n.read = true;
          item.classList.remove('unread');
          await pajax('core_message_mark_notification_read', { notificationid: n.id, timeread: Math.floor(Date.now() / 1000) });
          portal.poll();
        } },
        h('span', { class: 'dot' }),
        h('div', { class: 'main' }, h('div', { class: 't' }, textOf(n.subject)),
          h('div', { class: 'sub' }, [n.component === NEWS ? T('Объявление') : null, relTime(n.timecreated)].filter(Boolean).join(' · '))));
        return item;
      });
      const first = list.findIndex((n) => n.id === ui.notes.open);
      if (first >= 0) requestAnimationFrame(() => open(list[first], items[first]));
      const split = h('div', { class: 'split pick' + (first >= 0 ? ' detail' : '') + (ui.notes.focus ? ' moved' : '') }, stagger(h('div', { class: 'card inbox' }, items)), reader);
      ui.notes.focus = false;
      return split;
    },
  },

  messages: {
    title: T('Сообщения'),
    sk: 'rows',
    load: async (reads = liveReads) => {
      const uid = await myId(reads);
      const { conversations } = await reads.ajax('core_message_get_conversations', { userid: uid, limitfrom: 0, limitnum: 50 });
      return { uid, conversations };
    },
    tools: (d) => {
      const archived = archivedChats(d.uid);
      const n = d.conversations.filter((c) => archived.has(c.id)).length;
      return [
        search(T('Поиск диалога'), ui.chat),
        seg([['inbox', T('Диалоги')], ['archive', n ? T('Архив · {0}', n) : T('Архив')]], ui.chat.box,
          (k) => { ui.chat.box = k; chatLive?.redraw(); }),
        h('button', { class: 'btn', onclick: () => newChat(d.uid) }, T('Новый диалог')),
      ];
    },
    render: (data) => messagesScreen(data),
  },
});

// ---- Сообщения screen ----
// The list redraws on its own (pins, unread, archive, live refresh) without touching the open chat, and the
// open chat is bound to its conversation object: a draft that becomes a real conversation on the first send
// stays open (a full re-render used to drop the phone back to the list).

let chatLive = null; // the screen on show: { data, redraw(), refresh() }
const nameOf = (c) => c.name || c.members.map((m) => m.fullname).join(', ') || T('Диалог');
// Group chats use the group's picture (or initials), not some member's.
const convAvatar = (c) => avatarOf(c.type === 2 ? { profileimageurlsmall: c.imageurl } : c.members[0], nameOf(c));
const PIN_MAX = 5;
let pinDragged = false;

function messagesScreen(data) {
  const { uid } = data;
  const inbox = h('div', { class: 'card inbox' });
  const chat = h('div', { class: 'card chat' });
  const split = h('div', { class: 'split pick' + (ui.chat.open != null ? ' detail' : '') + (ui.chat.focus ? ' moved' : '') }, inbox, chat);
  ui.chat.focus = false;
  let open = null; // { c, feed, lastId, lastTime, append(messages) }

  const marks = () => chatState(uid).unread.marks;
  const isUnread = (c, local) => c.unreadcount > 0 || c.isread === false || (local || marks())[c.id] != null;
  // Read receipts only for a chat that is really on screen: the app in front, and on a phone the chat
  // itself (not the list) showing.
  const onScreen = (c) => chatLive?.refresh === refresh && open?.c === c && current === 'messages' && document.visibilityState === 'visible'
    && (!phoneMq.matches || split.classList.contains('detail'));

  // Conversations of the current box: pinned first in their order, then the portal's order (newest first).
  function list(s) {
    const arch = new Set(s.archive.ids);
    const inArchive = ui.chat.box === 'archive';
    const d = ui.chat.draft;
    const existing = d && data.conversations.find((c) => c.type === 1 && c.members[0]?.id === d.members[0].id);
    if (existing) { ui.chat.open = existing.id; ui.chat.draft = null; }
    let cs = data.conversations.filter((c) => arch.has(c.id) === inArchive);
    const pins = s.pins.ids.filter((id) => cs.some((c) => c.id === id));
    cs = [...pins.map((id) => cs.find((c) => c.id === id)), ...cs.filter((c) => !pins.includes(c.id))];
    return ui.chat.draft && !inArchive ? [ui.chat.draft, ...cs] : cs;
  }

  function itemFor(c, s) {
    const last = c.messages[0];
    const pinned = s.pins.ids.includes(c.id);
    const unread = isUnread(c, s.unread.marks);
    const item = h('button', { class: 'inbox-item conv' + (unread ? ' unread' : '') + (pinned ? ' pinned' : '') + (open?.c === c ? ' sel' : ''),
      'data-id': c.id, 'data-name': nameOf(c).toLowerCase(), hidden: !matches(nameOf(c), ui.chat.q),
      onclick: () => { if (!pinDragged) (open?.c === c ? closeChat : openChat)(c); },
      oncontextmenu: (e) => { if (!c.draft) { e.preventDefault(); chatMenu(e, c); } } },
    convAvatar(c),
    h('div', { class: 'main' },
      h('div', { class: 't' }, pinned ? icon('pin') : null, nameOf(c)),
      h('div', { class: 'sub' }, last ? `${last.useridfrom === uid ? T('Вы: ') : ''}${textOf(last.text)}` : '')),
    h('div', { class: 'conv-side' },
      last ? h('small', {}, relTime(last.timecreated)) : null,
      c.unreadcount ? h('span', { class: 'count' }, String(c.unreadcount)) : unread ? h('span', { class: 'count dot' }) : null),
    pinned ? h('span', { class: 'pin-drag', title: T('Перетащите, чтобы изменить порядок'), onpointerdown: (e) => dragPin(e, item) }, '⠿') : null);
    return item;
  }

  function redraw() {
    if (chatLive?.refresh !== refresh) return;
    const s = chatState(uid);
    const cs = list(s);
    inbox.replaceChildren(...(cs.length ? cs.map((c) => itemFor(c, s)) : [msg(ui.chat.box === 'archive' ? T('В архиве пусто') : T('Диалогов нет'))]));
    setBadge('messages', data.conversations.filter((c) => isUnread(c, s.unread.marks)).length);
    if (open) return;
    const c = cs.find((x) => x.id === ui.chat.open);
    if (c) openChat(c); else closeChat();
  }

  function closeChat() {
    const draft = open?.c.draft;
    open = null;
    ui.chat.open = null;
    split.classList.remove('detail');
    inbox.querySelector('.sel')?.classList.remove('sel');
    clearPane(split, chat);
    if (draft) { ui.chat.draft = null; redraw(); }
  }

  // Pinned chats reorder by dragging their handle (mouse or finger); the order syncs.
  function dragPin(e, el) {
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
    const move = (ev) => {
      const pinned = [...inbox.querySelectorAll('.inbox-item.pinned')];
      const over = pinned.find((p) => p !== el && ev.clientY < p.getBoundingClientRect().top + p.offsetHeight / 2);
      if (over) { if (over !== el.nextElementSibling) inbox.insertBefore(el, over); } else if (pinned.at(-1) !== el) pinned.at(-1).after(el);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      el.classList.remove('dragging');
      pinDragged = true;
      setTimeout(() => { pinDragged = false; }, 0); // the click that ends a drag doesn't open the chat
      const shown = [...inbox.querySelectorAll('.inbox-item.pinned')].map((x) => Number(x.dataset.id));
      const ids = chatState(uid).pins.ids;
      setChat(uid, 'pins', { ids: [...shown, ...ids.filter((id) => !shown.includes(id))] }); // archived pins keep their place after
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end, { once: true });
    handle.addEventListener('pointercancel', end, { once: true });
  }

  // Archive, pins and "marked unread" are this app's own (the portal has none) and sync through the sync file.
  const archive = (c) => {
    const ids = chatState(uid).archive.ids;
    setChat(uid, 'archive', { ids: ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id] });
    if (open?.c === c) closeChat();
    tools(views.messages.tools(data)); // the archive count changes too
    redraw();
  };
  const pin = (c) => {
    const ids = chatState(uid).pins.ids;
    if (ids.includes(c.id)) return (setChat(uid, 'pins', { ids: ids.filter((x) => x !== c.id) }), redraw());
    if (ids.length >= PIN_MAX) return confirmBox(T('Можно закрепить до {0} диалогов', PIN_MAX), T('Открепите другой диалог, чтобы закрепить этот.'), T('Понятно'));
    setChat(uid, 'pins', { ids: [...ids, c.id] });
    redraw();
  };
  // Moodle 3.7 can't mark a conversation unread, so "unread" is a mark kept by the app until the chat is opened.
  const markUnread = (c) => {
    setChat(uid, 'unread', { marks: { ...marks(), [c.id]: c.messages[0]?.id || 0 } });
    redraw();
  };
  async function markRead(c) {
    if (!isUnread(c) || !onScreen(c)) return;
    const wasUnread = c.unreadcount > 0 || c.isread === false;
    c.unreadcount = 0;
    c.isread = true;
    if (marks()[c.id] != null) { const m = { ...marks() }; delete m[c.id]; setChat(uid, 'unread', { marks: m }); }
    redraw();
    if (!wasUnread) return;
    try {
      await pajax('core_message_mark_all_conversation_messages_as_read', { userid: uid, conversationid: c.id });
      portal.poll(); // other devices see it read on their next refresh
    } catch {
      c.isread = false; // try again on the next refresh
    }
  }
  const removeChat = async (c) => {
    if (!await confirmBox(T('Удалить диалог?'), T('Переписка удалится только у вас. У собеседника она останется.'), T('Удалить'))) return;
    try {
      await pajax('core_message_delete_conversations_by_id', { userid: uid, conversationids: [c.id] });
      data.conversations = data.conversations.filter((x) => x !== c);
      if (open?.c === c) closeChat();
      redraw();
    } catch (e) { confirmBox(T('Не удалено: {0}', errText(e)), '', T('Понятно')); }
  };
  const chatMenu = (e, c) => {
    const s = chatState(uid);
    ctxMenu(e, [
      isUnread(c) ? [T('Прочитано'), 'check', () => forceRead(c)]
        : [T('Непрочитано'), 'dot', () => markUnread(c)],
      [s.pins.ids.includes(c.id) ? T('Открепить') : T('Закрепить'), 'pin', () => pin(c)],
      [s.archive.ids.includes(c.id) ? T('Из архива') : T('В архив'), 'archive', () => archive(c)],
      [T('Удалить диалог'), 'trash', () => removeChat(c), true],
    ]);
  };
  // "Прочитано" from the menu: read on the portal even when the chat isn't open.
  async function forceRead(c) {
    c.unreadcount = 0;
    c.isread = true;
    if (marks()[c.id] != null) { const m = { ...marks() }; delete m[c.id]; setChat(uid, 'unread', { marks: m }); }
    redraw();
    await pajax('core_message_mark_all_conversation_messages_as_read', { userid: uid, conversationid: c.id }).catch(() => {});
    portal.poll();
  }

  function openChat(c) {
    ui.chat.open = c.id;
    split.classList.add('detail');
    inbox.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
    inbox.querySelector(`[data-id="${c.id}"]`)?.classList.add('sel');
    const other = c.members[0];
    const feed = h('div', { class: 'feed' }, h('div', { class: 'msg' }, T('Загрузка…')));
    const input = h('textarea', { rows: 1, placeholder: T('Сообщение…'), onkeydown: (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    }, oninput: () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 160)}px`; } });
    const sendBtn = h('button', { class: 'send', title: T('Отправить (Enter)'), onclick: () => send() }, icon('send'));
    const err = h('div', { class: 'send-err' });
    const canSend = c.type === 2 || other?.canmessage !== false;
    const actions = h('div', { class: 'chat-actions' });
    const drawActions = () => actions.replaceChildren(...(c.draft ? [] : [
      h('button', { class: 'icon-btn', title: archivedChats(uid).has(c.id) ? T('Из архива') : T('В архив'), onclick: () => archive(c) }, icon('archive')),
      h('button', { class: 'icon-btn danger', title: T('Удалить диалог'), onclick: () => removeChat(c) }, icon('trash'))]));
    drawActions();
    chat.replaceChildren(
      h('div', { class: 'chat-head' }, splitBack(closeChat), convAvatar(c),
        h('div', { class: 'chat-who' }, h('b', {}, nameOf(c)), h('small', {}, c.type === 2 ? T('{0} участников', c.membercount) : other?.isonline ? T('в сети') : '')),
        actions),
      feed,
      canSend ? h('div', { class: 'composer' }, input, sendBtn) : h('div', { class: 'note composer-off' }, T('Этому собеседнику нельзя написать')),
      err);

    const dayFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
    const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });
    let lastDay;
    const bubble = (m) => {
      const d = new Date(m.timecreated * 1000);
      const day = dayFormat.format(d);
      return [
        day !== lastDay ? h('div', { class: 'day-sep' }, (lastDay = day)) : null,
        m.useridfrom === uid && m.id ? mine(m, d) : h('div', { class: 'bubble' + (m.useridfrom === uid ? ' mine' : '') }, rich(m.text), h('small', {}, timeFormat.format(d))),
      ];
    };
    // Own message: hover (or tap on a phone) shows Удалить. Moodle 3.7 deletes "for me" only (deleting for
    // everyone needs a site-admin capability) and can't edit sent messages.
    const mine = (m, d) => {
      const el = h('div', { class: 'bubble mine', tabindex: 0 }, rich(m.text),
        h('small', {}, h('button', { class: 'bubble-del', title: T('Удалить сообщение'), onclick: async (e) => {
          e.stopPropagation();
          if (!await confirmBox(T('Удалить сообщение?'), T('Сообщение удалится только у вас. Собеседник его по-прежнему увидит.'), T('Удалить'))) return;
          try {
            await pajax('core_message_delete_message', { messageid: m.id, userid: uid, read: true });
            el.remove();
          } catch (x) { err.textContent = T('Не удалено: {0}', errText(x)); }
        } }, T('Удалить')), timeFormat.format(d)));
      return el;
    };
    const state = open = { c, feed, lastId: 0, lastTime: 0 };
    // Oldest first; ids already shown are skipped, so a refresh can overlap what's on screen.
    state.append = (messages) => {
      const fresh = messages.filter((m) => m.id > state.lastId).sort((a, b) => a.id - b.id);
      if (!fresh.length) return;
      const atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
      feed.append(...fresh.flatMap(bubble).filter(Boolean));
      state.lastId = fresh.at(-1).id;
      state.lastTime = Math.max(state.lastTime, fresh.at(-1).timecreated);
      if (atBottom || fresh.at(-1).useridfrom === uid) feed.scrollTop = feed.scrollHeight;
    };

    async function send() {
      const text = input.value.trim();
      if (!text || sendBtn.disabled) return;
      sendBtn.disabled = true;
      err.textContent = '';
      try {
        if (c.draft) {
          const [r] = await pajax('core_message_send_instant_messages', { messages: [{ touserid: other.id, text, textformat: 2 }] });
          if (r.errormessage) throw new Error(r.errormessage);
          // The draft becomes the real conversation in place: same object, same open chat.
          const m = { id: r.msgid, useridfrom: uid, text: r.text, timecreated: r.timecreated };
          delete c.draft;
          Object.assign(c, { id: r.conversationid, messages: [m], unreadcount: 0, isread: true, membercount: 2 });
          if (!data.conversations.some((x) => x.id === c.id)) data.conversations.unshift(c);
          ui.chat.draft = null;
          ui.chat.open = c.id;
          feed.replaceChildren();
          state.append([m]);
          drawActions();
          redraw();
          refresh(true); // reconcile with the portal (by id)
        } else {
          const sent = await pajax('core_message_send_messages_to_conversation', { conversationid: c.id, messages: [{ text, textformat: 2 }] });
          state.append(sent);
          c.messages = [sent.at(-1), ...c.messages.slice(1)];
          if (sent.length) { data.conversations = [c, ...data.conversations.filter((x) => x !== c)]; redraw(); }
        }
        input.value = '';
        input.style.height = 'auto';
      } catch (e) {
        err.textContent = T('Не отправлено: {0}', errText(e));
      } finally {
        sendBtn.disabled = false;
        input.focus();
      }
    }

    if (c.draft) {
      feed.replaceChildren(h('div', { class: 'msg' }, T('Напишите первое сообщение — диалог появится после отправки')));
      input.focus();
      return;
    }
    pajax('core_message_get_conversation_messages', { currentuserid: uid, convid: c.id, limitfrom: 0, limitnum: 50, newest: true })
      .then(({ messages }) => {
        if (chatLive?.refresh !== refresh || open !== state) return; // user already switched to another chat
        feed.replaceChildren();
        state.append(messages);
        feed.scrollTop = feed.scrollHeight;
        markRead(c);
      }, (e) => { if (open === state) feed.replaceChildren(errorBox(e)); });
  }

  // Live refresh (every 20 s while Сообщения is on screen, and on each unread check): the list from the
  // portal, reconciled by id; the open chat gets only messages newer than the last one shown.
  let refreshing, again = false;
  function refresh(afterSend = false) {
    if (chatLive?.refresh !== refresh) return;
    if (refreshing) {
      if (afterSend) again = true;
      return refreshing;
    }
    refreshing = refreshOnce().finally(() => {
      refreshing = null;
      if (again) { again = false; refresh(); }
    });
    return refreshing;
  }
  async function refreshOnce() {
    let fresh;
    try {
      fresh = (await portal.ajax('core_message_get_conversations', { userid: uid, limitfrom: 0, limitnum: 50 })).conversations;
    } catch { return; } // offline: keep what's shown
    if (chatLive?.refresh !== refresh) return;
    const before = JSON.stringify(data.conversations);
    const keep = new Map(data.conversations.map((c) => [c.id, c]));
    data.conversations = fresh.map((f) => (keep.has(f.id) ? Object.assign(keep.get(f.id), f) : f));
    if (open && !open.c.draft && !data.conversations.includes(open.c)) data.conversations.unshift(open.c); // just created: not listed yet
    if (JSON.stringify(data.conversations) !== before) redraw();
    const c = open?.c;
    if (!c || c.draft || !(c.messages[0]?.id > open.lastId)) return markRead(c || {});
    const state = open;
    try {
      const { messages } = await pajax('core_message_get_conversation_messages',
        { currentuserid: uid, convid: c.id, limitfrom: 0, limitnum: 50, newest: true, timefrom: state.lastTime });
      if (chatLive?.refresh === refresh && open === state) { state.append(messages); markRead(c); }
    } catch {}
  }

  chatLive = { data, redraw, refresh, markOpen: () => open && markRead(open.c) };
  redraw();
  return split;
}

setInterval(() => { if (current === 'messages' && !document.hidden) chatLive?.refresh(); }, 20_000);
// Coming back to the app, or the phone switching from the list to the chat: read what's now on screen.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || current !== 'messages' || !chatLive) return;
  if (chatLive.dirty) { chatLive.dirty = false; chatLive.redraw(); }
  chatLive.refresh();
  chatLive.markOpen();
});

// ---- course inside the app ----

// /course/view.php (format topics): sections -> activities with type, link, completion state.
function parseCourse(doc) {
  return {
    title: txt(doc, 'h1'),
    sections: [...doc.querySelectorAll('li.section')].map((s) => ({
      id: s.id,
      name: txt(s, 'h3.sectionname') || txt(s, '.sectionname'),
      summary: s.querySelector('.summary')?.innerHTML.trim() || '',
      activities: [...s.querySelectorAll('li.activity')].map((a) => {
        const nameEl = a.querySelector('.instancename');
        nameEl?.querySelector('.accesshide')?.remove(); // screen-reader suffix like " Файл"
        const state = a.querySelector('.actions img')?.getAttribute('src')?.match(/completion-(manual|auto)-(\w+)$/);
        const form = a.querySelector('form.togglecompletion');
        return {
          id: a.id.replace('module-', ''),
          type: a.className.match(/modtype_(\w+)/)?.[1] || '',
          name: nameEl?.textContent.trim() || '',
          url: abs(a.querySelector('.activityinstance a')),
          icon: a.querySelector('.activityicon')?.getAttribute('src'),
          content: a.querySelector('.contentwithoutlink')?.innerHTML || '',
          after: a.querySelector('.contentafterlink')?.innerHTML || '',
          restricted: txt(a, '.availabilityinfo'),
          // first item the restriction names ("… должен быть отмечен как выполненный"), to open from the locked view
          needs: a.querySelector('.availabilityinfo a') && { name: txt(a, '.availabilityinfo a'), url: abs(a.querySelector('.availabilityinfo a')) },
          completion: state && {
            manual: state[1] === 'manual', done: /^(y|pass)$/.test(state[2]), fail: state[2] === 'fail',
            toggle: form && Object.fromEntries(['id', 'modulename'].map((k) => [k, form.querySelector(`[name=${k}]`)?.value])),
          },
        };
      }),
    })).filter((s) => s.activities.length || s.summary),
  };
}

const MOD_NAMES = {
  page: T('Страница'), resource: T('Файл'), quiz: T('Тест'), assign: T('Задание'), forum: T('Форум'), url: T('Ссылка'), folder: T('Папка'),
  book: T('Книга'), lesson: T('Лекция'), feedback: T('Обратная связь'), choice: T('Опрос'), glossary: T('Глоссарий'), wiki: T('Вики'),
  workshop: T('Семинар'), scorm: 'SCORM', lti: T('Внешний ресурс'), attendance: T('Посещаемость'), bigbluebuttonbn: T('Вебинар'),
  h5pactivity: 'H5P', questionnaire: T('Анкета'), chat: T('Чат'), data: T('База данных'),
};

// Recent = last opened first, at most 3. The portal records the visit itself (the course page is read);
// the list here follows at once instead of on the next Курсы reload.
const RECENT_MAX = 3;
function openCourse(c) {
  const recent = cache.courses?.recent;
  if (Array.isArray(recent)) cache.courses.recent = [c, ...recent.filter((r) => r.id !== c.id)].slice(0, RECENT_MAX);
  if (ui.course.id !== c.id) { delete cache.course; Object.assign(ui.course, { closed: new Set(), tab: 'content', q: '', todo: false }); }
  ui.course.id = c.id;
  ui.course.info = c;
  show('course');
}

function favButton(c) {
  const b = h('button', { class: 'fav' + (c.isfavourite ? ' on' : ''), title: T('Избранное'), onclick: async (e) => {
    e.stopPropagation();
    c.isfavourite = !c.isfavourite;
    b.classList.toggle('on', c.isfavourite);
    try {
      await pajax('core_course_set_favourite_courses', { courses: [{ id: c.id, favourite: c.isfavourite }] });
    } catch {
      c.isfavourite = !c.isfavourite; // revert on failure
      b.classList.toggle('on', c.isfavourite);
    }
  } }, icon('star'));
  return b;
}

// Re-read the course after something may have changed completion (viewed a page, opened a file).
async function refreshCourse() {
  const id = ui.course.id;
  const fresh = await views.course.load().catch(() => null);
  if (!fresh || ui.course.id !== id) return;
  cache.course = fresh;
  if (current === 'course') swap(views.course.render(fresh), true);
}

// Resources by file type, from the activity icon (theme/image.php/.../f/pdf-24).
function kindOf(a) {
  if (a.type === 'page') return 'page';
  if (a.type === 'url') return 'link';
  if (a.type === 'folder') return 'other';
  if (a.type !== 'resource') return null; // tests, forums, assignments are not "materials"
  const f = a.icon?.match(/\/f\/([a-z]+)/)?.[1] || '';
  if (/mpeg|video|quicktime|avi|wmv|mp4/.test(f)) return 'video';
  if (f === 'pdf') return 'pdf';
  if (/powerpoint|impress/.test(f)) return 'slides';
  if (/document|writer|text|spreadsheet|calc/.test(f)) return 'docs';
  return 'other';
}
const KINDS = [['video', T('Видео')], ['pdf', 'PDF'], ['slides', T('Презентации')], ['docs', T('Документы')], ['page', T('Страницы и лекции')], ['link', T('Ссылки')], ['other', T('Другое')]];

async function openActivity(a) {
  if (!a.url) return showLocked(a);
  const kind = kindOf(a);
  if (kind === 'page') return openReader(a);
  if (kind === 'pdf' || kind === 'video') return openFile(a, kind);
  if (kind === 'slides') return openSlides(a);
  if (a.type === 'folder') return openFolder(a);
  portal.open(a.url); // tests, assignments, forums: portal window
  if (a.completion && !a.completion.done && !a.completion.manual) setTimeout(refreshCourse, 2000);
}

// ‹ › in the reader: what opens inside it, in course order; on Материалы only the group it was opened from.
function readerList(a) {
  const inReader = (x) => x.url && !x.restricted && (x.type === 'folder' || ['page', 'video', ...(portal.platform === 'android' ? [] : ['pdf'])].includes(kindOf(x)));
  if (!a.type || !cache.course || !inReader(a)) return [];
  return cache.course.sections.flatMap((s) => s.activities).filter((x) => inReader(x) && (ui.course.tab !== 'materials' || kindOf(x) === kindOf(a)));
}

// A locked item (Ограничено): the portal gives no link until its conditions are met, so the app can't open
// or unlock it. Says why, and opens the item the condition names.
function showLocked(a) {
  const needs = a.needs?.url && cache.course?.sections.flatMap((s) => s.activities).find((x) => x.url === a.needs.url);
  showReader(a, stateBox({
    kind: 'locked',
    title: T('Материал пока закрыт'),
    text: a.restricted.replace(/^Ограничено\s*/, '') || T('Портал откроет его, когда будут выполнены условия курса.'),
    action: a.needs?.url && { label: T('Открыть «{0}»', a.needs.name), run: () => { $('#reader').close(); if (needs) openActivity(needs); else portal.open(a.needs.url); } },
  }));
}

let readerRevision = 0;
let blobUrl;
function releaseReaderUrl() {
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  blobUrl = undefined;
}

function showReader(a, body, media = false) {
  const revision = ++readerRevision;
  $('#reader-title').textContent = a.name;
  $('#reader-open').hidden = !a.url;
  const list = readerList(a);
  const at = list.findIndex((x) => x.url === a.url);
  for (const [id, to] of [['#reader-prev', list[at - 1]], ['#reader-next', list[at + 1]]]) {
    $(id).hidden = at < 0 || list.length < 2;
    $(id).disabled = !to;
    $(id).onclick = to ? () => openActivity(to) : null;
  }
  const saves = a.type || media ? saveItems(a) : [];
  $('#reader-save').hidden = !saves.length;
  $('#reader-save').onclick = (e) => pickAt(e.currentTarget, saves);
  const studyItem = { ...a, type: a.type || 'file', video: kindOf(a) === 'video' };
  $('#reader-study').hidden = !Study.eligible(studyItem);
  $('#reader-study').title = $('#reader-study').ariaLabel = T('ИИ-помощник по учёбе');
  $('#reader-study').onclick = () => openStudy(studyCourse(), a.name, [studyItem]);
  $('#reader-open').onclick = () => portal.open(a.url);
  $('#reader-back').hidden = !a.back; // a file opened from a folder returns to the folder
  $('#reader-back').onclick = a.back;
  $('#reader').classList.toggle('media', media);
  fillReader(body);
  releaseReaderUrl();
  $('#reader').showModal();
  // Different resources can have the same title, or be reopened in a new session.
  return () => revision === readerRevision && $('#reader').open;
}

// Course "page" activities are read in an in-app dialog; viewing it on the portal marks it complete.
async function openReader(a) {
  const shown = showReader(a, msg(T('Загрузка…')));
  try {
    const markup = await makeReads(false, shown).get(a.url.replace(BASE, ''));
    if (!shown()) return;
    const box = pageBox(html(markup));
    fillReader(rich(box?.innerHTML, true));
  } catch (e) {
    if (!shown()) return;
    fillReader(errorBox(e));
  }
  if (a.completion && !a.completion.done) refreshCourse();
}

const pageBox = (doc) => doc.querySelector('[role=main] .box.generalbox') || doc.querySelector('[role=main]');

// ---- saving to the device ----

const IMG_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
const dataUrl = (type, bytes) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(new Blob([bytes], { type }));
});

// A course page as a file. Portal images need the session, so they can't stay links: .html and .pdf carry
// them inside, .md gets a folder beside it, .txt has none. An image that fails leaves its alt text.
async function savePage(a, fmt) {
  const epoch = accountEpoch;
  const markup = await pget(a.url.replace(BASE, ''));
  if (epoch !== accountEpoch) return;
  const box = Parse.cleanPage(pageBox(html(markup)), T('Встроенное видео / материал'));
  const base = Parse.fileName(a.name);
  const dir = `${base}_files`;
  const files = [];
  if (fmt !== 'txt') {
    // Keep repeated references, but fetch, encode or save their bytes only once per export.
    const groups = new Map();
    box.querySelectorAll('img').forEach((img, i) => {
      const src = img.getAttribute('src');
      if (!groups.has(src)) groups.set(src, { i, images: [] });
      groups.get(src).images.push(img);
    });
    const queue = groups.entries();
    async function worker() {
      for (const [src, { i, images }] of queue) {
        if (epoch !== accountEpoch) return;
        try {
          const { type, bytes } = await portal.file(src);
          if (epoch !== accountEpoch) return;
          const mime = type.split(';')[0].trim();
          if (typeof IMG_EXT[mime] !== 'string') throw new Error(mime);
          let target;
          if (fmt === 'md') {
            const name = `${i + 1}.${IMG_EXT[mime]}`;
            target = `${encodeURI(dir).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}/${name}`;
            files[i] = { name, bytes };
          } else target = await dataUrl(mime, bytes);
          for (const img of images) img.setAttribute('src', target);
        } catch {
          for (const img of images) img.replaceWith(img.getAttribute('alt'));
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, groups.size) }, worker));
    if (epoch !== accountEpoch) return;
  }
  const name = `${base}.${fmt}`;
  if (fmt === 'txt') return portal.saveData(name, `${a.name}\n\n${Parse.toMarkdown(box, true)}`);
  if (fmt === 'md') return portal.saveData(name, `# ${a.name}\n\n${Parse.toMarkdown(box)}`, files.filter(Boolean), dir);
  return fmt === 'pdf' ? portal.savePdf(name, Parse.toHtml(a.name, box)) : portal.saveData(name, Parse.toHtml(a.name, box));
}

// A URL item's view.php redirects to the target, and session.fetch follows it without saying where;
// forceview=1 makes the portal stop on its own page, whose .urlworkaround link is the target.
async function saveLink(a, fmt) {
  const page = await portal.get(`${a.url.replace(BASE, '')}&forceview=1`, 'live').catch(() => '');
  const target = html(page).querySelector('.urlworkaround a')?.getAttribute('href') || a.url;
  return portal.saveData(`${Parse.fileName(a.name)}.${fmt}`, fmt === 'md' ? `[${a.name}](${target})\n` : `${a.name}\n${target}\n`);
}

async function saveFolderItem(a) {
  const flat = (items, at = []) => items.flatMap((f) => (f.items ? flat(f.items, [...at, f.name]) : [{ path: [...at, f.name], url: f.url }]));
  const files = flat(Parse.folder(html(await pget(a.url.replace(BASE, '')))));
  if (!files.length) throw new Error(T('В папке нет файлов'));
  return portal.saveFolder(Parse.fileName(a.name), files);
}

async function saving(job, a) {
  const epoch = accountEpoch;
  try {
    await job();
  } catch (e) {
    if (epoch !== accountEpoch) return;
    confirmBox(T('Не сохранено: {0}', errText(e)), '', T('Понятно'));
  }
  if (epoch === accountEpoch && a?.completion && !a.completion.done) refreshCourse(); // reading counts as viewing
}

// What a course item can be saved as: ctxMenu rows. Files stay as they are; only text pages have formats.
function saveItems(a) {
  const kind = a.type ? kindOf(a) : 'file';
  if (!kind || !a.url) return [];
  const row = (label, job) => [label, 'download', () => saving(job, a)];
  const as = (fmt, job) => row(T('Сохранить как .{0}', fmt), () => job(a, fmt));
  if (kind === 'page') return ['md', 'txt', 'html', ...(portal.savePdf ? ['pdf'] : [])].map((fmt) => as(fmt, savePage));
  if (kind === 'link') return ['md', 'txt'].map((fmt) => as(fmt, saveLink));
  if (a.type === 'folder') return [row(T('Сохранить папку'), () => saveFolderItem(a))];
  // An iOS PDF preview may only show its first page. Keep the system share/open
  // sheet available even when Moodle labels a PDF without its extension.
  const ios = portal.platform === 'ios';
  const name = Parse.fileName(a.name);
  const file = ios && kind === 'pdf' && !/\.pdf$/i.test(name) ? name + '.pdf' : name;
  return [row(T('Сохранить файл'), () => portal.download(a.url, file, ios))];
}

// One row runs at once, several open as a menu under the button.
function pickAt(btn, items) {
  if (items.length === 1) return items[0][2]();
  const r = btn.getBoundingClientRect();
  ctxMenu({ clientX: r.left, clientY: r.bottom + 4 }, items);
}

// Right click or long press on a course item.
const itemMenu = (a) => (e) => {
  const saves = saveItems(a);
  if (!saves.length) return;
  e.preventDefault();
  ctxMenu(e, [[T('Открыть'), 'external', () => openActivity(a)], ...saves]);
};

// Toolbar button that saves a table. table() gives [title, head, rows] for what is on screen when pressed.
function exportBtn(table) {
  const as = (ext, text) => [T('Сохранить как .{0}', ext), 'download', () => saving(() => {
    const [title, head, rows] = table();
    return portal.saveData(`${Parse.fileName(title)}.${ext}`, text(title, head, rows));
  })];
  return h('button', { class: 'icon-btn', title: T('Сохранить на устройство'), onclick: (e) => pickAt(e.currentTarget, [
    as('csv', (_t, head, rows) => Parse.toCsv(head, rows)),
    as('md', (title, head, rows) => `# ${title}\n\n${Parse.toMdTable(head, rows)}\n`),
  ]) }, icon('download'));
}

// Chromium and WKWebView preview PDFs. Media comes through the authenticated
// bridge and is shown from a local blob: URL.
function readerLoading() {
  return h('div', { class: 'reader-loading', role: 'status' },
    h('div', { class: 'reader-loading-panel' },
      h('span', { class: 'reader-loading-icon', 'aria-hidden': 'true' }, icon('download')),
      h('span', {}, T('Загрузка файла…')),
      h('span', { class: 'reader-loading-track', 'aria-hidden': 'true' })));
}

let pdfRequest = 0;
async function openFile(a, kind) {
  if (kind === 'pdf' && portal.platform === 'android') { // Android WebView has no PDF viewer: system app
    const request = ++pdfRequest;
    const revision = readerRevision;
    const open = $('#reader').open;
    const epoch = accountEpoch;
    try {
      await portal.download(a.url, a.name);
      if (epoch === accountEpoch && a.completion && !a.completion.done) refreshCourse();
    } catch (e) {
      if (request === pdfRequest && revision === readerRevision && open === $('#reader').open) showReader(a, errorBox(e));
    }
    return;
  }
  const shown = showReader(a, readerLoading(), true);
  try {
    const { type, bytes } = await portal.file(a.url);
    if (!shown()) return;
    blobUrl = URL.createObjectURL(new Blob([bytes], { type: kind === 'pdf' ? 'application/pdf' : type }));
    fillReader(kind === 'video'
      ? h('video', { class: 'player', src: blobUrl, controls: '', autoplay: '' })
      : h('iframe', { class: 'pdf', src: blobUrl, title: a.name }));
  } catch (e) {
    if (!shown()) return;
    fillReader(isOffline(e)
      ? stateBox({ kind: 'offline', title: T('Файл недоступен без подключения'), text: T('PDF и видео открываются только при связи с порталом.') })
      : errorBox(e));
  }
  if (a.completion && !a.completion.done) refreshCourse(); // downloading counts as viewing
}

// No viewer for presentations in the app: one click fetches the file and opens it in the system app.
async function openSlides(a) {
  const shown = showReader(a, readerLoading());
  const epoch = accountEpoch;
  try {
    await portal.openLocal(a.url, a.name);
    if (shown()) {
      if (a.back) a.back(); else $('#reader').close();
    }
  } catch (e) {
    if (!shown()) return;
    fillReader(isOffline(e)
      ? stateBox({ kind: 'offline', title: T('Файл недоступен без подключения'), text: T('Презентации открываются только при связи с порталом.') })
      : stateBox({ title: T('Не удалось открыть презентацию'), text: T('Откройте её на портале: кнопка вверху окна.') }));
  }
  if (epoch === accountEpoch && a.completion && !a.completion.done) refreshCourse();
}

// Folder activity: files and subfolders in the reader dialog.
const fileKind = (name) => {
  const ext = name.match(/\.(\w+)$/)?.[1].toLowerCase() || '';
  return ext === 'pdf' ? 'pdf' : /^(mp4|webm|mov)$/.test(ext) ? 'video' : /^(pptx?|ppsx?|odp)$/.test(ext) ? 'slides' : 'other';
};
function folderList(items, back) {
  return h('div', { class: 'folder' }, items.map((f) => {
    if (f.items) return h('details', {}, h('summary', {}, icon('folder'), f.name), folderList(f.items, back));
    const kind = fileKind(f.name);
    const file = { name: f.name, url: f.url, back };
    const opener = h('button', { class: 'folder-file', onclick: async (e) => {
      if (kind === 'slides') return openSlides(file);
      if (kind !== 'other') return openFile(file, kind);
      const row = e.currentTarget;
      try { await portal.download(f.url, f.name); } catch (err) { row.append(h('div', { class: 'send-err' }, errText(err))); }
    } }, icon('plan'), h('span', {}, f.name));
    const assistant = /\.(pdf|docx|pptx)$/i.test(f.name) && studyItemButton({ ...file, type: 'file' });
    return assistant ? h('div', { class: 'study-folder-row' }, opener, assistant) : opener;
  }));
}
async function openFolder(a) {
  const back = () => openFolder(a);
  const shown = showReader(a, msg(T('Загрузка…')));
  try {
    const markup = await makeReads(false, shown).get(a.url.replace(BASE, ''));
    if (!shown()) return;
    const items = Parse.folder(html(markup));
    fillReader(items.length ? folderList(items, back) : msg(T('В папке нет файлов')));
  } catch (e) {
    if (!shown()) return;
    fillReader(errorBox(e));
  }
  if (a.completion && !a.completion.done) refreshCourse();
}

// Grades of one course in the reader dialog: the disk copy first, then the portal.
function gradeDetail(rows) {
  if (!rows.some((r) => r.kind === 'item')) return msg(T('В этом курсе нет оценок'));
  const total = rows.find((r) => r.kind === 'total');
  return [
    total?.grade ? h('div', { class: 'kpis' },
      kpi(total.grade, T('итог курса'), total.range ? T('диапазон {0}', total.range) : ''),
      total.percent ? kpi(total.percent, T('от максимума')) : null) : null,
    h('div', { class: 'list' }, rows.filter((r) => r.kind !== 'total').map((r) => (r.kind === 'category'
      ? h('h4', {}, r.name)
      : h('div', { class: 'card row' + (r.kind === 'subtotal' ? ' subtotal' : '') },
        h('div', { class: 'main' },
          h('div', {}, r.name),
          h('div', { class: 'sub' }, [r.range && T('диапазон {0}', r.range), r.weight && T('вес {0}', r.weight), r.contribution && T('вклад в итог {0}', r.contribution)].filter(Boolean).join(' · ')),
          r.feedback ? h('div', { class: 'sub' }, T('Отзыв: {0}', r.feedback)) : null),
        h('div', { class: 'right grade' + (r.grade ? '' : ' none') }, r.grade || '—', r.percent ? h('small', {}, r.percent) : null))))),
  ];
}
async function openGrades(g) {
  const a = { name: g.course, url: g.url };
  const load = async ({ get } = liveReads) => Parse.gradeDetail(html(await get(g.url.replace(BASE, ''))));
  const paintRows = (rows) => fillReader(...clean([gradeDetail(rows)]));
  const shown = showReader(a, msg(T('Загрузка…')));
  const disk = await fromDisk(load, shown);
  if (!shown()) return;
  if (disk) paintRows(disk.data);
  try {
    const fresh = await load(makeReads(false, shown));
    if (shown() && JSON.stringify(fresh) !== JSON.stringify(disk?.data)) paintRows(fresh);
  } catch (e) {
    if (!disk && shown()) fillReader(errorBox(e));
  }
}

// «Текущая успеваемость»: the page has only ever been empty, so its tables are shown as they come.
function currentTab(now) {
  if (!now?.tables.length) {
    return stateBox({ kind: 'empty', title: T('Текущая успеваемость пока пуста'), text: now?.note ? T(now.note) : T('Когда на портале появятся данные, они будут здесь.') });
  }
  return stagger(h('div', { class: 'list' }, now.tables.map((t) => [
    t.title ? h('h4', {}, t.title) : null,
    t.rows.map((r) => h('div', { class: 'card row' },
      h('div', { class: 'main' }, h('div', {}, r[0]), h('div', { class: 'sub' }, r.slice(1, -1).filter(Boolean).join(' · '))),
      r.length > 1 ? h('div', { class: 'right grade' }, r.at(-1)) : null)),
  ])));
}

$('#reader-close').addEventListener('click', () => $('#reader').close());
$('#reader').addEventListener('click', (e) => { if (e.target === $('#reader')) $('#reader').close(); });
$('#reader').addEventListener('keydown', (e) => {
  const btn = { ArrowLeft: $('#reader-prev'), ArrowRight: $('#reader-next') }[e.key];
  if (btn && !btn.hidden && !btn.disabled && !e.target.closest('video, input, [role=menu]')) btn.click();
});
// Stop video/PDF and free the file after the close animation, unless the dialog was reopened meanwhile.
function clearReader() {
  $('#reader-body').replaceChildren();
  $('#reader-title').textContent = '';
  for (const id of ['prev', 'next', 'save', 'study', 'open', 'back']) {
    $('#reader-' + id).onclick = null;
  }
  releaseReaderUrl();
}
function resetReader() {
  readerRevision++;
  if ($('#reader').open) $('#reader').close();
  clearReader();
}
$('#reader').addEventListener('close', () => {
  if ($('#reader').open) return;
  $('#reader-body video')?.pause();
  const revision = readerRevision;
  setTimeout(() => {
    if (revision === readerRevision && !$('#reader').open) clearReader();
  }, 300);
});

function completionCheck(a) {
  const c = a.completion;
  if (!c) return null;
  const titleOf = () => (c.manual ? (c.done ? T('Снять отметку о выполнении') : T('Отметить как выполненное')) : (c.done ? T('Выполнено') : T('Отметится автоматически')));
  const el = h(c.manual ? 'button' : 'span', { class: 'check' + (c.done ? ' done' : '') + (c.fail ? ' fail' : '') + (c.manual ? ' manual' : ''), title: titleOf() }, icon('check'));
  if (c.manual && c.toggle) {
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      el.disabled = true;
      const r = await portal.post('/course/togglecompletion.php', { ...c.toggle, completionstate: c.done ? '0' : '1', fromajax: '1' }).catch(() => '');
      if (/OK/.test(r)) {
        c.done = !c.done;
        swap(views.course.render(cache.course), true); // update counters quietly
      } else {
        el.disabled = false;
      }
    });
  }
  return el;
}

function activityRow(a) {
  if (a.type === 'label') return h('div', { class: 'act label-act' }, rich(a.content, true), completionCheck(a));
  return h('div', { class: 'act' + (a.restricted ? ' locked' : ''), 'data-name': a.name.toLowerCase(), hidden: !matches(a.name, ui.course.q), oncontextmenu: itemMenu(a) },
    a.icon ? h('img', { class: 'act-icon', src: a.icon, alt: '' }) : null,
    h('div', { class: 'act-main' },
      h('button', { class: 'act-link', onclick: () => openActivity(a) }, a.name),
      h('div', { class: 'sub' }, [MOD_NAMES[a.type] || a.type, a.restricted].filter(Boolean).join(' · ')),
      a.after ? rich(a.after, true) : null),
    a.type === 'quiz' && !a.restricted ? quizHelpButton() : studyItemButton(a), completionCheck(a));
}

function quizHelpButton() {
  const hint = T('Настройка GigaChat');
  return h('button', { type: 'button', class: 'icon-btn study-item-btn', title: hint, 'aria-label': hint,
    onclick: (event) => window.openQuizAssistantSetup(event.currentTarget),
  }, h('span', { 'aria-hidden': 'true' }, '?'));
}

const studyCourse = () => ui.course.info?.fullname || cache.course?.title || '';
const studyItems = (section) => Study.sectionItems(section, T).map((item) => ({
  ...item, video: kindOf(item) === 'video',
}));
function studyItemButton(item) {
  if (!Study.eligible(item)) return null;
  const title = T('ИИ-помощник по учёбе');
  return h('button', { class: 'icon-btn study-item-btn', title, 'aria-label': title,
    onclick: () => openStudy(studyCourse(), item.name, [{ ...item, video: kindOf(item) === 'video' }]),
  }, icon('sparkles'));
}

function openStudy(course, topic, items, groups = [], initialSelection = items) {
  const dlg = $('#study');
  if (dlg.open || dlg.firstChild || !items.length) return;
  const epoch = accountEpoch;
  const trigger = document.activeElement;
  const courseId = ui.course.id;
  const title = T('ИИ-помощник по учёбе');
  const budget = isMobile ? 90000 : 260000;
  const limit = isMobile ? 200000 : 750000;
  const itemsRead = new Map();
  let run;
  let refreshAfter;
  let currentTopic = topic;
  const selected = new Set(initialSelection);
  const info = h('p', { class: 'sub', role: 'status' });
  const selection = h('p', { class: 'sub', role: 'status' });
  const feedback = h('p', { class: 'sub', role: 'status' });
  const activity = h('span', { class: 'study-activity', role: 'status', hidden: '' },
    h('span', { class: 'study-activity-icon', 'aria-hidden': 'true' }, icon('sparkles')), T('Извлечение…'));
  const preview = h('textarea', { readonly: '', rows: '8', 'aria-label': T('Предпросмотр промта') });
  const template = select(Study.templates.map(([label], i) => [i, T(label)]), 0, update);
  template.id = 'study-template';
  template.setAttribute('aria-labelledby', 'study-template-label study-template');
  const custom = h('textarea', { rows: '3', maxlength: '12000' });
  const customField = h('label', { class: 'study-field study-custom', hidden: '' }, T('Своё задание'), custom);
  const close = h('button', { class: 'icon-btn', autofocus: '', title: T('Закрыть (Esc)'),
    'aria-label': T('Закрыть (Esc)'), onclick: () => dlg.close() }, '✕');
  const button = (label, onclick, cls = 'tool-btn') => h('button', { class: cls, type: 'button', onclick }, T(label));
  const read = async (url, signal) => {
    if (signal.aborted || epoch !== accountEpoch || !dlg.open) throw new DOMException('Cancelled', 'AbortError');
    const id = crypto.randomUUID();
    const cancel = () => portal.studyCancel(id).catch(() => {});
    signal.addEventListener('abort', cancel, { once: true });
    try { return await portal.studyRead(id, url); }
    finally { signal.removeEventListener('abort', cancel); }
  };
  const extract = button('Извлечь текст', async () => {
    const active = rows.filter((row) => row.pick.checked);
    if (run || !active.length) return;
    const controller = new AbortController();
    run = controller;
    let finished = 0;
    feedback.textContent = '';
    for (const row of rows) {
      row.result = null;
      delete row.el.dataset.read;
      row.status.textContent = row.item.restricted ? T(Study.statuses.restricted) : '';
    }
    update();
    try {
      const results = await Study.collect(active.map((row) => row.item), {
        read, signal: controller.signal, budget, cache: itemsRead, translate: T,
        progress(index, status) {
          if (status !== 'reading') finished++;
          const completion = active[index].item.completion;
          if (!completion?.manual && completion?.done === false && ['ok', 'recovered', 'chapter', 'scan', 'empty'].includes(status)) refreshAfter = true;
          active[index].el.dataset.read = status;
          active[index].status.textContent = T(Study.statuses[status]);
          feedback.textContent = T('Проверено материалов: {0} из {1}', finished, active.length);
        },
      });
      if (dlg.open && run === controller) results.forEach((result, i) => { active[i].result = result; });
    } finally {
      if (run === controller) {
        run = null;
        if (dlg.open) update();
      }
    }
  }, 'btn');
  const cancel = button('Остановить извлечение', () => run?.abort());
  const copy = button('Скопировать промт', () => perform(async (text) => {
    await portal.studyCopy(text);
    feedback.textContent = T('Промт скопирован.');
  }));
  const save = button('Сохранить .txt', () => perform(async (text) => {
    if (await portal.saveData(Parse.fileName((currentTopic || title) + '.txt'), text)) {
      feedback.textContent = T('Промт сохранён.');
    }
  }));
  const chat = button('Скопировать и открыть ChatGPT', () => perform(async (text) => {
    await portal.studyCopy(text);
    feedback.textContent = T('Промт скопирован. Вставьте его в ChatGPT вручную.');
    await portal.open('https://chatgpt.com/');
  }));

  async function perform(action) {
    try { await action(preview.value); }
    catch { feedback.textContent = T('Действие не выполнено. Попробуйте ещё раз.'); }
  }

  const rows = items.map((item) => {
    const pick = h('input', { type: 'checkbox', onchange: update });
    pick.checked = selected.has(item);
    const status = h('span', { class: 'sub' }, item.restricted ? T(Study.statuses.restricted) : '');
    return { item, pick, status, el: h('label', { class: 'study-row' }, pick,
      h('span', {}, item.name, item.section ? h('span', { class: 'sub' }, item.section) : null), status) };
  });
  const choose = (subset) => {
    const picks = new Set(subset);
    for (const row of rows) row.pick.checked = picks.has(row.item);
    update();
  };
  const scope = groups.length ? select([[0, T('Весь раздел')], ...groups.map((group, i) => [i + 1, group.title])], 0, (value) => {
    const group = groups[value - 1];
    currentTopic = group?.title || topic;
    choose(group?.items || items);
  }) : null;
  if (scope) scope.id = 'study-topic';
  const all = button('Выбрать все материалы', () => choose(items));
  const none = button('Снять выбор', () => choose([]));
  const mode = select([['local', T('Создать промт')], ['giga', T('Выполнить в GigaChat')]], 'local', () => {
    feedback.textContent = '';
    update();
  });
  mode.id = 'study-mode';
  mode.setAttribute('aria-labelledby', 'study-mode-label study-mode');
  // Dialog-local only. Never persist course text or include history in a request.
  const drafts = new Map();
  const excerpts = new Map();
  let selectionKey, draftKey;
  const paste = h('textarea', { rows: '4', oninput: () => {
    excerpts.set(selectionKey, paste.value);
    update();
  } });
  let hasSource = false;
  const fallback = h('label', { class: 'study-field', hidden: '' }, T('Не удалось извлечь текст? Вставьте нужный фрагмент вручную.'), paste);
  const consent = h('input', { type: 'checkbox', onchange: review });
  const history = h('div', { class: 'study-history' });
  const sessionAnswers = h('section', { class: 'study-history', hidden: '' },
    h('p', { class: 'sub' }, T('Черновики и ответы доступны до закрытия окна. Сохраните нужные ответы в TXT.')), history);
  const meter = h('progress', { max: '24000', 'aria-label': T('Длина промта'), hidden: '' });
  const setup = button('Настройка GigaChat', () => window.openQuizAssistantSetup(setup, true));
  function rememberAnswer(prompt, text, stats) {
    const number = history.childElementCount + 1;
    const status = h('span', { class: 'sub', role: 'status' });
    const acknowledge = message => {
      status.textContent = T(message);
      if (!calm.matches) status.animate([{ opacity: 0, translate: '0 4px' }, { opacity: 1, translate: '0 0' }],
        { duration: 220, easing: 'ease-out' });
    };
    const copyAnswer = button('Скопировать ответ', () => perform(async () => {
      await portal.studyCopy(text);
      acknowledge('Ответ скопирован.');
    }));
    const saveAnswer = button('Сохранить ответ .txt', () => perform(async () => {
      if (await portal.saveData('GigaChat-' + number + '.txt', text)) acknowledge('Ответ сохранён.');
    }));
    const entry = h('details', { class: 'giga-panel study-answer', open: '' },
      h('summary', {}, T('Ответ GigaChat') + ' #' + number + ' · ' + template.textContent),
      h('div', { class: 'study-field' },
        h('div', { class: 'study-reply', tabindex: '0' }, text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part, i) =>
          i % 2 === 0 ? part : part.startsWith('**') ? h('strong', {}, part.slice(2, -2)) : h('code', {}, part.slice(1, -1)))),
        h('span', { class: 'sub' }, stats),
        h('details', {}, h('summary', {}, T('Отправленный промт')), h('pre', { class: 'giga-preview' }, prompt)),
        h('div', { class: 'study-actions' }, copyAnswer, saveAnswer, status)));
    for (const previous of history.children) previous.open = false;
    history.prepend(entry);
    sessionAnswers.hidden = false;
  }
  const report = h('p', { class: 'sub', role: 'status' });
  const remote = h('div', { class: 'giga-panel', hidden: '' },
    h('p', {}, T('Сбер получит весь текст предпросмотра. Отредактируйте его перед отправкой. Используются ваши токены. Подключение — в настройках GigaChat.')),
    h('label', { class: 'study-row' }, consent, T('Я удалил персональные и конфиденциальные данные и имею право передать этот текст Сберу.')),
    h('div', { class: 'study-actions' }, setup, report));
  let sending = false;
  const stop = button('Остановить запрос', () => {
    if (sending) portal.gigaChat('cancel').catch(() => {});
  });
  const waiting = h('span', { class: 'study-wait', role: 'status', hidden: '' },
    h('span', { 'aria-hidden': 'true' }, icon('sparkles')), T('Запрос к GigaChat…'));
  const send = button('Отправить в GigaChat', async () => {
    review();
    if (send.disabled || send.hidden) return;
    sending = true;
    consent.checked = false;
    const submitted = preview.value;
    report.textContent = '';
    review();
    const result = await portal.gigaChat('study', { prompt: submitted, confirmed: true }).catch(() => ({ error: 'network' }));
    sending = false;
    if (!dlg.open || !remote.isConnected) return;
    const stats = [
      result.error === 'privacy' ? T('Удалите контакты, ссылки на портал и данные для входа из предпросмотра.')
        : result.error ? window.gigaErrorText(result)
        : result.filtered ? T('GigaChat ограничил содержимое ответа.')
        : result.incomplete ? T('GigaChat достиг лимита длины ответа.')
        : !result.message ? T('GigaChat не вернул текст.') : '',
      Number.isInteger(result.tokens) ? T('Токенов по данным GigaChat: {0}', result.tokens) : '',
    ].filter(Boolean).join(' · ');
    report.textContent = result.message ? '' : stats;
    if (result.message) rememberAnswer(submitted, result.message, stats);
    review();
    (result.message ? sessionAnswers : remote).scrollIntoView({ block: result.message ? 'start' : 'nearest' });
  }, 'btn');

  function resetReview() {
    consent.checked = false;
    report.textContent = '';
    review();
  }

  function review() {
    const direct = mode.value === 'giga';
    const prompt = preview.value;
    const busy = !!run || sending;
    const incomplete = rows.some(row => row.pick.checked && !row.result);
    const size = Study.size(prompt);
    info.textContent = !prompt ? '' : [
      T('Примерно {0} токенов', size.tokens.toLocaleString(LOCALE)),
      direct ? T('{0} из 24 000 символов. Сократите текст, если он длиннее.', prompt.length)
        : prompt.length > limit ? T('Промт превышает лимит. Снимите выбор с части материалов.')
        : size.warning ? T('Большой промт может не поместиться в выбранном ИИ-сервисе.') : '',
    ].filter(Boolean).join(' · ');
    remote.hidden = !direct;
    remote.toggleAttribute('data-working', sending);
    setup.disabled = busy;
    meter.hidden = !direct;
    meter.value = prompt.length;
    meter.dataset.level = prompt.length > meter.max ? 'over' : prompt.length >= meter.max * 0.9 ? 'near' : 'ok';
    info.classList.toggle('study-over', direct && prompt.length > meter.max);
    preview.readOnly = !direct || busy || incomplete || !hasSource;
    mode.disabled = template.disabled = custom.disabled = paste.disabled = busy;
    extract.disabled = busy || !rows.some(row => row.pick.checked);
    if (scope) scope.disabled = busy;
    all.disabled = none.disabled = busy;
    for (const row of rows) row.pick.disabled = busy;
    copy.hidden = save.hidden = chat.hidden = direct;
    copy.disabled = save.disabled = chat.disabled = busy || !prompt || prompt.length > limit || incomplete;
    stop.hidden = !sending;
    waiting.hidden = !sending;
    send.hidden = !direct || sending;
    consent.disabled = busy || incomplete || !hasSource || !prompt.trim() || prompt.length > 24000;
    send.disabled = consent.disabled || !consent.checked;
  }
  preview.oninput = () => {
    drafts.set(draftKey, preview.value);
    resetReview();
  };

  function update() {
    const active = rows.filter((row) => row.pick.checked);
    selectionKey = rows.map(row => row.pick.checked ? '1' : '0').join('');
    const excerpt = excerpts.get(selectionKey) || '';
    if (paste.value !== excerpt) paste.value = excerpt;
    const results = active.map((row) => row.result).filter(Boolean);
    const instruction = Number(template.value) === Study.templates.length - 1 ? custom.value.trim() : T(Study.templates[template.value][1]);
    customField.hidden = Number(template.value) !== Study.templates.length - 1;
    fallback.hidden = !results.some(r => ['invalid', 'empty', 'unsupported', 'scan', 'limit', 'missing', 'recovered'].includes(r.status));
    if (!fallback.hidden && paste.value.trim()) results.push({ name: T('Вставленный текст'), text: paste.value.trim() });
    hasSource = results.some((result) => result.text) && !!instruction;
    const prompt = hasSource
      ? Study.prompt({ course, topic: currentTopic, instruction, omitTitles: mode.value === 'giga' }, results, T) : '';
    // Match the exact source and instructions, including any re-extraction changes.
    draftKey = selectionKey + ':' + template.value + ':' + prompt;
    const displayed = mode.value === 'giga' ? (drafts.get(draftKey) ?? prompt) : prompt;
    if (preview.value !== displayed) preview.value = displayed;
    selection.textContent = T('Выбрано материалов: {0} из {1}', active.length, items.length);
    extract.hidden = !!run;
    cancel.hidden = !run;
    activity.hidden = !run;
    resetReview();
  }

  custom.oninput = update;
  dlg.replaceChildren(
    h('div', { class: 'reader-bar' }, h('h2', { id: 'study-title' }, title), close),
    h('div', { class: 'study-body' },
      h('p', { class: 'sub study-context' }, [course, topic].filter(Boolean).join(' · ')),
      h('p', { class: 'sub' }, T('Текст извлекается на устройстве. Приложение составляет промт для внешнего ИИ. Портал может отметить материалы просмотренными.')),
      h('div', { class: 'study-actions' }, scope, all, none),
      selection, h('div', { class: 'study-list' }, rows.map((row) => row.el)),
      h('div', { class: 'study-actions' }, extract, activity, cancel),
      h('div', { class: 'study-field' }, h('span', { id: 'study-template-label' }, T('Шаблон задания')), template), customField,
      fallback, h('div', { class: 'study-field' }, h('span', { id: 'study-mode-label' }, T('Режим')), mode),
      h('label', { class: 'study-field' }, T('Предпросмотр промта'), preview), meter, info, feedback, remote, sessionAnswers),
    h('div', { class: 'study-actions study-footer' }, copy, save, chat, send, waiting, stop));
  const background = () => { if (isMobile && document.hidden) { run?.abort(); stop.click(); } };
  document.addEventListener('visibilitychange', background);
  dlg.addEventListener('close', async () => {
    const previous = run;
    run = null;
    previous?.abort();
    stop.click();
    itemsRead.clear();
    document.removeEventListener('visibilitychange', background);
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    // Keep the content through the exit, with a bound for throttled or hidden windows.
    const animations = dlg.getAnimations();
    if (animations.length) {
      await Promise.race([
        Promise.allSettled(animations.map((animation) => animation.finished)),
        new Promise((resolve) => setTimeout(resolve, 300)),
      ]);
    }
    dlg.replaceChildren();
    if (epoch === accountEpoch && refreshAfter && current === 'course' && ui.course.id === courseId) refreshCourse();
  }, { once: true });
  update();
  dlg.showModal();
}

function contentTab(c) {
  if (!c.sections.length) return msg(T('В курсе пока нет материалов'));
  return stagger(h('div', { class: 'sections' }, c.sections.map((s) => {
    const t = tally(s.activities);
    const closed = ui.course.closed;
    const det = h('details', { class: 'card section', open: closed.has(s.id) ? null : '' },
      h('summary', {}, h('span', { class: 'sec-name' }, s.name || T('Без названия')),
        t.total ? h('span', { class: 'pill' + (t.done === t.total ? ' ok' : '') }, `${t.done}/${t.total}`) : null));
    function fill() {
      if (det.querySelector('.acts')) return;
      const materials = studyItems(s);
      det.append(...clean([
        s.summary ? rich(s.summary, true) : null,
        materials.length ? h('div', { class: 'study-section-action' }, h('button', { class: 'chip-btn study-chip',
          onclick: () => openStudy(studyCourse(), s.name, materials, Study.topics(materials)),
        }, icon('sparkles'), h('span', {}, T('ИИ-помощник по учёбе')))) : null,
        h('div', { class: 'acts' }, s.activities.map(activityRow))
      ]));
    }
    if (det.open || ui.course.q) fill();
    else det.addEventListener('materialize', fill, { once: true });
    det.addEventListener('toggle', () => {
      if (!det.isConnected) return;
      if (det.open) { closed.delete(s.id); fill(); }
      else closed.add(s.id);
    });
    return det;
  })));
}

function materialsTab(c) {
  const items = c.sections.flatMap((s) => s.activities.map((a) => ({ a, kind: a.type === 'book' ? 'page' : kindOf(a), sec: s.name }))).filter((x) => x.kind);
  if (!items.length) return msg(T('Файлов и страниц в курсе нет'));
  // A locked item (Ограничено) has no completion mark, but it isn't viewed either: it counts as not viewed.
  const tracked = items.some((x) => x.a.completion);
  const left = (x) => !x.a.completion?.done;
  // Above the groups, not in the toolbar: there it squeezed the course title.
  const filter = tracked ? seg([['all', T('Все')], ['todo', T('Не просмотрено')]], ui.course.todo ? 'todo' : 'all',
    (k) => { ui.course.todo = k === 'todo'; swap(views.course.render(c), true); }) : null;
  if (filter) requestAnimationFrame(() => slide(filter));
  const bar = filter && h('div', { class: 'mat-filter' }, filter);
  if (ui.course.todo && !items.some(left)) return [bar, msg(T('Всё просмотрено'))];
  return [bar, stagger(h('div', { class: 'mat-groups' }, KINDS.map(([kind, label]) => {
    const all = items.filter((x) => x.kind === kind);
    const group = ui.course.todo ? all.filter(left) : all;
    if (!group.length) return null;
    const done = all.length - all.filter(left).length;
    return h('section', { class: 'mat-group' },
      h('h4', {}, label, h('span', { class: 'n' }, tracked ? `${done}/${all.length}` : String(all.length))),
      h('div', { class: 'mat-grid' }, group.map(({ a, sec }) => {
        const opener = h('button', { class: 'card mat lift' + (a.url ? '' : ' locked'), onclick: () => openActivity(a), oncontextmenu: itemMenu(a) },
          a.icon ? h('img', { src: a.icon, alt: '' }) : icon('courses'),
          h('div', { class: 'main' }, h('div', { class: 't' }, a.name), h('div', { class: 'sub' }, a.url ? sec : `${T('Закрыто')} · ${sec}`)),
          !a.url ? h('span', { class: 'mat-lock', title: T('Материал пока закрыт') }, icon('lock'))
            : a.completion?.done ? h('span', { class: 'mat-done', title: T('Просмотрено') }, icon('check')) : null);
        const assistant = studyItemButton(a);
        const row = assistant ? h('div', { class: 'study-material-row' }, opener, assistant) : opener;
        row.dataset.name = a.name.toLowerCase();
        row.hidden = !matches(a.name, ui.course.q);
        return row;
      })));
  })))];
}

// /user/index.php participants table: name (+profile link, picture) | roles | groups | last access.
function parsePeople(doc) {
  return [...doc.querySelectorAll('table tbody tr:not(.emptyrow)')].filter((tr) => tr.cells.length >= 4).map((tr) => {
    const a = tr.cells[0].querySelector('a');
    const img = tr.cells[0].querySelector('img');
    return {
      id: Number(a && new URL(abs(a)).searchParams.get('id')),
      name: tr.cells[0].textContent.trim(),
      picture: img && !img.classList.contains('defaultuserpic') ? img.getAttribute('src') : null,
      roles: tr.cells[1].textContent.trim(),
      groups: tr.cells[2].textContent.trim(),
      last: tr.cells[3].textContent.trim(),
    };
  }).filter((p) => p.id);
}

// Small menu at the pointer (right click, or long press on a phone). items: [label, icon, run, danger].
function ctxMenu(e, items) {
  const old = document.getElementById('ctx');
  if (old?.matches(':popover-open')) old.hidePopover();
  old?.remove();
  const menu = h('div', { id: 'ctx', popover: 'auto', role: 'menu', onkeydown: (ev) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (!step) return;
    ev.preventDefault();
    const all = [...menu.children];
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
  } }, items.map(([label, ic, run, danger]) =>
    h('button', { role: 'menuitem', class: danger ? 'danger' : null, onclick: () => { menu.hidePopover(); run(); } }, ic ? icon(ic) : h('span', { class: 'i' }), label)));
  ([...document.querySelectorAll('dialog[open]')].at(-1) || document.body).append(menu); // outside an open dialog it can't be clicked
  const anchor = e.anchor;
  if (anchor) anchor.popoverTargetElement = menu;
  menu.showPopover();
  // Popovers live in the top layer, outside the page's padded content box.
  const bounds = () => {
    const body = getComputedStyle(document.body);
    return {
      left: parseFloat(body.paddingLeft), top: parseFloat(body.paddingTop),
      right: innerWidth - parseFloat(body.paddingRight), bottom: innerHeight - parseFloat(body.paddingBottom),
    };
  };
  if (anchor) {
    anchor.setAttribute('aria-expanded', 'true');
    const tracking = new AbortController();
    const position = (event) => {
      if (!menu.matches(':popover-open')) return tracking.abort();
      const scroller = event?.target;
      if (scroller instanceof Element && !scroller.contains(anchor)) return;
      const rect = anchor.getBoundingClientRect();
      const clip = scroller instanceof Element ? scroller.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      if (rect.bottom <= clip.top || rect.top >= clip.bottom) return menu.hidePopover();
      const safe = bounds();
      menu.style.minWidth = `${Math.min(rect.width, safe.right - safe.left - 16)}px`;
      menu.style.maxWidth = `${safe.right - safe.left - 16}px`;
      const above = rect.top - safe.top - 12;
      const below = safe.bottom - rect.bottom - 12;
      const opensBelow = menu.scrollHeight + 2 <= below || below >= above;
      menu.style.maxHeight = `${Math.max(0, Math.min(340, opensBelow ? below : above))}px`;
      menu.style.left = `${Math.max(safe.left + 8, Math.min(rect.left, safe.right - menu.offsetWidth - 8))}px`;
      menu.style.top = `${opensBelow ? rect.bottom + 4 : rect.top - menu.offsetHeight - 4}px`;
      menu.style.transformOrigin = opensBelow ? 'top left' : 'bottom left';
    };
    window.addEventListener('scroll', position, { capture: true, signal: tracking.signal });
    window.addEventListener('resize', position, { signal: tracking.signal });
    menu.addEventListener('beforetoggle', (event) => {
      if (event.newState === 'closed') {
        tracking.abort();
        anchor.setAttribute('aria-expanded', 'false');
        if (anchor.popoverTargetElement === menu) anchor.popoverTargetElement = null;
      }
    });
    position();
  } else {
    const safe = bounds();
    const left = Math.max(safe.left + 8, Math.min(e.clientX, safe.right - menu.offsetWidth - 8));
    const top = Math.max(safe.top + 8, Math.min(e.clientY, safe.bottom - menu.offsetHeight - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.transformOrigin = `${e.clientX - left}px ${e.clientY - top}px`; // opens out of the pointer
  }
  menu.addEventListener('toggle', (ev) => { if (ev.newState === 'closed') setTimeout(() => menu.remove(), 200); });
  menu.children[Math.max(items.findIndex(([, ic]) => ic === 'check'), 0)]?.focus();
}


// Новый диалог: find a person on the portal, then open (or draft) the chat with them.
// Group chats can't be started here: Moodle 3.7 only makes them from course groups.
async function newChat(uid) {
  const input = h('input', { class: 'box-input', type: 'search', placeholder: T('Имя или фамилия'), 'aria-label': T('Имя или фамилия'),
    onkeydown: (e) => { if (e.key === 'Enter') e.preventDefault(); } }); // nothing to confirm until a person is picked
  const list = h('div', { class: 'people-pick' });
  const fillList = (...nodes) => morph($('#confirm'), () => list.replaceChildren(...nodes));
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { fillList(); return; }
    timer = setTimeout(async () => {
      fillList(h('div', { class: 'sub' }, T('Поиск…')));
      try {
        const r = await pajax('core_message_message_search_users', { userid: uid, search: q, limitfrom: 0, limitnum: 20 });
        if (input.value.trim() !== q) return;
        const people = [...r.contacts, ...r.noncontacts].filter((p) => p.id !== uid);
        fillList(...(people.length ? people.map((p) => h('button', { type: 'button', class: 'inbox-item conv', onclick: () => {
          $('#confirm').close('cancel');
          writeTo(p.id, p.fullname, p.profileimageurlsmall);
        } }, avatarOf(p, p.fullname), h('div', { class: 'main' }, h('div', { class: 't' }, p.fullname))))
          : [h('div', { class: 'sub' }, T('Никого не нашлось'))]));
      } catch (e) { fillList(h('div', { class: 'send-err' }, errText(e))); }
    }, 300);
  });
  setTimeout(() => input.focus(), 50);
  const ok = $('#confirm-ok');
  ok.hidden = true;
  await formBox(T('Новый диалог'), [input, list, h('p', { class: 'sub' }, T('Групповые беседы на портале создаются только из групп курса.'))]);
  setTimeout(() => { ok.hidden = false; }, 300); // after the close animation
}

// Opens the chat with that person in Сообщения; without one yet, a draft chat there.
async function writeTo(userid, name, picture) {
  try {
    const conv = await pajax('core_message_get_conversation_between_users',
      { userid: await myId(), otheruserid: userid, includecontactrequests: false, includeprivacyinfo: false });
    ui.chat.open = conv.id;
    ui.chat.draft = null;
    const ids = chatState(myUserid).archive.ids;
    if (ids.includes(conv.id)) setChat(myUserid, 'archive', { ids: ids.filter((x) => x !== conv.id) }); // writing brings it back
    if (cache.messages && !cache.messages.conversations.some((c) => c.id === conv.id)) cache.messages.conversations.unshift(conv); // listed at once
  } catch {
    ui.chat.draft = { id: 'draft', type: 1, draft: true, messages: [], members: [{ id: userid, fullname: name, profileimageurlsmall: picture, canmessage: true }] };
    ui.chat.open = 'draft';
  }
  ui.chat.box = 'inbox';
  ui.chat.focus = true; // phones open the chat itself, not the list
  if (current === 'messages' && cache.messages) { paint('messages', true); chatLive?.refresh(); } else show('messages', true);
}

function peopleTab(c) {
  if (!c.people) {
    pget(`/user/index.php?id=${ui.course.id}&perpage=5000`)
      .then((t) => { c.people = parsePeople(html(t)); })
      .catch((e) => { c.people = { error: e }; })
      .then(() => { if (current === 'course' && ui.course.tab === 'people' && cache.course === c) swap(views.course.render(c), true); });
    return skeleton('rows');
  }
  if (c.people.error) return errorBox(c.people.error, () => { delete c.people; swap(views.course.render(c), true); });
  const teacher = (p) => /преподав|учител|teacher|ассистент|менеджер/i.test(p.roles);
  const row = (p) => h('div', { class: 'card row person', 'data-name': p.name.toLowerCase(), hidden: !matches(p.name, ui.course.q) },
    avatarOf({ profileimageurlsmall: p.picture }, p.name),
    h('div', { class: 'main' }, h('div', {}, p.name),
      h('div', { class: 'sub' }, [p.roles, p.groups, p.last && T('в курсе: {0}', p.last.toLowerCase())].filter(Boolean).join(' · '))),
    p.id !== myUserid ? h('button', { class: 'more', onclick: () => writeTo(p.id, p.name, p.picture) }, T('Написать')) : null);
  const teachers = c.people.filter(teacher);
  const students = c.people.filter((p) => !teacher(p));
  return stagger(h('div', { class: 'list' },
    teachers.length ? [h('h4', {}, T('Преподаватели · {0}', teachers.length)), teachers.map(row)] : null,
    students.length ? [h('h4', {}, T('Студенты · {0}', students.length)), students.map(row)] : null));
}

const tally = (acts) => {
  const tracked = acts.filter((a) => a.completion);
  return { done: tracked.filter((a) => a.completion.done).length, total: tracked.length };
};

Object.assign(views, {
  course: {
    title: () => ui.course.info?.fullname || T('Курс'),
    hidden: true,      // not a sidebar tab; opened from Курсы
    parent: 'courses', // sidebar highlight
    sk: 'rows',
    load: async (reads = liveReads) => parseCourse(html(await reads.get(`/course/view.php?id=${ui.course.id}`))),
    tools: (c) => [
      h('button', { class: 'tool-btn', onclick: () => show('courses') }, T('← Курсы')),
      seg([['content', T('Содержание')], ['materials', T('Материалы')], ['people', T('Участники')]], ui.course.tab,
        (k) => { ui.course.tab = k; swap(views.course.render(c), true); }),
      search(T('Поиск'), ui.course),
      h('button', { class: 'icon-btn', title: T('Открыть на портале'), onclick: () => portal.open(`${BASE}/course/view.php?id=${ui.course.id}`) }, icon('external')),
    ],
    render(c) {
      const info = ui.course.info || {};
      const all = tally(c.sections.flatMap((s) => s.activities));
      const materials = c.sections.flatMap((section) => studyItems(section).map((item) => ({ ...item, section: section.name })));
      return [
        h('div', { class: 'card course-hero' },
          info.courseimage ? h('div', { class: 'img', style: `background-image:url("${info.courseimage}")` }) : null,
          h('div', { class: 'body' },
            h('div', { class: 'cat' }, info.coursecategory || c.title),
            all.total ? [
              h('div', { class: 'bar' }, h('i', { style: `width:${(all.done / all.total) * 100}%` })),
              h('div', { class: 'pct' }, T('Выполнено {0} из {1}', all.done, all.total)),
            ] : h('div', { class: 'pct' }, T('Отслеживание выполнения не включено')),
            h('div', { class: 'hero-actions' },
              info.id ? favButton(info) : null,
              materials.length && ui.course.tab !== 'people' ? h('button', { class: 'chip-btn study-chip',
                onclick: () => openStudy(studyCourse(), T('Выбранные материалы'), materials, [], []),
              }, icon('sparkles'), h('span', {}, T('ИИ-помощник по учёбе'))) : null,
              h('button', { class: 'chip-btn', onclick: () => portal.open(`${BASE}/grade/report/user/index.php?id=${ui.course.id}`) }, T('Оценки по курсу'))))),
        { content: contentTab, materials: materialsTab, people: peopleTab }[ui.course.tab](c),
      ];
    },
  },
});

// ---- calendar ----

const DAY_MS = 86400000;
const mondayOf = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const monthKey = (y, m) => `${y}-${m}`;

async function loadMonth(y, m, reads = liveReads) {
  const d = await reads.ajax('core_calendar_get_calendar_monthly_view', { year: y, month: m + 1, courseid: 1, includenavigation: false, mini: false });
  return d.weeks.flatMap((w) => w.days).flatMap((day) => day.events);
}

// Pairs for a date: the two loaded weeks are exact; later weeks repeat the I/II pattern
// (even week offset = current week's layout, odd = next week's) and are marked as a guess.
// ponytail: the guess ignores holidays and semester end; only shown up to 8 weeks ahead.
function pairsOn(date, weeks) {
  const key = date.toDateString();
  for (const w of Object.values(weeks)) {
    const day = w.days.find((d) => d.date.toDateString() === key);
    if (day) return { pairs: day.pairs, guess: false };
  }
  const cur = weeks.current?.days[0]?.date;
  if (!cur || date < new Date().setHours(0, 0, 0, 0)) return { pairs: [], guess: false };
  const offset = Math.round((mondayOf(date) - mondayOf(cur)) / (7 * DAY_MS));
  // An empty next week usually means the portal hasn't published it yet: say so instead of "no classes".
  const unknown = offset % 2 === 1 && offset <= 8 && !weeks.next?.days.length;
  if (offset < 2 || offset > 8) return { pairs: [], guess: false, unknown };
  const template = offset % 2 ? weeks.next : weeks.current;
  const day = template?.days.find((d) => d.date.getDay() === date.getDay());
  return { pairs: day?.pairs || [], guess: true, unknown };
}

const isDeadline = (e) => e.isactionevent || /due|close/.test(e.eventtype);

Object.assign(views, {
  calendar: {
    title: T('Календарь'),
    sk: 'grid',
    // The portal's first calendar request in a session can take minutes (it builds its cache; later
    // ones take ~0.2 s). So the grid doesn't wait for it: classes show at once, the last saved events
    // stay visible, and fresh events are painted in silently when they arrive.
    async load(reads = liveReads) {
      const key = monthKey(ui.cal.y, ui.cal.m);
      const month = loadMonth(ui.cal.y, ui.cal.m, reads);
      month.catch(() => {}); // schedule loading can fail or be superseded first
      const reuse = cache.schedule && (reads.disk || !previews.has(cache.schedule));
      const my = reuse ? { weeks: cache.schedule } : await loadMy(reads);
      if (!reuse) warmView('schedule', my.weeks, reads);
      const d = { weeks: my.weeks, months: {} };
      const settled = await Promise.race([month.then((ev) => { d.months[key] = ev; return true; }), new Promise((r) => setTimeout(r, 1500, false))]);
      if (settled) return d;
      d.months[key] = cache.calendar?.months?.[key] || []; // keep what was on screen
      d.loading = true;
      previews.add(d); // retry if the pending month is superseded by navigation
      month.then((ev) => {
        d.months[key] = ev;
        if (!reads.disk) previews.delete(d);
      }, () => {}).finally(() => {
        d.loading = false;
        if (current === 'calendar' && cache.calendar === d) paint('calendar', 'silent');
      });
      return d;
    },
    tools(d) {
      const go = async (delta) => {
        const run = navigation;
        const t = delta == null ? new Date() : new Date(ui.cal.y, ui.cal.m + delta, 1);
        ui.cal.y = t.getFullYear();
        ui.cal.m = t.getMonth();
        if (delta == null) ui.cal.sel = new Date().toDateString();
        const key = monthKey(ui.cal.y, ui.cal.m);
        if (!d.months[key]) {
          $('#refresh').classList.add('spin');
          try {
            d.months[key] = await loadMonth(ui.cal.y, ui.cal.m); // falls back to a saved copy offline
          } catch {
            d.months[key] = []; // offline and never opened: show the grid with classes only
            if (run === navigation) offline();
          } finally {
            if (run === navigation) $('#refresh').classList.remove('spin');
          }
        }
        if (run !== navigation || cache.calendar !== d) return;
        $('#content').dataset.dir = delta > 0 ? 'next' : 'prev'; // grid slides in from that side
        paint('calendar');
        setTimeout(() => delete $('#content').dataset.dir, 500);
      };
      return [
        d.loading ? h('span', { class: 'pill loading-pill' }, T('Загрузка событий…')) : null,
        seg([['all', T('Всё')], ['pairs', T('Занятия')], ['events', T('События')]], ui.cal.show,
          (k) => {
            // No rebuild: chips fade via CSS on [data-show]; only the day panel refreshes, quietly.
            ui.cal.show = k;
            $('#content').classList.add('quiet');
            const split = $('#content .cal-split');
            if (split) split.dataset.show = k;
            $('#content .cal-cell.sel')?.click();
          }),
        h('div', { class: 'month-nav' },
          h('button', { class: 'icon-btn', title: T('Предыдущий месяц'), onclick: () => go(-1) }, '‹'),
          h('span', { class: 'month-name' }, `${cap(new Date(ui.cal.y, ui.cal.m).toLocaleDateString(LOCALE, { month: 'long' }))} ${ui.cal.y}`),
          h('button', { class: 'icon-btn', title: T('Следующий месяц'), onclick: () => go(1) }, '›')),
        h('button', { class: 'tool-btn', onclick: () => go(null) }, T('Сегодня')),
        h('button', { class: 'icon-btn', title: T('Экспорт в iCal (на портале)'), onclick: () => portal.open(`${BASE}/calendar/export.php`) }, icon('external')),
      ];
    },
    render(d) {
      const events = d.months[monthKey(ui.cal.y, ui.cal.m)] || [];
      const byDay = {};
      for (const e of events) (byDay[new Date(e.timestart * 1000).toDateString()] ||= []).push(e);
      const todayKey = new Date().toDateString();

      const panel = h('div', { class: 'card reader day-panel' });
      const select = (date, cell) => {
        const showPairs = ui.cal.show !== 'events'; // read now: the filter can change without a re-render
        const showEvents = ui.cal.show !== 'pairs';
        ui.cal.sel = date.toDateString();
        cell.parentNode.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
        cell.classList.add('sel');
        const { pairs, guess, unknown } = pairsOn(date, d.weeks);
        const evs = byDay[date.toDateString()] || [];
        const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
        panel.replaceChildren(...clean([
          h('div', { class: 'reader-head' },
            h('h2', {}, date.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })),
            h('div', { class: 'sub' }, [pairs.length ? `${pairs.length} ${plural(pairs.length, 'пара|пары|пар')}` : unknown ? T('Расписания на портале пока нет') : T('Пар нет'),
              evs.length ? `${evs.length} ${plural(evs.length, 'событие|события|событий')}` : null].filter(Boolean).join(' · '))),
          showEvents && evs.length ? [h('h4', { class: 'panel-h' }, T('События')), evs.map((e) =>
            h('button', { class: 'mini', onclick: () => portal.open(e.url || e.viewurl) },
              h('span', { class: 'dot' + (isDeadline(e) ? ' deadline' : '') }),
              h('div', { class: 'main' }, h('div', { class: 't' }, e.name),
                h('div', { class: 'sub' }, [hhmm(new Date(e.timestart * 1000)), e.course?.fullname].filter(Boolean).join(' · ')))))] : null,
          showPairs && pairs.length ? [h('h4', { class: 'panel-h' }, T('Занятия'),
            guess ? h('span', { class: 'pill', title: T('Расписание на портале есть только на 2 недели вперёд') }, T('по чередованию I/II')) : null),
          h('div', { class: guess ? 'guess' : '' }, pairs.map((p) => pairRow(p, date.toDateString() === todayKey, nowMin)))] : null,
          (!showEvents || !evs.length) && (!showPairs || !pairs.length) ? h('div', { class: 'empty' }, T('Ничего не запланировано')) : null]));
      };

      const first = new Date(ui.cal.y, ui.cal.m, 1);
      const start = mondayOf(first);
      const last = new Date(ui.cal.y, ui.cal.m + 1, 0);
      const weeksShown = Math.round((mondayOf(last) - start) / (7 * DAY_MS)) + 1; // Monday before the 1st .. Sunday after the last
      const cells = [];
      let selCell;
      let selDate;
      for (let i = 0; i < weeksShown * 7; i++) {
        const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        const key = date.toDateString();
        const evs = byDay[key] || [];
        const { pairs, guess } = pairsOn(date, d.weeks);
        const cell = h('button', {
          class: 'cal-cell' + (date.getMonth() !== ui.cal.m ? ' out' : '') + (key === todayKey ? ' today' : '')
            + (date.getDay() % 6 === 0 ? ' weekend' : ''),
          onclick: () => select(date, cell),
        },
        h('span', { class: 'cal-num' }, date.getDate()),
        pairs.length ? h('span', { class: 'cal-pairs' + (guess ? ' guess' : '') }, `${pairs.length} ${plural(pairs.length, 'пара|пары|пар')}`) : null,
        evs.slice(0, 2).map((e) => h('span', { class: 'cal-ev' + (isDeadline(e) ? ' deadline' : '') }, e.name)),
        evs.length > 2 ? h('span', { class: 'cal-more' }, T('ещё {0}', evs.length - 2)) : null);
        if (key === ui.cal.sel || (!selCell && key === todayKey)) { selCell = cell; selDate = date; }
        cells.push(cell);
      }
      if (!selCell) { selCell = cells[(first.getDay() + 6) % 7]; selDate = first; }
      requestAnimationFrame(() => select(selDate, selCell));

      return h('div', { class: 'split cal-split', 'data-show': ui.cal.show },
        h('div', { class: 'card cal' },
          h('div', { class: 'cal-head' }, [...Array(7)].map((_, i) => h('span', {}, cap(new Date(2024, 0, 1 + i).toLocaleDateString(LOCALE, { weekday: 'short' }))))), // 2024-01-01 is a Monday
          h('div', { class: 'cal-grid' }, cells)),
        panel);
    },
  },
});

// Noun form for a count in the current language. forms = Russian 'one|few|many', translated as a
// whole (English entry is 'one|other').
function plural(n, forms) {
  const f = T(forms).split('|');
  if (LANG === 'en') return f[n === 1 ? 0 : 1];
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return f[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return f[1];
  return f[2];
}

// Initials first; the picture covers them once loaded (Moodle's default picture is a theme image: initials only).
function avatarOf(member, name) {
  const [a = '', b = ''] = name.split(/\s+/);
  const el = h('span', { class: 'avatar' }, (b[0] || '') + (a[0] || ''));
  const url = member?.profileimageurlsmall;
  if (url && !url.includes('/theme/image.php')) loadImg(url).then((src) => el.append(h('img', { alt: '', src })), () => {});
  return el;
}

// ---- services: справки, вопрос, личные файлы, библиотеки ----

// Styled yes/no dialog for anything that changes data on the portal. Resolves true/false.
function confirmBox(title, text, okLabel = T('Подтвердить')) {
  const dlg = $('#confirm');
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  $('#confirm-ok').textContent = okLabel;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true }));
}

// #confirm with extra content (fields, details, action buttons) under the title. Resolves to the value the
// dialog closed with: 'ok' for the main button, 'cancel', or whatever an extra button passed to close().
async function formBox(title, nodes, okLabel) {
  const dlg = $('#confirm');
  const extra = h('div', { class: 'confirm-extra' }, nodes);
  $('#confirm-text').after(extra);
  const cancel = $('#confirm [value=cancel]');
  cancel.autofocus = true; // not the text field: on a phone that would pop up the keyboard just to read details
  await confirmBox(title, '', okLabel);
  cancel.autofocus = false;
  setTimeout(() => extra.remove(), 300); // after the close animation
  return dlg.returnValue;
}
// A text field for formBox; Enter confirms (the form's first button is Cancel, so it can't submit by itself).
const boxInput = (value, label) => h('input', { class: 'box-input', value, 'aria-label': label, onkeydown: (e) => {
  if (e.key === 'Enter') { e.preventDefault(); $('#confirm').close('ok'); }
} });

const fmtSize = (b) => (b == null ? '' : b < 1024 ? T('{0} Б', b) : b < 1048576 ? T('{0} КБ', (b / 1024).toFixed(0)) : T('{0} МБ', (b / 1048576).toFixed(1).replace('.', ',')));
const formFields = (form) => Object.fromEntries([...form.querySelectorAll('input[type=hidden]')].filter((i) => i.name !== 'sesskey').map((i) => [i.name, i.value]));

// /CDO/inquiry/index.php: certificate types (select form_type) and my orders table.
function parseInquiry(doc) {
  return {
    types: [...doc.querySelector('select[name=form_type]')?.options || []].filter((o) => o.value !== '0').map((o) => [o.value, o.textContent.trim()]),
    orders: [...doc.querySelectorAll('[role=main] table tbody tr')].filter((tr) => tr.cells.length >= 4).map((tr) => {
      const c = (i) => tr.cells[i].textContent.replace(/\s+/g, ' ').trim();
      return { type: c(0), status: c(1), term: c(2), info: c(3) };
    }),
  };
}

// Step 2 of ordering: the portal's request form for one type (hidden ids + a few fields).
async function inquiryForm(type) {
  const doc = html(await pget(`/CDO/inquiry/index.php?sesskey=${mySesskey}&_qf__set_inquiry_form=1&form_type=${type}&submitbutton=1`));
  const form = [...doc.querySelectorAll('form')].find((f) => f.querySelector('[name=_qf__request_form]'));
  if (!form) throw new Error(T('Портал не вернул форму заказа'));
  const label = (el) => form.querySelector(`label[for="${el.id}"]`)?.textContent.trim() || el.name;
  return {
    hidden: formFields(form),
    submit: form.querySelector('[type=submit]')?.value || 'Заказать', // sent to the portal: stays Russian
    fields: [...form.querySelectorAll('input[type=text], textarea, select')].map((el) => ({
      name: el.name, label: label(el), value: el.value,
      options: el.tagName === 'SELECT' ? [...el.options].map((o) => [o.value, o.textContent.trim()]) : null,
    })),
  };
}

// "Полезные ссылки" block on /my/: library SSO links (signed per page load) and portal services.
const NATIVE = /Успеваемость|задолженност|Учебный план|Заказ справок|Мои уведомления|Задать вопрос|open the list/i;
function parseServiceLinks(doc) {
  return [...doc.querySelectorAll('[data-block=buttons] a')]
    .map((a) => ({ title: a.textContent.replace(/\s+/g, ' ').trim(), url: abs(a) }))
    .filter((l) => l.title && l.url && !l.url.includes('#') && !NATIVE.test(l.title));
}

const EXTRA_SERVICES = [
  [T('Курсы по выбору'), '/blocks/elective_courses/list_elective_courses.php'],
  [T('Открытые онлайн-курсы'), '/blocks/online_eduv2/list_open_courses.php'],
  [T('Портфолио'), '/blocks/exaport/view_items.php'],
  [T('Техподдержка'), 'https://support.ulsu.ru/open.php'],
];

Object.assign(views, {
  services: {
    title: T('Сервисы'),
    sk: 'rows',
    async load(reads = liveReads) {
      const [inq, qz, my] = await Promise.all([reads.get('/CDO/inquiry/index.php'), reads.get('/CDO/questionizer.php'), reads.get('/my/')]);
      const qdoc = html(qz);
      mySesskey = my.match(/"sesskey":"(\w+)"/)?.[1] || mySesskey;
      return {
        ...parseInquiry(html(inq)),
        categories: [...qdoc.querySelector('select[name=faculty]')?.options || []].map((o) => [o.value, o.textContent.trim()]),
        links: (() => {
          const links = parseServiceLinks(html(my));
          if (!reads.disk && !reads.at) signed = { at: Date.now(), list: links, pending: null }; // freshly signed
          return links;
        })(),
      };
    },
    tools: (d) => seg([['orders', T('Справки')], ['question', T('Вопрос')], ['files', T('Личные файлы')], ['links', T('Библиотеки и сервисы')]], ui.svc.tab,
      (k) => { ui.svc.tab = k; swap(views.services.render(d), true); }),
    render(d) {
      return { orders: ordersTab, question: questionTab, files: filesTab, links: linksTab }[ui.svc.tab](d);
    },
  },
});

function ordersTab(d) {
  const order = h('div', { class: 'card pane form-card' });
  const step1 = () => {
    let type = d.types[0]?.[0];
    order.replaceChildren(
      h('div', { class: 'pane-head' }, icon('plan'), h('h3', {}, T('Заказать справку'))),
      h('label', { class: 'field' }, h('span', {}, T('Вид справки')),
        select(d.types, type, (v) => { type = v; })),
      h('button', { class: 'btn', onclick: () => step2(type, d.types.find(([v]) => v === type)?.[1]) }, T('Далее')));
  };
  const step2 = async (type, typeName) => {
    order.replaceChildren(msg(T('Загрузка формы…')));
    let f;
    try { f = await inquiryForm(type); } catch (e) { order.replaceChildren(errorBox(e, step1)); return; }
    const inputs = f.fields.map((x) => (x.options
      ? select(x.options, x.value, () => {})
      : h('input', { type: 'text', value: x.value || (/Телефон/i.test(x.name) ? profileData?.fields.find(([k]) => /Телефон/.test(k))?.[1] || '' : '') })));
    order.replaceChildren(
      h('div', { class: 'pane-head' }, icon('plan'), h('h3', {}, typeName)),
      f.fields.map((x, i) => h('label', { class: 'field' }, h('span', {}, T(x.label)), inputs[i])),
      h('div', { class: 'form-actions' },
        h('button', { class: 'tool-btn', onclick: step1 }, T('Назад')),
        h('button', { class: 'btn', onclick: async (e) => {
          if (!await confirmBox(T('Заказать справку?'), T('«{0}» будет заказана в деканате. Отменить заказ из приложения нельзя.', typeName), T('Заказать'))) return;
          e.currentTarget.disabled = true;
          const values = Object.fromEntries(f.fields.map((x, i) => [x.name, inputs[i].value]));
          try {
            await portal.post('/CDO/inquiry/index.php', { ...f.hidden, ...values, submitbutton: f.submit });
            ui.svc.flash = T('Заявка отправлена: {0}', typeName);
            show('services', true);
          } catch (err) {
            order.append(h('div', { class: 'send-err' }, T('Не отправлено: {0}', errText(err))));
            e.currentTarget.disabled = false;
          }
        } }, T('Заказать'))));
  };
  step1();
  const flash = ui.svc.flash;
  ui.svc.flash = null;
  return stagger(h('div', { class: 'svc' },
    flash ? h('div', { class: 'flash' }, icon('check'), flash) : null,
    h('div', { class: 'card pane' },
      h('div', { class: 'pane-head' }, icon('wallet'), h('h3', {}, T('Мои заявки'))),
      d.orders.length ? d.orders.map((o) => h('div', { class: 'order' },
        h('div', { class: 'main' }, h('div', {}, o.type), h('div', { class: 'sub' }, [o.term, o.info].filter(Boolean).join(' · '))),
        h('span', { class: 'pill' + (/забрать|готов/i.test(o.status) ? ' ok' : '') }, o.status)))
        : h('div', { class: 'empty' }, T('Заявок пока нет'))),
    order));
}

function questionTab(d) {
  const email = profileData?.fields.find(([k]) => /mail/i.test(k))?.[1] || '';
  const cat = select(d.categories, d.categories[0]?.[0], () => {});
  const subject = h('input', { type: 'text', placeholder: T('Коротко о чём вопрос') });
  const message = h('textarea', { rows: 6, placeholder: T('Опишите вопрос') });
  const reply = h('input', { type: 'text', value: email });
  const status = h('div', { class: 'send-err' });
  return stagger(h('div', { class: 'svc' }, h('div', { class: 'card pane form-card' },
    h('div', { class: 'pane-head' }, icon('chat'), h('h3', {}, T('Задать вопрос университету'))),
    h('label', { class: 'field' }, h('span', {}, T('Тема обращения')), cat),
    h('label', { class: 'field' }, h('span', {}, T('Заголовок')), subject),
    h('label', { class: 'field' }, h('span', {}, T('Вопрос')), message),
    h('label', { class: 'field' }, h('span', {}, T('Email для ответа')), reply),
    status,
    h('div', { class: 'form-actions' }, h('button', { class: 'btn', onclick: async (e) => {
      if (!subject.value.trim() || !message.value.trim()) { status.textContent = T('Заполните тему и вопрос'); return; }
      if (!await confirmBox(T('Отправить вопрос?'), T('Вопрос уйдёт в университет от вашего имени.'), T('Отправить'))) return;
      const btn = e.currentTarget;
      btn.disabled = true;
      status.textContent = '';
      try {
        // The portal's own form sends this as a GET to /CDO/lib.php (API=sendQ); "live" = never cached.
        const answer = await portal.get(`/CDO/lib.php?${new URLSearchParams({
          API: 'sendQ', subject: subject.value.trim(), message: message.value.trim(), reply_type: reply.value.trim(), message_type: cat.value,
        })}`, 'live');
        if (!answer.trim()) throw new Error(T('портал не подтвердил отправку'));
        subject.value = '';
        message.value = '';
        status.replaceWith(h('div', { class: 'flash' }, icon('check'), T('Вопрос отправлен')));
      } catch (err) {
        status.textContent = T('Не отправлено: {0}', errText(err));
      } finally {
        btn.disabled = false;
      }
    } }, T('Отправить'))))));
}

// Personal files live in a Moodle draft area: list/delete via draftfiles_ajax.php, upload via
// repository_ajax.php, then saving the /user/files.php form commits the draft.
async function loadFiles() {
  const t = await pget('/user/files.php');
  const cfg = JSON.parse(t.match(/M\.form_filemanager\.init\(Y,\s*(\{.*?\})\);/s)?.[1] || 'null');
  const form = html(t).querySelector('[role=main] form');
  if (!cfg || !form) throw new Error(T('Не удалось открыть личные файлы'));
  const quota = textOf(t).match(/использовали\s+([\d.,]+\s*\S+?)\s+из своего лимита\s+([\d.,]+\s*\S+?)\./);
  return {
    itemid: cfg.itemid, client: cfg.client_id, maxbytes: cfg.maxbytes,
    save: { ...formFields(form), submitbutton: form.querySelector('[name=submitbutton]')?.value || 'Сохранить' }, // sent to the portal: stays Russian
    quota: quota && { used: quota[1], limit: quota[2] },
  };
}

// One change to the draft area (delete, mkdir, updatefile, updatedir), then saving the form commits it.
async function fileAction(fs, action, fields) {
  const r = JSON.parse(await portal.post(`/repository/draftfiles_ajax.php?action=${action}`, { client_id: fs.client, itemid: fs.itemid, ...fields }));
  if (r?.error) throw new Error(r.error);
  try {
    await portal.post('/user/files.php', fs.save);
  } finally {
    filesGen++;
  }
}

async function listFiles(fs, filepath) {
  const r = JSON.parse(await portal.post('/repository/draftfiles_ajax.php?action=list', { client_id: fs.client, itemid: fs.itemid, filepath }));
  return r.list || [];
}

// Saving /user/files.php replaces all personal files with the draft it was given, so drafts are committed
// one at a time, and a draft opened before the latest commit is swapped for a fresh one first.
let filesQueue = Promise.resolve();
let filesGen = 0; // also bumped to discard a draft after an upload attempt
const filesExclusive = (fn) => (filesQueue = filesQueue.then(fn, fn));
async function freshFs(fs) {
  if (fs.gen === filesGen) return fs;
  return (ui.svc.fs = { ...await loadFiles(), gen: filesGen });
}

// ---- sync across devices ----
// What syncs, and how (see ROADMAP "Sync"):
// - On the portal itself, so on every device and the website: messages, read state, chat list, deleted
//   chats and messages, favourite courses, profile picture, Курсы filter and sort (Moodle's own preferences).
// - In the app's file ulportal-sync/sync.json in Личные файлы (the portal keeps no custom settings): the
//   chat archive, pinned chats and their order, chats marked unread.
// - Local on purpose: Сегодня layout, theme, accent, language, sidebar.
// Each part of the file has its own time and the newer part wins on every read and write (last write wins
// per part), so changes to different parts on two devices both survive. The local copy works offline.
const SYNC_DIR = '/ulportal-sync/'; // no leading dot: the portal's nginx refuses dot-paths (403)
const SYNC_FILE = 'sync.json';
const CHAT_PARTS = { archive: () => ({ ids: [] }), pins: () => ({ ids: [] }), unread: () => ({ marks: {} }) };
const validPart = {
  archive: (p) => Array.isArray(p.ids) && p.ids.every(Number.isInteger),
  pins: (p) => Array.isArray(p.ids) && p.ids.length <= PIN_MAX && p.ids.every(Number.isInteger),
  unread: (p) => p.marks && typeof p.marks === 'object' && !Array.isArray(p.marks),
};

function chatState(uid) {
  let s = {};
  try { s = JSON.parse(pref(`chat-state-${uid}`)) || {}; } catch {}
  const old = pref(`chat-archive-${uid}`); // 1.2.2–1.2.3 kept only the archive
  if (!s.archive && old) s.archive = { at: Number(pref('sync-at')) || 1, ids: JSON.parse(old) };
  for (const [k, make] of Object.entries(CHAT_PARTS)) s[k] ||= { at: 0, ...make() };
  return s;
}
function setChat(uid, part, value) {
  const s = chatState(uid);
  s[part] = { ...value, at: Date.now() };
  pref(`chat-state-${uid}`, JSON.stringify(s));
  syncSoon();
}
const archivedChats = (uid) => new Set(chatState(uid).archive.ids);

let syncTimer;
let syncing = null;
let syncAgain = false;
let pulledAt = 0;
const syncSoon = () => { clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(true).catch(() => {}), 2000); }; // a burst of changes = one write

// Newer part wins, part by part. took: some part came from `other`; behind: `other` lacks something newer here.
function mergeParts(mine, other) {
  const merged = { ...mine };
  let took = false;
  let behind = false;
  for (const k of Object.keys(CHAT_PARTS)) {
    const o = other?.[k];
    if (o && o.at > mine[k].at && validPart[k](o)) { merged[k] = o; took = true; } else if (!o || mine[k].at > o.at) behind = true;
  }
  return { merged, took, behind };
}
const parseSync = (text) => {
  const d = JSON.parse(text);
  return d.v === 1 ? { archive: { at: d.at, ids: d.archive } } : d; // 1.2.2–1.2.3 file
};

// The shared copy, read straight from the private files area (one request, no draft area). Read as text:
// on Android, CapacitorHttp hands a JSON reply back already parsed, whatever was asked for, which made the
// old byte-based read fail there every time, so phones never saw the file and overwrote it with their own
// copy. null = no file yet (the portal answers with its HTML "not found" page); any other failure throws,
// so a failed read can never lead to a write. ?t= skips the HTTP cache, which answered with old copies.
async function readRemote() {
  if (!myContext) await loadMy();
  const text = await portal.get(`/pluginfile.php/${myContext}/user/private${SYNC_DIR}${SYNC_FILE}?t=${Date.now()}`, 'live');
  return /^\s*\{/.test(text) ? parseSync(text) : null;
}

// Writes `local` merged with what the file holds right now (read again inside the lock), so an older copy
// never replaces newer parts written meanwhile by another device. Returns what was written.
async function writeRemote(local, epoch) {
  function check() { if (accountEpoch !== epoch) throw new Error('Account changed'); }
  let written;
  await filesExclusive(async () => {
    check();
    const fs = await loadFiles();
    check();
    const root = await listFiles(fs, '/');
    let data = local;
    if (!root.some((f) => f.type === 'folder' && f.fullname === SYNC_DIR.slice(1, -1))) {
      check();
      await portal.post('/repository/draftfiles_ajax.php?action=mkdir', { client_id: fs.client, itemid: fs.itemid, filepath: '/', newdirname: SYNC_DIR.slice(1, -1) });
    } else {
      check();
      const f = (await listFiles(fs, SYNC_DIR)).find((x) => x.filename === SYNC_FILE);
      if (f) {
        check();
        data = mergeParts(local, parseSync(await portal.get(f.url.replace(BASE, ''), 'live'))).merged; // throws if unreadable: no write
        check();
        await portal.post('/repository/draftfiles_ajax.php?action=delete', { client_id: fs.client, itemid: fs.itemid, filepath: SYNC_DIR, filename: SYNC_FILE });
      }
    }
    check();
    await portal.upload({ itemid: fs.itemid, filepath: SYNC_DIR, name: SYNC_FILE, bytes: new TextEncoder().encode(JSON.stringify({ v: 2, ...data })) });
    check();
    await portal.post('/user/files.php', fs.save);
    filesGen++;
    written = data;
  });
  check();
  ui.svc.fs = null;
  return written;
}

// Read, take newer parts, write back only if this device had something newer. A call that arrives while one
// runs (a change made during a sync) runs again afterwards, so no change waits for the next check.
function syncNow(dirty = false) {
  if (syncing) { if (dirty) syncAgain = true; return syncing; }
  const epoch = accountEpoch;
  syncing = (async () => {
    pulledAt = Date.now();
    const uid = await myId();
    if (epoch !== accountEpoch) return;
    const local = chatState(uid);
    const { merged, took, behind } = mergeParts(local, await readRemote());
    if (epoch !== accountEpoch) return;
    let result = merged;
    if (behind && Object.values(merged).some((p) => p.at)) result = await writeRemote(merged, epoch);
    if (epoch !== accountEpoch) return;
    // Keep edits made locally while the remote file was in flight.
    result = mergeParts(chatState(uid), result).merged;
    if (took || JSON.stringify(result) !== JSON.stringify(local)) {
      pref(`chat-state-${uid}`, JSON.stringify(result));
      if (current === 'messages' && chatLive) {
        if (document.hidden) chatLive.dirty = true;
        else chatLive.redraw();
      }
    }
  })().finally(() => {
    if (epoch !== accountEpoch) return;
    syncing = null;
    if (syncAgain) { syncAgain = false; syncNow().catch(() => {}); }
  });
  return syncing;
}
// On start, on every unread check (portal.onUnread), and when the app comes back.
setTimeout(() => syncNow().catch(() => {}), 5000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - pulledAt > 60_000) syncNow().catch(() => {});
});

function filesTab() {
  const box = h('div', { class: 'svc' });
  const epoch = accountEpoch;
  let revision = 0;
  const draw = async () => {
    const currentPath = ui.svc.path;
    const run = ++revision;
    const active = () => epoch === accountEpoch && currentPath === ui.svc.path && run === revision;
    if (!active()) return;
    try {
      const fs = ui.svc.fs || { ...await loadFiles(), gen: filesGen };
      if (!active()) return;
      ui.svc.fs = fs;
      // The sync file's folder (see writeRemote) is the app's own: not shown here.
      const list = (await listFiles(fs, currentPath)).filter((f) => !(currentPath === '/' && f.type === 'folder' && f.fullname === SYNC_DIR.slice(1, -1)));
      if (!active()) return;
      portal.keep(`files ${currentPath}`, list.map(({ type, filename, fullname, filepath }) => ({ type, filename, fullname, filepath }))).catch(() => {}); // for search
      const crumbs = currentPath.split('/').filter(Boolean);
      const go = (p) => { ui.svc.path = p; draw(); };
      const alert = h('div', { class: 'files-error', role: 'alert' });
      const alertLine = (title, detail) => alert.replaceChildren(
        icon('alert'), h('div', {}, h('strong', {}, title), h('div', {}, detail)));
      const picker = h('input', { type: 'file', multiple: '', hidden: '', onchange: async () => {
        const files = [...picker.files];
        picker.value = '';
        if (!files.length) return;
        const filepath = ui.svc.path;
        alert.replaceChildren();
        const big = fs.maxbytes > 0 && files.find((f) => f.size > fs.maxbytes);
        if (big) { alertLine(T('Не удалось загрузить файлы'), T('«{0}» больше {1}', big.name, fmtSize(fs.maxbytes))); return; }
        if (!await confirmBox(T('Загрузить в Личные файлы?'), files.map((f) => `${f.name} (${fmtSize(f.size)})`).join(', '), T('Загрузить'))) return;
        let uploading;
        try {
          await filesExclusive(async () => {
            if (epoch !== accountEpoch) return;
            const cur = await freshFs(fs);
            try {
              for (const f of files) {
                uploading = f;
                const bytes = new Uint8Array(await f.arrayBuffer());
                if (epoch !== accountEpoch) return;
                await portal.upload({ itemid: cur.itemid, filepath, name: f.name, bytes });
              }
              uploading = undefined;
              if (epoch !== accountEpoch) return;
              await portal.post('/user/files.php', cur.save); // commit the draft area
            } finally {
              filesGen++; // A failed batch may have left uncommitted files in this draft.
            }
          });
          if (epoch !== accountEpoch) return;
          ui.svc.fs = null; // new draft itemid after saving
          draw();
        } catch (e) {
          const title = uploading ? T('Не удалось загрузить «{0}» ({1})', uploading.name, fmtSize(uploading.size)) : T('Не удалось загрузить файлы');
          alertLine(title, errText(e));
        }
      } });
      // Every change commits the draft, which gives the area a new itemid: reload it, then redraw.
      const change = async (run) => {
        try {
          await filesExclusive(async () => {
            if (epoch !== accountEpoch) return;
            const cur = await freshFs(fs);
            if (epoch === accountEpoch) await run(cur);
          });
          if (epoch !== accountEpoch) return;
          ui.svc.fs = null;
          draw();
        } catch (e) { alertLine(T('Не удалось сохранить изменения'), errText(e)); }
      };
      box.replaceChildren(
        fs.quota ? h('div', { class: 'card pane quota' },
          h('div', { class: 'pane-head' }, icon('courses'), h('h3', {}, T('Личные файлы')), h('span', { class: 'hours-total' }, T('{0} из {1}', fs.quota.used, fs.quota.limit))),
          h('div', { class: 'bar' }, h('i', { style: `width:${Math.min(100, (parseFloat(fs.quota.used.replace(',', '.')) / parseFloat(fs.quota.limit.replace(',', '.'))) * 100)}%` }))) : null,
        h('div', { class: 'files-bar' },
          h('div', { class: 'crumbs' },
            h('button', { onclick: () => go('/') }, T('Файлы')),
            crumbs.map((c, i) => [h('span', {}, '›'), h('button', { onclick: () => go(`/${crumbs.slice(0, i + 1).join('/')}/`) }, c)])),
          picker,
          h('button', { class: 'tool-btn', onclick: async () => {
            const input = boxInput('', T('Название папки'));
            setTimeout(() => input.focus(), 50);
            if (await formBox(T('Новая папка'), [input], T('Создать')) !== 'ok' || !input.value.trim()) return;
            change((fs) => fileAction(fs, 'mkdir', { filepath: ui.svc.path, newdirname: input.value.trim() }));
          } }, T('Новая папка')),
          h('button', { class: 'btn', onclick: () => picker.click() }, T('Загрузить файлы'))),
        alert,
        list.length ? stagger(h('div', { class: 'card files' }, list.map((f) => {
          const folder = f.type === 'folder';
          const name = folder ? f.fullname : f.filename;
          const pdf = /pdf/.test(f.mimetype || f.type);
          const remove = async () => {
            if (!await confirmBox(T('Удалить «{0}»?', name), folder ? T('Папка будет удалена вместе со всем содержимым.') : T('Файл будет удалён из личных файлов на портале.'), T('Удалить'))) return;
            change((fs) => fileAction(fs, 'delete', { filepath: f.filepath, filename: folder ? '.' : f.filename }));
          };
          // Details and renaming: a file's name opens it, a folder's Edit button too (its name opens the folder).
          const when = (s) => s && new Date(s * 1000).toLocaleString(LOCALE, { dateStyle: 'long', timeStyle: 'short' });
          const details = async () => {
            const input = boxInput(name, T('Имя'));
            const close = (v) => () => $('#confirm').close(v);
            const how = await formBox(name, [
              folder ? null : h('dl', { class: 'about-dl' },
                [[T('Размер'), fmtSize(f.size)], [T('Изменён'), when(f.datemodified)], [T('Создан'), when(f.datecreated)], [T('Автор'), f.author]]
                  .filter(([, v]) => v).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
              h('label', { class: 'box-label' }, T('Имя'), input),
              folder ? null : h('div', { class: 'about-btns' },
                h('button', { type: 'button', class: 'chip-btn', onclick: close('open') }, pdf ? T('Открыть') : T('Скачать')),
                h('button', { type: 'button', class: 'chip-btn danger', onclick: close('delete') }, T('Удалить'))),
            ], T('Переименовать'));
            const to = input.value.trim();
            if (how === 'open') return pdf ? openFile({ name, url: f.url }, 'pdf') : portal.download(f.url, name);
            if (how === 'delete') return remove();
            if (how !== 'ok' || !to || to === name) return;
            change((fs) => (folder
              ? fileAction(fs, 'updatedir', { filepath: f.filepath, newdirname: to, newfilepath: ui.svc.path })
              : fileAction(fs, 'updatefile', { filepath: f.filepath, filename: f.filename, newfilename: to })));
          };
          return h('div', { class: 'file-row', 'data-name': name.toLowerCase() },
            h('span', { class: 'file-ico' + (folder ? ' folder' : '') }, folder ? icon('folder') : (f.type || 'file').slice(0, 4).toUpperCase()),
            h('div', { class: 'file-main' },
              h('button', { class: 'act-link', title: name, onclick: folder ? () => go(f.filepath) : details }, name),
              h('span', { class: 'sub' }, folder ? T('папка') : [fmtSize(f.size), f.datemodified_f_s].filter(Boolean).join(' · '))),
            folder ? h('button', { class: 'more', onclick: details }, T('Изменить'))
              : h('button', { class: 'more', title: T('Скачать'), onclick: () => portal.download(f.url, name) }, T('Скачать')),
            h('button', { class: 'more danger', title: T('Удалить'), onclick: remove }, T('Удалить')));
        }))) : stateBox({ kind: 'empty', title: T('Здесь пусто'), text: T('Загрузите файлы кнопкой выше.') }));
    } catch (e) {
      if (active()) box.replaceChildren(errorBox(e, () => { ui.svc.fs = null; draw(); }));
    }
  };
  box.append(skeleton('rows'));
  draw();
  return box;
}

// Library SSO links on /my/ are signed per page load (time + hash), so a copy from the disk cache
// may be expired. Keep a fresh set for a few minutes; the Сервисы network load also refreshes it.
// ponytail: 3 min is a guess at the signature lifetime; shorten if a library rejects the link.
const LINKS_TTL = 3 * 60_000;
const TIMED = /[?&](time|gmt|ts|timestamp)=/i; // Юрайт, Znanium, IPR SMART sign with a timestamp
// Hovering the Сервисы tab starts the refresh before the click.
document.querySelector('#nav [data-view="services"]').addEventListener('mouseenter', () => signedLinks());
let signed = { at: 0, list: null, pending: null };
function refreshLinks() {
  const previous = signed;
  signed.pending ||= portal.get('/my/', 'live')
    .then((t) => {
      if (signed === previous) signed = { at: Date.now(), list: parseServiceLinks(html(t)), pending: null };
      return signed.list || [];
    })
    .catch(() => { previous.pending = null; return signed.list || []; });
  return signed.pending;
}
// Fresh-enough set right away (renewed in the background past half-life); waits only once expired.
async function signedLinks() {
  const age = Date.now() - signed.at;
  if (signed.list && age < LINKS_TTL) {
    if (age > LINKS_TTL / 2) refreshLinks();
    return signed.list;
  }
  return refreshLinks();
}

function linksTab(d) {
  const libs = d.links.filter((l) => /ЭБС|библиотек|eLIBRARY|ELS/i.test(l.title));
  const other = d.links.filter((l) => !libs.includes(l));
  signedLinks(); // renew signatures now if needed, so a click opens at once
  const openLink = async (l, el) => {
    if (!TIMED.test(l.url)) return portal.open(l.url); // signature has no timestamp: any copy works
    el.classList.add('busy'); // visible only when the set had expired and we wait for a fresh one
    const epoch = accountEpoch;
    const fresh = (await signedLinks()).find((x) => x.title === l.title);
    el.classList.remove('busy');
    if (epoch === accountEpoch) portal.open(fresh?.url || l.url);
  };
  const tile = (title, run, sub) => {
    const el = h('button', { class: 'card mat lift', 'data-name': title.toLowerCase(), onclick: () => run(el) },
      icon('external'), h('div', { class: 'main' }, h('div', { class: 't' }, title), sub ? h('div', { class: 'sub' }, sub) : null));
    return el;
  };
  return stagger(h('div', { class: 'mat-groups' },
    libs.length ? h('section', { class: 'mat-group' }, h('h4', {}, T('Электронные библиотеки'), h('span', { class: 'n' }, String(libs.length))),
      h('div', { class: 'mat-grid', onmouseenter: () => signedLinks() },
        libs.map((l) => tile(l.title.replace(/\s*\/.*$/, ''), (el) => openLink(l, el), new URL(l.url).hostname)))) : null,
    h('section', { class: 'mat-group' }, h('h4', {}, T('Сервисы портала')),
      h('div', { class: 'mat-grid' },
        other.map((l) => tile(l.title, () => portal.open(l.url))),
        EXTRA_SERVICES.map(([t, u]) => tile(t, () => portal.open(u.startsWith('http') ? u : BASE + u)))))));
}

// ---- about, legal docs, first-run notice ----

const REPO = 'https://github.com/RGB-Outl4w/UlSU-Portal-Desktop';
const BOOSTY = 'https://boosty.to/rgboutlaw/donate'; // opens in the system browser, like every non-portal link
const docName = (base) => (LANG === 'ru' && /^(PRIVACY|LICENSE)/.test(base) ? base.replace(/(\.md)?$/, '.ru.md') : base);

// Minimal Markdown for the bundled docs (headings, lists, tables, code blocks, **bold**, `code`,
// links). Built with h(), so text never becomes HTML.
function markdown(src) {
  const inline = (s) => {
    const out = [];
    const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g;
    let last = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      out.push(s.slice(last, m.index));
      if (m[1]) out.push(h('b', {}, m[1]));
      else if (m[2]) out.push(h('code', {}, m[2]));
      else {
        const url = m[4];
        out.push(h('a', { href: '#', onclick: (e) => {
          e.preventDefault();
          if (/^https?:/.test(url)) portal.open(url);
          else if (/^[A-Z_.a-z]+$/.test(url)) openDoc(url); // another bundled doc, e.g. NOTICE.md
          else if (url.startsWith('#')) $(`#reader-body [data-anchor="${url.slice(1)}"]`)?.scrollIntoView({ behavior: 'smooth' });
        } }, m[3]));
      }
      last = re.lastIndex;
    }
    out.push(s.slice(last));
    return out;
  };
  const box = h('div', { class: 'rich doc' });
  const lines = src.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    if (l.startsWith('```')) {
      const code = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i]);
      box.append(h('pre', {}, code.join('\n')));
    } else if (/^#{1,6} /.test(l)) {
      const [, hashes, text] = l.match(/^(#+) (.*)$/);
      box.append(h(`h${Math.min(hashes.length + 1, 6)}`, { 'data-anchor': text.toLowerCase().replace(/\s+/g, '-') }, inline(text)));
    } else if (l.startsWith('|')) {
      const rows = [];
      for (; i < lines.length && lines[i].startsWith('|'); i++) rows.push(lines[i]);
      i--;
      const cells = (r) => r.split('|').slice(1, -1).map((c) => c.trim());
      box.append(h('table', {}, rows.filter((r) => !/^\|[\s|:-]+\|$/.test(r)).map((r, n) =>
        h('tr', {}, cells(r).map((c) => h(n ? 'td' : 'th', {}, inline(c)))))));
    } else if (/^\s*- /.test(l)) {
      const items = [];
      for (; i < lines.length && /^\s*- /.test(lines[i]); i++) items.push(lines[i].replace(/^\s*- /, ''));
      i--;
      box.append(h('ul', {}, items.map((t) => h('li', {}, inline(t)))));
    } else if (l.startsWith('> ')) {
      box.append(h('blockquote', {}, inline(l.slice(2))));
    } else {
      const para = [l];
      for (; i + 1 < lines.length && lines[i + 1].trim() && !/^(#|\||- |```|> )/.test(lines[i + 1]); i++) para.push(lines[i + 1]);
      box.append(h('p', {}, inline(para.join(' '))));
    }
  }
  return box;
}

async function openDoc(base) {
  const name = docName(base);
  const shown = showReader({ name, url: `${REPO}/blob/main/${name}` }, msg(T('Загрузка…')));
  const text = await portal.doc(name).catch(() => '');
  if (shown()) fillReader(text ? markdown(text) : errorBox(new Error(name)));
}

Object.assign(views, {
  about: {
    title: T('О приложении'),
    hidden: true,
    sk: 'rows',
    load: () => portal.about(),
    render(a) {
      const row = (k, v) => [h('dt', {}, k), h('dd', {}, v)];
      const docBtn = (label, base) => h('button', { class: 'chip-btn', onclick: () => openDoc(base) }, label);
      return stagger(h('div', { class: 'about' },
        h('div', { class: 'card about-hero' },
          h('img', { src: 'logo.svg', alt: '' }),
          h('div', {},
            h('h2', {}, T('УлГУ · Портал студента')),
            h('p', {}, T('Неофициальное приложение для portal.ulsu.ru')),
            h('span', { class: 'pill' }, T('Версия {0}', a.version)))),

        updateCard(),

        h('div', { class: 'card pane' },
          paneHead('star', T('Поддержать проект')),
          h('p', { class: 'sub' }, T('УлГУ · Портал студента — бесплатное приложение с открытым кодом, которое делает один студент. Если оно экономит вам время, можно поддержать разработку. Это необязательно: все функции остаются бесплатными.')),
          h('div', { class: 'about-btns' }, h('button', { class: 'chip-btn', onclick: () => portal.open(BOOSTY) }, T('Открыть Boosty')))),

        h('div', { class: 'card pane' },
          paneHead('profile', T('Автор')),
          h('p', { class: 'about-author' }, h('b', {}, T('Сургутский Максим Эдуардович')), h('br'), T('студент группы ИС-О-25/1'))),

        h('div', { class: 'card pane' },
          paneHead('settings', T('Работает на')),
          h('dl', { class: 'about-dl' },
            (a.runtime || [['Electron', a.electron], ['Chromium', a.chrome], ['Node.js', a.node], ['V8', a.v8], ['Windows', a.os]]).map(([k, v]) => row(k, v)))),

        h('div', { class: 'card pane' },
          paneHead('plan', T('Правовая информация')),
          h('p', { class: 'sub' }, T('Неофициальный проект для портала УлГУ. В политике конфиденциальности описано, какие данные приложение хранит и отправляет, в том числе при подключении GigaChat.')),
          h('div', { class: 'about-btns' },
            docBtn(T('Политика конфиденциальности'), 'PRIVACY.md'),
            docBtn(T('Лицензия MIT'), 'LICENSE'),
            docBtn(T('Отказ от ответственности'), 'NOTICE.md'),
            docBtn(T('Сторонние компоненты'), 'THIRD_PARTY_NOTICES.md'))),

        h('div', { class: 'card pane' },
          paneHead('services', T('Данные и проект')),
          a.dataDir ? h('p', { class: 'sub' }, T('Папка данных: {0}', a.dataDir)) : null, // Android: app-private, nothing to open
          h('div', { class: 'about-btns' },
            a.dataDir ? h('button', { class: 'chip-btn', onclick: async (e) => {
              // openPath resolves to an error string on failure, e.g. when Windows virtualizes %APPDATA%
              // for an app started from inside another packaged (MSIX) app.
              const err = await portal.openData();
              if (err) e.target.closest('.pane').append(h('div', { class: 'send-err' }, T('Не удалось открыть папку: {0}', err)));
            } }, T('Открыть папку данных')) : null,
            h('button', { class: 'chip-btn', onclick: async (e) => {
              if (!await confirmBox(T('Очистить кэш?'), T('Сохранённые копии разделов будут удалены. Вы останетесь в системе.'), T('Очистить'))) return;
              resetPalette();
              parsedPages.clear();
              trimImages(true);
              await portal.clearCache();
              e.target.textContent = T('Кэш очищен');
            } }, T('Очистить кэш')),
            h('button', { class: 'chip-btn', onclick: () => portal.open(REPO) }, 'GitHub'),
            h('button', { class: 'chip-btn', onclick: (e) => reportProblem(e.target) }, T('Сообщить о проблеме'))))));
    },
  },
});

// Asks GitHub for the latest release only when the button is pressed (see PRIVACY.md).
function updateCard() {
  const status = h('p', { class: 'sub' }, pref('autoUpdate') === 'off'
    ? T('Обновления проверяются только по кнопке.') : T('Приложение проверяет обновления каждые 6 часов.'));
  const actions = h('div', { class: 'action-row' });
  const check = h('button', { class: 'tool-btn', onclick: async () => {
    check.disabled = true;
    status.textContent = T('Проверка…');
    try {
      const u = await portal.checkUpdate();
      if (!u.latest) status.textContent = T('Опубликованных версий пока нет.');
      else if (!u.update) status.textContent = T('Установлена последняя версия ({0}).', u.current);
      else {
        status.replaceChildren(h('b', {}, T('Доступна версия {0}', u.latest)), ` · ${T('у вас {0}', u.current)}`);
        const get = h('button', { class: 'btn', onclick: () => (u.asset ? runUpdate(get, status) : portal.open(u.url)) },
          u.asset ? T('Установить') : T('Скачать'));
        actions.replaceChildren(get, check);
      }
    } catch (e) {
      status.textContent = errText(e);
    } finally {
      check.disabled = false;
    }
  } }, T('Проверить обновления'));
  actions.append(check);
  return h('div', { class: 'card pane' }, paneHead('refresh', T('Обновления')), status, actions);
}

// Shown once: what the app is and isn't, before anything else.
// Stays until "Принимаю": the documents open on top of it, and Esc / Back / a click outside don't close it.
function firstRunNotice() {
  if (pref('notice-v1')) return;
  const dlg = $('#welcome');
  dlg.querySelectorAll('[data-doc]').forEach((b) => { b.onclick = () => openDoc(b.dataset.doc); });
  dlg.addEventListener('cancel', (e) => e.preventDefault());
  dlg.addEventListener('close', () => {
    if (dlg.returnValue === 'accept') pref('notice-v1', '1');
    else dlg.showModal();
  });
  dlg.showModal();
}

// ---- academic records helpers ----

const MARKS = { отлично: 5, хорошо: 4, удовлетворительно: 3, неудовлетворительно: 2 };
const markScore = (m) => MARKS[m.toLowerCase()] || 0;
function markClass(m) {
  const s = markScore(m);
  if (s) return `m${s}`;
  if (/^не\s?зачтено/i.test(m)) return 'fail';
  return /зачтено/i.test(m) ? 'pass' : '';
}

const kpi = (value, label, sub) => h('div', { class: 'card kpi' }, h('b', {}, value), h('span', {}, label), sub ? h('small', {}, sub) : null);

const HOURS = [['lect', T('Лекции')], ['pract', T('Практика')], ['lab', T('Лабораторные')], ['self', T('СРС')]];
// Stacked bar of hour types; segment width = share of hours, native title = hover tooltip.
const hoursBar = (r) => h('div', { class: 'hbar' }, HOURS.filter(([k]) => r[k]).map(([k, l]) =>
  h('i', { class: k, style: `flex:${r[k]}`, title: T('{0}: {1} ч', l, r[k]) })));
const hoursLegend = (r) => h('div', { class: 'hours-text' }, HOURS.filter(([k]) => r[k]).map(([k, l]) =>
  h('span', {}, h('i', { class: 'sw ' + k }), `${l} ${r[k]}`)));

// Semester shown first: Sep–Jan is the odd (autumn) semester of the current year of study.
function planSem(sems) {
  if (ui.plan.sem != null && sems[ui.plan.sem]) return ui.plan.sem;
  const year = Number(profileData?.year) || 1;
  const month = new Date().getMonth();
  const num = year * 2 - (month >= 8 || month === 0 ? 1 : 0);
  const idx = String(Math.min(Math.max(num, 1), sems.length) - 1);
  if (profileData) ui.plan.sem = idx; // remember only a guess based on the real profile
  return idx;
}

function planRow(r) {
  const all = [...r.materials, ...r.files];
  return h('div', { class: 'card plan-row', 'data-name': r.name.toLowerCase(), hidden: !matches(r.name, ui.plan.q) },
    h('div', { class: 'plan-top' },
      h('span', { class: 'code' }, r.code),
      r.syllabus
        ? h('button', { class: 'plan-name link', title: T('Открыть рабочую программу'), onclick: () => portal.open(r.syllabus) }, r.name)
        : h('div', { class: 'plan-name' }, r.name),
      r.control.split(/\s(?=Экзамен|Зачет|Курсовая|Дифференцированный)/).map((c) => h('span', { class: 'pill' }, T(c))),
      h('span', { class: 'hours-total' }, T('{0} ч', r.total))),
    hoursBar(r),
    hoursLegend(r),
    all.length ? h('details', { class: 'mats' },
      h('summary', {}, T('Материалы ({0})', all.length)),
      h('ul', {}, all.map((m) => h('li', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); portal.open(m.url); } }, m.title))))) : null);
}

// ---- Сегодня: blocks on a grid the user can rearrange (rules in layout.js) ----

const TILE_NAMES = {
  hero: T('Текущая пара'), pairs: T('Пары'), deadlines: T('Дедлайны'), notes: T('Уведомления'), debts: T('Задолженности'),
};
// Phones get their own layout: 2 columns instead of 4. Rows are 40 px (+16 px gap).
const DASH = {
  wide: { cols: 4, items: [
    { id: 'hero', x: 0, y: 0, w: 4, h: 3 }, { id: 'pairs', x: 0, y: 3, w: 2, h: 10 }, { id: 'deadlines', x: 2, y: 3, w: 2, h: 6 },
    { id: 'notes', x: 2, y: 9, w: 2, h: 6 }, { id: 'debts', x: 2, y: 15, w: 2, h: 3 }] },
  narrow: { cols: 2, items: [
    { id: 'hero', x: 0, y: 0, w: 2, h: 4 }, { id: 'pairs', x: 0, y: 4, w: 2, h: 9 }, { id: 'deadlines', x: 0, y: 13, w: 2, h: 6 },
    { id: 'notes', x: 0, y: 19, w: 2, h: 6 }, { id: 'debts', x: 0, y: 25, w: 2, h: 3 }] },
};
const DASH_ROWS = 40;
const DASH_ROW = 40;
const DASH_GAP = 16;
const phoneMq = matchMedia('(max-width: 759px)');
const dashBp = () => (phoneMq.matches ? 'narrow' : 'wide');
phoneMq.addEventListener('change', () => { if (current === 'today' && cache.today) paint('today', true); });
ui.today = { edit: false };

// Per user (the account signed in) and per layout size, kept across sessions.
const dashKey = (uid) => `today-layout-${uid || 0}-${dashBp()}`;
function dashLayout(uid) {
  const { cols, items } = DASH[dashBp()];
  let saved = null;
  try { saved = JSON.parse(pref(dashKey(uid))); } catch {}
  return (saved && Grid.clean(saved, Object.keys(TILE_NAMES), cols, DASH_ROWS)) || items.map((it) => ({ ...it }));
}
const saveDash = (uid, layout) => pref(dashKey(uid), JSON.stringify(layout));
const gridArea = (it) => `${it.y + 1} / ${it.x + 1} / span ${it.h} / span ${it.w}`;

function dashTools(uid) {
  if (!ui.today.edit) return h('button', { class: 'tool-btn', onclick: () => { ui.today.edit = true; paint('today', true); } }, T('Настроить'));
  const layout = dashLayout(uid);
  const missing = Object.keys(TILE_NAMES).filter((id) => !layout.some((it) => it.id === id));
  const { cols, items } = DASH[dashBp()];
  return [
    missing.length ? select([['', T('Добавить блок…')], ...missing.map((id) => [id, TILE_NAMES[id]])], '', (id) => {
      const def = items.find((it) => it.id === id);
      const next = id && Grid.add(layout, id, def.w, def.h, cols, DASH_ROWS);
      if (next) saveDash(uid, next);
      paint('today', true);
    }) : null,
    h('button', { class: 'tool-btn', onclick: async () => {
      if (!await confirmBox(T('Вернуть исходный вид?'), T('Блоки встанут на свои места по умолчанию.'), T('Сбросить'))) return;
      pref(dashKey(uid), '');
      paint('today', true);
    } }, T('Сбросить')),
    h('button', { class: 'btn', onclick: () => { ui.today.edit = false; paint('today', true); } }, T('Готово')),
  ];
}

function dashGrid(uid, tiles) {
  const { cols } = DASH[dashBp()];
  let layout = dashLayout(uid);
  const edit = ui.today.edit;
  const grid = h('div', { class: 'dash-grid' + (edit ? ' editing' : ''), style: `--cols:${cols};--row:${DASH_ROW}px;--gap:${DASH_GAP}px` });
  const els = {};
  const apply = (l) => l.forEach((it) => { els[it.id].style.gridArea = gridArea(it); });
  const commit = (l) => { layout = l; saveDash(uid, l); };

  // Pointer drag of the bar (move) or the corner (resize): snaps to whole cells as it goes; a step that
  // would break the rules (off the canvas, pushing something out) is simply not taken.
  const drag = (e, it, mode) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const scroller = $('#content');
    const colW = (grid.clientWidth - DASH_GAP * (cols - 1)) / cols + DASH_GAP;
    const rowH = DASH_ROW + DASH_GAP;
    const base = layout;
    const start = { x: e.clientX, y: e.clientY, top: scroller.scrollTop };
    let cur = layout;
    els[it.id].classList.add('dragging');
    const move = (ev) => {
      if (ev.clientY > innerHeight - 60) scroller.scrollBy(0, 12); // near the bottom edge: scroll along
      else if (ev.clientY < scroller.getBoundingClientRect().top + 40) scroller.scrollBy(0, -12);
      const dx = Math.round((ev.clientX - start.x) / colW);
      const dy = Math.round((ev.clientY - start.y + scroller.scrollTop - start.top) / rowH);
      const want = mode === 'move' ? { ...it, x: it.x + dx, y: it.y + dy }
        : { ...it, w: Math.min(it.w + dx, cols - it.x), h: Math.min(it.h + dy, DASH_ROWS - it.y) };
      const next = Grid.place(base, want, cols, DASH_ROWS);
      if (next) { cur = next; apply(cur); }
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      els[it.id].classList.remove('dragging');
      commit(cur);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end, { once: true });
    handle.addEventListener('pointercancel', end, { once: true });
  };
  // Keyboard: arrows move the focused block, Shift+arrows resize it.
  const keys = (e, it) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    const now = layout.find((x) => x.id === it.id);
    const want = e.shiftKey ? { ...now, w: Math.min(now.w + step[0], cols - now.x), h: Math.min(now.h + step[1], DASH_ROWS - now.y) }
      : { ...now, x: now.x + step[0], y: now.y + step[1] };
    const next = Grid.place(layout, want, cols, DASH_ROWS);
    if (next) { commit(next); apply(next); }
  };

  for (const it of layout) {
    els[it.id] = h('div', { class: 'tile', style: `grid-area:${gridArea(it)}` },
      edit ? [
        h('div', { class: 'tile-bar' },
          h('button', { class: 'tile-move', title: T('Перетащите или двигайте стрелками; Shift+стрелки — размер'),
            onpointerdown: (e) => drag(e, layout.find((x) => x.id === it.id), 'move'), onkeydown: (e) => keys(e, it) }, '⠿ ', TILE_NAMES[it.id]),
          h('button', { class: 'tile-x', title: T('Убрать блок'), onclick: () => { commit(layout.filter((x) => x.id !== it.id)); paint('today', true); } }, '×')),
        h('span', { class: 'tile-size', title: T('Изменить размер'), onpointerdown: (e) => drag(e, layout.find((x) => x.id === it.id), 'size') }),
      ] : null,
      tiles[it.id]());
    grid.append(els[it.id]);
  }
  if (!layout.length) return msg(T('Все блоки убраны. Нажмите «Настроить», чтобы вернуть их.'));
  return edit ? grid : stagger(grid);
}

// ---- view switching ----

const cache = {};
const previews = new WeakSet(); // interrupted disk previews still need a live refresh
function warmView(name, data, reads) {
  if (reads.disk && cache[name]) return;
  cache[name] = data;
  if (reads.disk) previews.add(data);
}
let current = 'today';
let aboutReturn = 'today';
const msg = (text, cls = '') => h('div', { class: 'msg ' + cls }, text);

// One place turns IPC errors into text people can read.
// Portal unreachable: no network, or the portal is under maintenance (both fall back to saved copies).
const isOffline = (e) => /OFFLINE|MAINTENANCE/.test(e?.message || String(e));
const isMaintenance = (e) => /MAINTENANCE/.test(e?.message || String(e));
function errText(e) {
  if (isMaintenance(e)) return T('Портал на техническом обслуживании');
  if (isOffline(e)) return T('Нет подключения к порталу');
  return String(e?.message || e).replace(/^Error invoking remote method '\w+': (Error: )?/, '') || T('Что-то пошло не так');
}

// Centered state for empty/offline/error screens: icon, title, hint, optional action.
function stateBox({ kind = 'error', title, text, action }) {
  return h('div', { class: `state ${kind}` },
    h('div', { class: 'state-icon' }, icon({ offline: 'wifi-off', empty: 'courses', locked: 'lock' }[kind] || 'alert')),
    h('h3', {}, title),
    text ? h('p', {}, text) : null,
    action ? h('button', { class: 'btn', onclick: action.run }, action.label) : null);
}

function errorBox(e, retry) {
  const action = retry && { label: T('Повторить'), run: retry };
  if (isMaintenance(e)) {
    return stateBox({ kind: 'offline', title: T('Портал на техническом обслуживании'), action,
      text: T('Этот раздел ещё не открывался, поэтому сохранённой копии нет. Попробуйте позже.') });
  }
  return isOffline(e)
    ? stateBox({ kind: 'offline', title: T('Нет подключения к порталу'), action,
      text: T('Этот раздел ещё не открывался, поэтому сохранённой копии нет. Он загрузится, когда связь вернётся.') })
    : stateBox({ title: T('Не удалось загрузить'), text: errText(e), action });
}

function tools(...els) {
  $('#tools').replaceChildren(...clean(els));
  requestAnimationFrame(() => $('#tools').querySelectorAll('.seg').forEach(slide));
}

function skeleton(kind) {
  return kind === 'rows'
    ? h('div', { class: 'list' }, Array.from({ length: 7 }, () => h('div', { class: 'sk row' })))
    : h('div', { class: 'days' }, Array.from({ length: 6 }, () => h('div', { class: 'sk', style: 'min-height:220px' })));
}

// Content swap with a short cross-fade (View Transitions API); entries then stagger in.
// quiet = filter/sort change inside the same view: no cross-fade, no stagger, only a soft fade
// (rapid toggling would otherwise flash the whole screen).
// quiet = 'silent': background refresh with changed data, swapped in with no animation at all.
let swapRevision = 0;
function swap(nodes, quiet = false) {
  const revision = ++swapRevision;
  const view = navigation;
  const run = () => {
    if (revision !== swapRevision || view !== navigation) return;
    $('#content').classList.toggle('quiet', !!quiet);
    $('#content').classList.toggle('silent', quiet === 'silent');
    $('#content').replaceChildren(...clean([nodes]));
    if (!quiet) $('#content').scrollTop = 0;
  };
  // Android: no snapshot cross-fade, it costs ~50 ms per switch in the WebView; the new view still rises in (.stagger).
  if (quiet || !document.startViewTransition || isMobile) return run();
  const transition = document.startViewTransition(run);
  transition.ready.catch((e) => {
    // Rapid navigation cancels the previous transition before it paints.
    if (revision === swapRevision || e.name !== 'AbortError') noteError(e);
  });
}

function paint(name, quiet = false) {
  const v = views[name];
  const typing = $('#tools').contains(document.activeElement) && document.activeElement.matches('input, textarea');
  if (!(quiet === 'silent' && typing)) tools(v.tools?.(cache[name])); // don't steal focus from the search box
  swap(v.render(cache[name]), quiet);
}

const loadedAt = {}; // view -> time its data was fetched (or saved to disk, for a cached copy)

// "Нет подключения · данные от …" bar; hidden again by the next successful load.
function offline(at, e) {
  const when = at ? new Date(at).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  const what = isMaintenance(e) ? T('Портал на техническом обслуживании') : T('Нет подключения к порталу');
  banner(when ? T('{0} · данные от {1}', what, when) : what, T('Повторить'));
}

// One bar above the content for portal state: offline, maintenance, or session ended. Its button
// reloads the current section; when the session has ended that opens the portal's sign-in window.
function banner(text, button) {
  $('#net-text').textContent = text;
  $('#net-retry').textContent = button;
  $('#net-banner').hidden = false;
}

portal.onSession((state) => {
  if (state === 'expired') banner(T('Сессия на портале завершилась. Войдите снова, чтобы обновлять данные.'), T('Войти'));
  else if (state === 'maintenance') banner(T('Портал на техническом обслуживании. Показаны сохранённые данные.'), T('Повторить'));
  else $('#net-banner').hidden = true;
});

// ---- developer announcements (Supabase, read-only; table in supabase/migrations) ----
// At start, every hour and on coming back to the app (at most every 15 min): one request for the active notices. It carries no personal data, and nothing
// is written there. Settings → «Не проверять» turns it off. Offline or a paused project: silently skipped.
const NEWS_URL = 'https://imuxokzoaqwywweegxzw.supabase.co/rest/v1/announcements?select=*&order=id.desc';
const NEWS_KEY = 'sb_publishable_HJDdb-LL-SdITMfL4cDLhQ_9zD3zJL5'; // publishable key: made to ship in apps
// Same numbering as Android: beta.9 → 1030009, rc.1 → 1030051, 1.3.0 → 1030099.
const vcode = (v) => {
  const m = String(v).match(/^(\d+)\.(\d+)\.(\d+)(?:-([a-z]+)\.(\d+))?$/);
  if (!m) return 0;
  const offset = m[4] === 'rc' ? 50 : 0;
  return m[1] * 1e6 + m[2] * 1e4 + m[3] * 100 + (m[4] ? offset + Number(m[5]) : 99);
};
const newsSeen = () => (pref('newsSeen') || '').split(',').filter(Boolean);
let newsShown = null;
// The same bar also says when a new release is out: portal.checkUpdate (GitHub), at most every 6 h
// (GitHub allows 60 unauthenticated requests an hour per IP, and a dorm or campus network shares one IP),
// unless Settings → Обновления → Вручную. A dismissed version stays hidden; the next one shows again.
let upd = null, updAt = 0;
async function newsItems() {
  const items = [];
  if (pref('news') !== 'off') {
    try {
      const [rows, { version }] = await Promise.all([
        fetch(NEWS_URL, { headers: { apikey: NEWS_KEY } }).then((r) => (r.ok ? r.json() : [])),
        portal.about()]);
      const v = vcode(version);
      for (const n of rows) {
        if ((!n.platform || n.platform === portal.platform)
          && (!n.min_version || v >= vcode(n.min_version)) && (!n.max_version || v <= vcode(n.max_version))
          && (!n.until || Date.parse(n.until) > Date.now())) {
          items.push({ id: String(n.id), text: (LANG === 'en' && n.text_en) || n.text_ru, url: n.url, more: T('Подробнее') });
        }
      }
    } catch {} // offline or the project is paused
  }
  if (pref('autoUpdate') !== 'off') {
    if (Date.now() - updAt > 6 * 3600 * 1000) {
      try { upd = await portal.checkUpdate(); updAt = Date.now(); } catch {}
    }
    if (upd?.update) items.push({ id: `v${upd.latest}`, text: T('Доступна версия {0}', upd.latest), url: upd.url, update: upd.asset, more: upd.asset ? T('Установить') : T('Скачать') });
  }
  return items;
}
// Announcements first (newest first), then the update; one bar at a time, the next one after «Скрыть».
let newsAt = 0;
async function checkNews() {
  if (updating) return; // the bar shows the download
  newsAt = Date.now();
  const seen = newsSeen();
  newsShown = (await newsItems()).find((n) => !seen.includes(n.id)) || null;
  if (!newsShown) { $('#news').hidden = true; return; }
  $('#news-text').textContent = newsShown.text; // plain text, never HTML
  $('#news-more').textContent = newsShown.more;
  $('#news-more').hidden = !newsShown.url;
  $('#news').hidden = false;
}
$('#news-more').addEventListener('click', (e) => (newsShown.update ? runUpdate(e.target, $('#news-text')) : portal.open(newsShown.url)));

// In-app update (portal.installUpdate): the release file downloads with a progress bar and is checked
// against GitHub's SHA-256; then Windows installs and restarts, macOS opens the DMG and quits, Android
// opens its install screen. Only on the button; Скачать (the release page) when there is no file for this platform.
let updating = null; // where the progress goes while a download runs
portal.onUpdateProgress((p) => updating?.replaceChildren(T('Загрузка обновления'), ' ', h('progress', { max: 1, value: p })));
async function runUpdate(btn, out) {
  if (updating) return;
  updating = out;
  btn.disabled = true;
  out.replaceChildren(T('Загрузка обновления'), ' ', h('progress', { max: 1 }));
  try {
    const state = await portal.installUpdate();
    out.textContent = state === 'permission' ? T('Разрешите установку из этого приложения, вернитесь и нажмите «Установить» ещё раз.')
      : state === 'install' ? T('Подтвердите установку на экране Android. Если Play Защита предложит проверку, дождитесь результата. Если она считает APK вредоносным или блокирует установку, остановитесь.') : T('Установка…');
  } catch (e) {
    out.textContent = isOffline(e) ? T('Не удалось скачать обновление. Проверьте подключение.') : T(errText(e)); // Android errors come in Russian
  } finally {
    updating = null;
    btn.disabled = false;
  }
}
$('#news-close').addEventListener('click', () => {
  pref('newsSeen', [...newsSeen(), newsShown.id].slice(-50).join(','));
  checkNews();
});
// The settings store an empty value when the default is selected.
const SWITCHES = { news: 'on', autoUpdate: 'on', errReports: 'off', deadlineReminders: 'off', gradeAlerts: 'off' };
for (const [key, def] of Object.entries(SWITCHES)) {
  const seg = $(`#${key}-seg`);
  if (portal.platform === 'ios' && (key === 'deadlineReminders' || key === 'gradeAlerts')) {
    document.getElementById(seg.getAttribute('aria-labelledby')).hidden = true;
    seg.hidden = true;
    continue;
  }
  const mark = () => seg.querySelectorAll('button').forEach((b) => {
    const active = b.dataset.v === (pref(key) || def);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  seg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    pref(key, b.dataset.v === def ? '' : b.dataset.v);
    mark();
    slide(seg);
    if (key === 'news' || key === 'autoUpdate') checkNews();
    if ((key === 'deadlineReminders' || key === 'gradeAlerts') && b.dataset.v === 'on') portal.poll();
  }));
  mark();
}
checkNews();
setInterval(checkNews, 3600 * 1000);
// Back from the tray / another app: a notice posted meanwhile shows without waiting for the hourly tick.
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - newsAt > 15 * 60 * 1000) checkNews(); });

// ---- problem reports (Supabase, insert-only; table in supabase/migrations) ----
// Sent only by the user (About → Сообщить о проблеме) or, if switched on in Settings, for app errors
// (at most 5 a day). The app can't read them back; the table keeps 5000 rows and 90 days at most.
const REPORTS_URL = 'https://imuxokzoaqwywweegxzw.supabase.co/rest/v1/reports';
async function deviceInfo() {
  const a = await portal.about();
  const os = a.os || (a.runtime || []).map(([k, v]) => `${k} ${v}`).join(', ');
  return { version: a.version, platform: portal.platform, os: os.slice(0, 200) };
}
async function sendReport(row) {
  const { version, platform, os } = await deviceInfo();
  const r = await fetch(REPORTS_URL, {
    method: 'POST',
    headers: { apikey: NEWS_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ version, platform, os: row.details ? os : null, ...row }),
  });
  if (!r.ok) throw new Error(T('Сервер ответил {0}', r.status));
}
function autoReport(message, stack) {
  if (pref('errReports') !== 'on') return;
  const day = new Date().toISOString().slice(0, 10);
  const [d, n] = (pref('errSent') || '').split(':');
  const count = d === day ? +n : 0;
  if (count >= 5) return;
  pref('errSent', `${day}:${count + 1}`);
  sendReport({ kind: 'error', message, details: stack || message }).catch(() => {});
}
async function reportProblem(btn) {
  const { version, platform, os } = await deviceInfo();
  const tech = [`${version} · ${platform} · ${os}`, ...appErrors.map((x) => `${x.at} ${x.message}\n${x.stack}`)].join('\n\n').slice(0, 8000);
  const text = h('textarea', { required: true, maxlength: 2000, placeholder: T('Что случилось и как это повторить?') });
  const attach = h('input', { type: 'checkbox', checked: true });
  const choice = await formBox(T('Сообщить о проблеме'), [
    h('label', { class: 'field' }, h('span', {}, T('Описание')), text),
    h('label', { class: 'opt' }, attach, T('Приложить технические сведения')),
    h('details', { class: 'tech' }, h('summary', {}, T('Что будет отправлено')), h('pre', {}, tech)),
    h('p', { class: 'sub' }, T('Не указывайте личные данные: логин, ФИО, оценки. Ответить на это сообщение нельзя — если нужен ответ, создайте issue на GitHub.')),
    h('button', { type: 'button', class: 'chip-btn', onclick: () => portal.open(`${REPO}/issues`) }, T('Открыть GitHub')),
  ], T('Отправить'));
  const message = text.value.trim();
  if (choice !== 'ok' || !message) return;
  btn.disabled = true;
  try {
    await sendReport({ kind: 'bug', message, details: attach.checked ? tech : null });
    btn.textContent = T('Сообщение отправлено');
  } catch (e) {
    btn.disabled = false;
    await confirmBox(T('Не удалось отправить'), errText(e), T('Понятно'));
  }
}

// The user asked for fresh data: the sign-in window may open again even if it was closed before.
function retry(name) {
  portal.allowLogin();
  return show(name, true);
}
portal.onSignedIn(() => show(current, true)); // whatever failed while signed out loads now

// Disk copy first (instant, also offline), then the network; the fresh result repaints quietly.
async function show(name, reload = false) {
  const run = ++navigation;
  const valid = () => run === navigation;
  $('#refresh').classList.remove('spin');
  if (name !== 'messages') chatLive = null;
  if (name === 'about' && current !== 'about') aboutReturn = current;
  current = name;
  $('#about-back').hidden = name !== 'about';
  const tab = views[name].parent || name; // sub-screens (a course) keep their sidebar tab highlighted
  document.querySelectorAll('#nav [data-view], #tabbar [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === tab));
  document.body.classList.remove('sheet');
  slide($('#nav'));
  if (document.documentElement.hasAttribute('data-glass')) slide($('#tabbar'));
  const { title } = views[name];
  $('#title').textContent = typeof title === 'function' ? title() : title;
  if (cache[name] && !reload) {
    paint(name);
    if (!previews.has(cache[name])) return;
  }
  if (!cache[name]) {
    const disk = await fromDisk(views[name].load, valid);
    if (!valid()) return;
    if (disk && !cache[name]) {
      cache[name] = disk.data;
      if (disk.data && typeof disk.data === 'object') previews.add(disk.data);
      loadedAt[name] = disk.at;
      paint(name);
    } else if (cache[name]) {
      paint(name); // another load (e.g. course shortcuts) populated it while we waited
    } else {
      tools();
      swap(skeleton(views[name].sk));
    }
  }
  const before = cache[name] && JSON.stringify(cache[name]);
  $('#refresh').classList.add('spin');
  const reads = makeReads(false, valid);
  try {
    const fresh = await views[name].load(reads);
    if (!valid()) return;
    loadedAt[name] = reads.at || Date.now();
    if (!reads.at) $('#net-banner').hidden = true;
    previews.delete(cache[name]);
    if (before && !fresh?.loading && JSON.stringify(fresh) === before) return; // unchanged: keep the screen as is, no repaint
    cache[name] = fresh;
    if (current === name) paint(name, before ? 'silent' : false);
  } catch (e) {
    if (!valid()) return;
    if (isOffline(e) && before) return offline(loadedAt[name], e); // keep showing what we have
    tools();
    swap(errorBox(e, () => retry(name)));
  } finally {
    if (valid()) $('#refresh').classList.remove('spin');
  }
}

$('#net-retry').addEventListener('click', () => retry(current));
// Back online: refresh what's on screen.
window.addEventListener('online', () => { if (!$('#net-banner').hidden) show(current, true); });

// ---- command palette (Ctrl+K) ----

const PAGES = [
  [T('Задолженности'), '/blocks/buttons/debts.php'],
  [T('Профиль'), '/user/profile.php'],
  [T('Личный кабинет (сайт)'), '/my/'],
];

let items = [];
let sel = 0;

const navIcon = (view) => document.querySelector(`#nav [data-view="${view}"] use`)?.getAttribute('href').replace('#i-', '') || view;

function paletteItems() {
  return [
    // icon = the one on the sidebar button (view key and icon name differ, e.g. messages → i-chat)
    ...Object.entries(views).filter(([, v]) => !v.hidden).map(([k, v]) => ({ label: v.title, icon: navIcon(k), kind: T('Раздел'), run: () => show(k) })),
    ...(cache.courses?.courses || []).map((c) => ({ label: c.fullname, icon: 'courses', kind: T('Курс'), run: () => openCourse(c) })),
    ...PAGES.map(([label, url]) => ({ label, icon: 'external', kind: T('Портал'), run: () => portal.open(BASE + url) })),
    { label: T('Поддержать проект'), icon: 'star', kind: 'Boosty', run: () => portal.open(BOOSTY) },
  ];
}

// Build the in-memory index on demand from offline copies. Closing search releases
// hits and cancels outstanding work. Reuse recently parsed pages while unchanged.
const GROUP_MAX = 6;
const GROUPS = [
  ['chat', T('Диалоги')], ['message', T('Сообщения')], ['note', T('Уведомления')], ['material', T('Материалы курсов')],
  ['file', T('Личные файлы')], ['deadline', T('Дедлайны')], ['grade', T('Оценки')],
];
let found = [];
let indexRun = 0, indexing = false;
let courseTitles;
function stopSearch() {
  indexRun++;
  indexing = false;
  found = [];
}
function resetPalette() {
  stopSearch();
  items = [];
  $('#pq').value = '';
  $('#pl').replaceChildren();
}
const parsedPages = new Map();
const orNull = (call) => call.catch(() => null);
async function cachedPage(path, parse, active) {
  if (!active()) return null;
  const copy = await orNull(portal.get(path, 'cache'));
  if (!copy || !active()) return null;
  const old = parsedPages.get(path);
  parsedPages.delete(path);
  if (old?.at === copy.at) {
    parsedPages.set(path, old);
    return old.data;
  }
  if (parsedPages.size >= 96) parsedPages.delete(parsedPages.keys().next().value);
  const data = parse(html(copy.data));
  parsedPages.set(path, { at: copy.at, data });
  return data;
}
const hit = (group, label, sub, iconName, run) => ({ group, label, kind: sub, icon: iconName, run, hay: `${label} ${sub}`.toLowerCase() });
const breathe = () => new Promise((r) => setTimeout(r)); // parsing pages must not hold up typing

const SOURCES = [
  async (uid, active) => {
    const r = await orNull(portal.ajax('core_message_get_conversations', { userid: uid, limitfrom: 0, limitnum: 50 }, 'cache'));
    if (!active()) return [];
    const list = r?.data.conversations || [];
    const open = (c) => () => { ui.chat.open = c.id; ui.chat.focus = true; delete cache.messages; show('messages'); };
    const out = list.map((c) => hit('chat', nameOf(c), textOf(c.messages?.[0]?.text), 'chat', open(c)));
    for (const c of list) {
      const m = await orNull(portal.ajax('core_message_get_conversation_messages', { currentuserid: uid, convid: c.id, limitfrom: 0, limitnum: 50, newest: true }, 'cache'));
      if (!active()) return [];
      for (const x of m?.data.messages || []) out.push(hit('message', textOf(x.text), nameOf(c), 'chat', open(c)));
    }
    return out;
  },
  async (uid, active) => {
    const r = await orNull(portal.ajax('message_popup_get_popup_notifications', { useridto: uid, newestfirst: true, limit: 50, offset: 0 }, 'cache'));
    if (!active()) return [];
    return (r?.data.notifications || []).map((n) => hit('note', textOf(n.subject), textOf(n.smallmessage), navIcon('notifications'), () => {
      ui.notes.open = n.id;
      ui.notes.focus = true; // phones: straight to the item, not the list
      ui.notes.filter = 'all';
      show('notifications');
    }));
  },
  async (_, active) => {
    const out = [];
    for (const c of cache.courses?.courses || []) {
      const page = await cachedPage(`/course/view.php?id=${c.id}`, parseCourse, active);
      if (!active()) return [];
      if (!page) continue;
      for (const s of page.sections) {
        if (s.name) out.push(hit('material', s.name, c.fullname, 'courses', () => openCourse(c)));
        for (const a of s.activities) {
          if (a.name) out.push(hit('material', a.name, c.fullname, 'courses', () => { openCourse(c); if (a.url) openActivity(a); }));
        }
      }
      await breathe();
    }
    return out;
  },
  async (_, active) => {
    const out = [];
    const walk = async (path) => {
      const r = await orNull(portal.keep(`files ${path}`));
      for (const f of r?.data || []) {
        if (!active()) return;
        const folder = f.type === 'folder';
        const to = folder ? `${path}${f.fullname}/` : path;
        out.push(hit('file', folder ? f.fullname : f.filename, path, 'folder', () => { ui.svc.tab = 'files'; ui.svc.path = to; delete cache.services; show('services'); }));
        if (folder) await walk(to);
      }
    };
    await walk('/');
    return out;
  },
  async (_, active) => {
    const r = await orNull(portal.ajax('core_calendar_get_action_events_by_timesort', deadlineArgs(), 'cache'));
    if (!active()) return [];
    return (r?.data.events || []).map((e) => hit('deadline', e.name, e.course?.fullname || '', navIcon('deadlines'), () => show('deadlines')));
  },
  async (_, active) => {
    const list = await cachedPage('/grade/report/overview/index.php', parseGrades, active) || [];
    const out = list.map((g) => hit('grade', g.course, g.grade, navIcon('grades'), () => { show('grades'); if (g.url) openGrades(g); }));
    for (const g of list.filter((x) => x.url)) {
      if (!active()) return [];
      for (const r of await cachedPage(g.url.replace(BASE, ''), Parse.gradeDetail, active) || []) {
        if (r.kind === 'item') out.push(hit('grade', r.name, [g.course, r.grade].filter(Boolean).join(' · '), navIcon('grades'), () => { show('grades'); openGrades(g); }));
      }
      await breathe();
    }
    for (const s of await cachedPage('/blocks/buttons/academic_progress.php', parseProgress, active) || []) {
      for (const r of s.rows) out.push(hit('grade', r.subject, [T(r.mark), s.name].filter(Boolean).join(' · '), navIcon('progress'), () => show('progress')));
    }
    return out;
  },
];

async function buildIndex() {
  const searchable = $('#pq').value.replace(/\s/g, '').length >= 2;
  if (!searchable) return stopSearch();
  if (indexing) return;
  indexing = true;
  const run = ++indexRun;
  const active = () => run === indexRun && $('#palette').open;
  if (courseTitles) await courseTitles;
  if (!active()) return;
  const uid = await myId(makeReads(false, active)).catch(() => null);
  for (const source of SOURCES) {
    if (!active()) return;
    const part = await source(uid, active).catch(() => []);
    if (!active()) return;
    if (part.length) {
      found.push(...part);
      renderPalette();
    }
  }
}

function renderPalette() {
  const words = $('#pq').value.toLowerCase().split(/\s+/).filter(Boolean);
  const nav = paletteItems().filter((it) => words.every((w) => it.label.toLowerCase().includes(w))).slice(0, 30);
  const matches = new Map();
  if (words.join('').length >= 2) {
    for (const it of found) {
      const group = matches.get(it.group) || [];
      if (group.length === GROUP_MAX || !words.every((w) => it.hay.includes(w))) continue;
      group.push(it);
      matches.set(it.group, group);
    }
  }
  const groups = GROUPS.filter(([key]) => matches.has(key)).map(([key, title]) => ({ title, list: matches.get(key) }));
  items = [...nav, ...groups.flatMap((g) => g.list)];
  sel = Math.min(sel, Math.max(items.length - 1, 0));
  let n = 0;
  const row = (it) => {
    const i = n++;
    return h('li', { class: i === sel ? 'sel' : null, onclick: () => runItem(i), onmousemove: () => { if (sel !== i) { sel = i; mark(); } } },
      icon(it.icon), h('span', { class: 'pl-label' }, it.label), h('span', { class: 'kind' }, it.kind));
  };
  morph($('#palette'), () => $('#pl').replaceChildren(...(items.length
    ? [...nav.map(row), ...groups.flatMap((g) => [h('li', { class: 'group' }, g.title), ...g.list.map(row)])]
    : [h('li', { class: 'empty' }, T('Ничего не найдено'))])));
}

function mark() {
  const rows = [...$('#pl').children].filter((li) => !li.classList.contains('group'));
  rows.forEach((li, i) => li.classList.toggle('sel', i === sel));
  rows[sel]?.scrollIntoView({ block: 'nearest' });
}

function openPalette() {
  resetPalette();
  sel = 0;
  renderPalette();
  $('#palette').showModal();
  // Course titles are navigation shortcuts even without a search query.
  if (!cache.courses && !courseTitles) {
    const epoch = accountEpoch;
    const active = () => epoch === accountEpoch;
    courseTitles = views.courses.load(makeReads(false, active)).then((d) => {
      if (!active()) return;
      cache.courses ||= d;
      if ($('#palette').open) renderPalette();
    }).catch(() => {}).finally(() => { if (active()) courseTitles = null; });
  }
}
$('#palette').addEventListener('close', () => { if (!$('#palette').open) resetPalette(); });

function runItem(i) {
  const it = items[i];
  if (!it) return;
  $('#palette').close();
  it.run();
}

$('#pq').addEventListener('input', () => { sel = 0; renderPalette(); buildIndex(); });
$('#pq').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); mark(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); mark(); e.preventDefault(); }
  else if (e.key === 'Enter') runItem(sel);
});
$('#palette').addEventListener('click', (e) => { if (e.target === $('#palette')) $('#palette').close(); }); // backdrop click
$('#palette-btn').addEventListener('click', openPalette);
$('#search-btn').addEventListener('click', openPalette);

// ---- profile card (sidebar + popover), filled whenever /my/ is loaded ----

let profileData;
function renderProfile(p) {
  if (!p.name) return;
  if (p.picture === undefined) p = { ...p, picture: profileData?.picture }; // /my/ alone: keep the picture already shown
  profileData = p;
  const [last = '', first = ''] = p.name.split(/\s+/);
  const sub = [p.group, p.year && T('{0} курс', p.year)].filter(Boolean).join(' · ');
  for (const el of document.querySelectorAll('#me .avatar, #profile .avatar')) {
    if (el.dataset.pic === (p.picture || '') && el.textContent) continue; // same picture: no reload flicker
    el.dataset.pic = p.picture || '';
    el.replaceChildren((first[0] || '') + (last[0] || ''));
    if (p.picture) loadImg(p.picture).then((src) => { if (el.dataset.pic === p.picture) el.append(h('img', { alt: '', src })); }, () => {}); // covers the initials
  }
  $('#pp-pic-del').hidden = !p.picture;
  $('#me-name').textContent = `${first} ${last}`;
  $('#me-sub').textContent = sub;
  $('#pp-name').textContent = p.name;
  $('#pp-sub').textContent = sub;
  $('#pp-fields').replaceChildren(...p.fields.flatMap(([k, v]) => [h('dt', {}, T(k)), h('dd', {}, T(v))]));
  $('#me').hidden = false;
}
// After logging out nothing of that person stays on screen or in memory.
function forgetUser() {
  const epoch = ++accountEpoch;
  navigation++;
  clearTimeout(syncTimer);
  syncing = null;
  syncAgain = false;
  pulledAt = 0;
  signed = { at: 0, list: null, pending: null };
  courseTitles = null;
  $('#palette').close();
  resetPalette();
  resetReader();
  $('#study').close();
  trimImages(true, true);
  for (const k in cache) delete cache[k];
  for (const k in loadedAt) delete loadedAt[k];
  profileData = null;
  myUserid = mySesskey = myContext = undefined;
  $('#me').hidden = true;
  setTimeout(() => { // after #me has folded away, so it doesn't go blank first
    if (epoch !== accountEpoch || profileData) return;
    for (const el of document.querySelectorAll('#me .avatar, #profile .avatar')) { delete el.dataset.pic; el.replaceChildren(); }
    for (const id of ['me-name', 'me-sub', 'pp-name', 'pp-sub', 'pp-fields']) $(`#${id}`).replaceChildren();
  }, 300);
  setBadge('notifications', 0);
  setBadge('messages', 0);
  Object.assign(ui.chat, { open: null, draft: null, q: '' });
  Object.assign(ui.course, { id: null, info: null, closed: new Set(), tab: 'content', q: '', todo: false });
  ui.notes.open = null;
  ui.svc.fs = null;
  ui.svc.path = '/';
  filesGen++;
  chatLive = null;
  parsedPages.clear();
}
$('#pp-open').addEventListener('click', () => { $('#profile').hidePopover(); portal.open(`${BASE}/user/profile.php`); });

// ---- profile picture: pick (gallery/camera/file), crop to a square here, save through the portal's profile form ----

const PIC_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PIC_MAX = 5 * 1024 * 1024;
const PIC_SIDE = 512; // the portal keeps its largest copy at 512 px and makes the small ones itself

function pickPicture(camera) {
  $('#profile').hidePopover();
  const input = h('input', { type: 'file', accept: PIC_TYPES.join(','), capture: camera ? 'user' : null });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    if (!PIC_TYPES.includes(file.type)) return confirmBox(T('Не подходит'), T('Нужна картинка JPG, PNG или WebP.'), T('Понятно'));
    if (file.size > PIC_MAX) return confirmBox(T('Слишком большой файл'), T('Фото должно быть не больше 5 МБ.'), T('Понятно'));
    const blob = await cropSquare(file).catch(() => null);
    if (blob) changePicture(blob);
  });
  input.click();
}

// Square crop: drag to move, slider or wheel to zoom; the image always covers the frame.
async function cropSquare(file) {
  const img = await createImageBitmap(file);
  const S = 280;
  const dpr = window.devicePixelRatio || 1;
  const cv = h('canvas', { class: 'crop', width: S * dpr, height: S * dpr });
  const base = Math.max(S / img.width, S / img.height);
  let zoom = 1, cx = img.width / 2, cy = img.height / 2; // frame centre, in image pixels
  const side = () => S / (base * zoom); // frame side, in image pixels
  const draw = (canvas) => {
    const k = side();
    cx = Math.min(Math.max(cx, k / 2), img.width - k / 2);
    cy = Math.min(Math.max(cy, k / 2), img.height - k / 2);
    canvas.getContext('2d').drawImage(img, cx - k / 2, cy - k / 2, k, k, 0, 0, canvas.width, canvas.height);
  };
  const range = h('input', { type: 'range', class: 'crop-zoom', min: 1, max: 4, step: 0.01, value: 1, 'aria-label': T('Масштаб'),
    oninput: () => { zoom = Number(range.value); draw(cv); } });
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const k = side() / S;
    cx -= (e.clientX - drag[0]) * k;
    cy -= (e.clientY - drag[1]) * k;
    drag = [e.clientX, e.clientY];
    draw(cv);
  });
  cv.addEventListener('pointerup', () => { drag = null; });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    range.value = zoom = Math.min(4, Math.max(1, zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    draw(cv);
  }, { passive: false });
  draw(cv);
  if (await formBox(T('Фото профиля'), [cv, range, h('p', { class: 'sub' }, T('Перетащите фото, чтобы выбрать область.'))], T('Сохранить')) !== 'ok') return null;
  const out = h('canvas', { width: Math.min(PIC_SIDE, Math.round(side())), height: Math.min(PIC_SIDE, Math.round(side())) });
  draw(out);
  return new Promise((ok) => out.toBlob(ok, 'image/jpeg', 0.9));
}

// The portal's own "edit profile" form: the new image goes into its picture draft area, or "delete
// picture" is ticked, and the whole form is sent back unchanged otherwise.
async function savePicture(blob) {
  const doc = html(await portal.get('/user/edit.php', 'live'));
  const form = [...doc.querySelectorAll('form')].find((f) => f.querySelector('[name=imagefile], [name=deletepicture]'));
  if (!form) throw new Error(T('Портал не разрешает менять фото профиля'));
  const fields = Object.fromEntries([...form.elements]
    .filter((el) => el.name && !el.disabled && !/^(submit|button|reset|file)$/.test(el.type) && (!/^(checkbox|radio)$/.test(el.type) || el.checked))
    .flatMap((el) => (el.type === 'select-multiple' // interests[]: every pick, as interests[0], interests[1]…
      ? [...el.selectedOptions].map((o, i) => [`${el.name.replace(/\[\]$/, '')}[${i}]`, o.value])
      : [[el.name, el.value]])));
  if (blob) {
    const itemid = fields.imagefile;
    if (!itemid) throw new Error(T('Портал не разрешает менять фото профиля'));
    const { list = [] } = JSON.parse(await portal.post('/repository/draftfiles_ajax.php?action=list', { itemid, filepath: '/' }));
    for (const f of list) await portal.post('/repository/draftfiles_ajax.php?action=delete', { itemid, filepath: f.filepath, filename: f.filename });
    await portal.upload({ itemid, filepath: '/', name: 'picture.jpg', bytes: new Uint8Array(await blob.arrayBuffer()) });
    delete fields.deletepicture;
  } else {
    fields.deletepicture = '1';
  }
  const res = html(await portal.post('/user/edit.php', { ...fields, submitbutton: form.querySelector('[name=submitbutton]')?.value || 'Обновить профиль' }));
  const problem = [...res.querySelectorAll('form .error, form .invalid-feedback, form .form-control-feedback')].map((e) => e.textContent.trim()).find(Boolean);
  if (problem) throw new Error(problem);
}

async function changePicture(blob) {
  const avatar = $('#me .avatar');
  avatar.classList.add('busy');
  try {
    await savePicture(blob);
    await loadMy(); // new picture URL from /my/
  } catch (e) {
    confirmBox(T('Фото не сохранено'), errText(e), T('Понятно'));
  } finally {
    avatar.classList.remove('busy');
  }
}

$('#pp-pic').addEventListener('click', () => pickPicture(false));
$('#pp-cam').hidden = !isMobile;
$('#pp-cam').addEventListener('click', () => pickPicture(true));
$('#pp-pic-del').addEventListener('click', async () => {
  $('#profile').hidePopover();
  if (await confirmBox(T('Удалить фото профиля?'), T('На портале вместо фото будут инициалы.'), T('Удалить'))) changePicture(null);
});

// ---- settings: theme, accent, sidebar ----

// Static shell text in index.html is Russian; translate it once at startup ("Поиск (Ctrl+K)" keeps its suffix).
function translateStatic() {
  if (LANG === 'ru') return;
  const tr = (s) => { const m = s.trim().match(/^(.*?)(\s*\([^)]*\))?$/s); return T(m[1]) + (m[2] || ''); };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (/[А-Яа-яЁё]/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(n.nodeValue.trim(), tr(n.nodeValue));
  }
  for (const el of document.querySelectorAll('[title], [placeholder]')) {
    for (const a of ['title', 'placeholder']) if (el.hasAttribute(a)) el.setAttribute(a, tr(el.getAttribute(a)));
  }
  document.title = T(document.title);
}

// Language change reloads the window: every T() runs again with the new language.
function setupLang() {
  document.querySelectorAll('#lang-seg button').forEach((b) => {
    b.classList.toggle('active', b.dataset.lang === LANG);
    b.addEventListener('click', () => {
      if (b.dataset.lang === LANG) return;
      pref('lang', b.dataset.lang);
      keepPlace();
      portal.setLang(b.dataset.lang).then(() => location.reload());
    });
  });
  portal.setLang(LANG); // main process (tray, notifications, login window) follows the same language
}

function setTheme(mode) {
  pref('theme', mode);
  portal.theme(mode);
  document.querySelectorAll('#theme-seg button').forEach((b) => b.classList.toggle('active', b.dataset.theme === mode));
  slide($('#theme-seg'));
}

// A language change that reloads the UI comes back to the same tab with
// settings open. Timestamped, so a change that didn't reload (same theme after all) can't resurface later.
const keepPlace = () => pref('resume', `${views[current].parent || current} ${Date.now()}`);
function resumePlace() {
  const [view, at] = (pref('resume') || '').split(' ');
  if (!views[view] || Date.now() - at > 10000) return;
  pref('resume', '');
  current = view;
  requestAnimationFrame(() => $('#settings').showPopover());
}

function setAccent(color) {
  pref('accent', color);
  document.documentElement.style.setProperty('--accent-base', color);
  document.querySelectorAll('#accents button').forEach((b) => b.classList.toggle('active', b.dataset.c === color));
}

function applyStyle(style) {
  const glass = style === 'glass';
  for (const button of document.querySelectorAll('#styles button')) {
    button.setAttribute('aria-pressed', String(button.dataset.style === (glass ? 'glass' : 'classic')));
  }
  $('#glass-opacity').hidden = !glass;
  liquidGlass.apply(glass, $('#glass-opacity input').checked);
  if (glass) slide($('#tabbar'));
}

new ResizeObserver(() => {
  if (document.documentElement.hasAttribute('data-glass')) slide($('#tabbar'));
}).observe($('#tabbar'));

for (const button of document.querySelectorAll('#styles button')) {
  button.addEventListener('click', () => {
    pref('interfaceStyle', button.dataset.style);
    applyStyle(button.dataset.style);
  });
}
$('#glass-opacity input').addEventListener('change', (event) => {
  pref('glassOpaque', event.target.checked ? '1' : '');
  applyStyle('glass');
});

// Keep the saved choice independent of the OS motion preference and app visibility.
function setupSnow() {
  const options = $('#snow-options');
  const layer = $('#snowfall');
  const saved = pref('snow');
  const choice = [...options.querySelectorAll('input')].find(input => input.value === saved);
  (choice || options.querySelector('[value=both]')).checked = true;

  function update() {
    const mode = options.querySelector(':checked').value;
    const falling = mode === 'falling' || mode === 'both';
    document.documentElement.toggleAttribute('data-winter', mode === 'static' || mode === 'both');
    $('#snow-paused').hidden = !falling || !calm.matches;
    layer.hidden = !falling || calm.matches || document.hidden;
    if (layer.hidden) {
      layer.replaceChildren();
    } else if (!layer.childElementCount) {
      // Stagger a fixed number of small transform animations, with no frame loop.
      for (let i = 0; i < 18; i++) {
        const flake = i % 3 ? h('span') : icon('snowflake');
        flake.style.left = (i + .5) * 100 / 18 + '%';
        flake.style.animationDuration = (13 + (i * 3) % 8) + 's';
        flake.style.animationDelay = -(i * 7.3 % 17) + 's';
        layer.append(flake);
      }
    }
  }
  options.addEventListener('change', event => {
    pref('snow', event.target.value);
    update();
  });
  calm.addEventListener('change', update);
  document.addEventListener('visibilitychange', update);
  update();
}

// Below 1100 px (a tablet held upright, a small window) the sidebar starts collapsed to icons, so the
// content keeps its width; toggling there doesn't change the saved choice for wide screens.
const narrowMq = matchMedia('(min-width: 760px) and (max-width: 1099px)');
function toggleCollapse() {
  const on = document.body.classList.toggle('collapsed');
  if (!narrowMq.matches) pref('collapsed', on ? '1' : '');
}
narrowMq.addEventListener('change', () => document.body.classList.toggle('collapsed', narrowMq.matches || !!pref('collapsed')));

$('#accents').append(...ACCENTS.map((c) => h('button', { 'data-c': c, style: `--c:${c}`, title: c, onclick: () => setAccent(c) })));
document.querySelectorAll('#theme-seg button').forEach((b) => b.addEventListener('click', () => {
  setTheme(b.dataset.theme);
}));
$('#settings').addEventListener('toggle', (e) => {
  if (e.newState === 'open') e.currentTarget.querySelectorAll('.seg').forEach(slide);
});
$('#collapse').addEventListener('click', toggleCollapse);
async function logout() {
  $('#settings').hidePopover();
  forgetUser();
  tools();
  swap(skeleton(views[current].sk), true);
  try { await portal.logout(); }
  catch (e) { return swap(errorBox(e, logout), true); }
  show(current === 'course' ? 'courses' : current, true);
}
$('#logout').addEventListener('click', logout);

// ---- shortcuts (by physical key, so they work in the Russian layout too); ⌘ on macOS, Ctrl elsewhere ----

const IS_MAC = portal.platform === 'darwin';
if (IS_MAC) document.body.classList.add('mac');

// Static labels say "Ctrl K" / "(Ctrl+1)"; on macOS show ⌘ instead.
function macLabels() {
  if (!IS_MAC) return;
  for (const el of document.querySelectorAll('kbd')) el.textContent = el.textContent.replace(/^Ctrl\s*/, '⌘');
  for (const el of document.querySelectorAll('[title]')) el.title = el.title.replace(/Ctrl\+/g, '⌘');
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !document.querySelector('dialog[open], :popover-open')) $('#content .split.detail .split-back')?.click();
  if (!(IS_MAC ? e.metaKey : e.ctrlKey)) return;
  const tab = e.code.startsWith('Digit') && document.querySelectorAll('#nav [data-view]')[Number(e.code.slice(5)) - 1]?.dataset.view; // Ctrl+N = Nth sidebar tab
  const act = {
    KeyK: openPalette,
    KeyR: () => retry(current),
    KeyB: toggleCollapse,
  }[e.code] || (tab && (() => show(tab)));
  if (act) { e.preventDefault(); act(); }
});

document.querySelectorAll('#nav [data-view], #tabbar [data-view]').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

// Phones: Ещё opens the sidebar as a sheet; any button in it or a tap outside closes it.
$('#more').addEventListener('click', () => { document.body.classList.toggle('sheet'); slide($('#nav')); });
$('#side-backdrop').addEventListener('click', () => document.body.classList.remove('sheet'));

// Popovers (Settings, profile, menus) close on a tap outside, and the browser then also delivers that tap to
// whatever is under it (a chat, a course). While one is open, and until its close has settled, a clear
// layer takes those taps instead. Same for the Ещё sheet while it slides away.
const shield = h('div', { id: 'shield' });
document.body.append(shield);
let unshield;
const shieldOn = () => { clearTimeout(unshield); shield.classList.add('on'); };
const shieldOff = () => { clearTimeout(unshield); unshield = setTimeout(() => { if (!document.querySelector(':popover-open')) shield.classList.remove('on'); }, 400); };
document.addEventListener('toggle', (e) => { if (e.target.popover) (e.newState === 'open' ? shieldOn : shieldOff)(); }, true);
shield.addEventListener('click', () => document.querySelector(':popover-open')?.hidePopover());
let sheetOpen = false;
new MutationObserver(() => {
  const now = document.body.classList.contains('sheet');
  if (sheetOpen && !now) { shieldOn(); shieldOff(); } // the sheet just closed
  sheetOpen = now;
})
  .observe(document.body, { attributes: true, attributeFilter: ['class'] });

// Phones: drag the Ещё sheet down to close it (far or fast enough); otherwise it springs back.
(() => {
  const side = $('#side');
  let start = null;
  side.addEventListener('touchstart', (e) => {
    if (!document.body.classList.contains('sheet') || side.scrollTop > 0) return;
    start = { y: e.touches[0].clientY, t: e.timeStamp, dy: 0 };
  }, { passive: true });
  side.addEventListener('touchmove', (e) => {
    if (!start) return;
    start.dy = Math.max(0, e.touches[0].clientY - start.y);
    if (!start.dy) return;
    e.preventDefault(); // pulling down at the top drags the sheet, not the page
    side.style.transition = 'none';
    side.style.transform = `translateY(${start.dy}px)`;
  }, { passive: false });
  side.addEventListener('touchend', (e) => {
    if (!start) return;
    const { dy, t } = start;
    start = null;
    side.style.transition = '';
    side.style.transform = '';
    if (dy > 110 || dy / Math.max(1, e.timeStamp - t) > 0.6) document.body.classList.remove('sheet');
  });
})();
$('#side').addEventListener('click', (e) => { if (e.target.closest('button')) document.body.classList.remove('sheet'); });
// Phones show list or detail (app.css): tapping a notification/conversation switches to the detail.
// .moved: from now on the switch slides (app.css), but not the list's first appearance.
$('#content').addEventListener('click', (e) => {
  const split = e.target.closest('.split .inbox-item.sel:not(.dragging)')?.closest('.split'); // no .sel: it was just closed
  if (!split) return;
  split.classList.add('detail', 'moved');
  if (current === 'messages') chatLive?.markOpen();
});

// Android back: close the top layer (dialog, popover, sheet), then go up a level, then leave the app.
portal.onBack?.(() => {
  const dlg = [...document.querySelectorAll('dialog[open]')].pop();
  if (dlg?.id === 'welcome') return; // only "Принимаю" closes it
  const pop = document.querySelector(':popover-open');
  if (dlg && !dlg.contains(pop)) return dlg.close();
  if (pop) return pop.hidePopover();
  if (document.body.classList.contains('sheet')) return document.body.classList.remove('sheet');
  if (current === 'about') return show(aboutReturn);
  const back = $('#content .split.detail .split-back');
  if (back) return back.click();
  if (views[current].parent) return show(views[current].parent);
  if (current !== 'today') return show('today');
  portal.minimize();
});
$('#refresh').addEventListener('click', () => retry(current));

if (pref('collapsed') || narrowMq.matches) document.body.classList.add('collapsed');
setAccent(ACCENTS.includes(pref('accent')) ? pref('accent') : ACCENTS[0]);
$('#glass-opacity input').checked = pref('glassOpaque') === '1';
applyStyle(pref('interfaceStyle'));
setupSnow();
translateStatic();
macLabels();
setupLang();
setTheme(pref('theme') || 'system');
resumePlace();
show(current);
// Warm the portal's slow first calendar request (and the saved copy) in the background.
setTimeout(() => { if (!cache.calendar) loadMonth(new Date().getFullYear(), new Date().getMonth()).catch(() => {}); }, 15000);
firstRunNotice();
$('#about-btn').addEventListener('click', () => show('about'));
$('#about-back').addEventListener('click', () => show(aboutReturn));

// Keep the Today "now / next pair" banner live without re-rendering the whole screen.
setInterval(() => {
  const old = $('#content .hero');
  if (current !== 'today' || !old || !cache.today || document.hidden) return;
  const fresh = hero(allPairs(cache.today.weeks));
  fresh.classList.add('tick');
  fresh.style.animation = 'none';
  old.replaceWith(fresh);
}, 30_000);
