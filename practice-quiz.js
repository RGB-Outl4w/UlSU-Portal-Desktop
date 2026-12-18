(() => {
  const dialog = document.querySelector('#practice');
  const practice = document.querySelector('#practice-open');
  const studio = 'https://developers.sber.ru/studio/workspaces/my-space/get/gigachat-api';
  const guide = 'https://developers.sber.ru/docs/ru/gigachat/quickstart/ind-create-project';
  const errors = {
    'invalid-key': 'Вставьте Authorization Key из настроек проекта GigaChat API.',
    auth: 'GigaChat отклонил ключ. Проверьте проект и личную область GIGACHAT_API_PERS.',
    quota: 'GigaChat ограничил запросы. Проверьте лимиты в Sber Studio и повторите позже.',
    tls: 'Не удалось проверить сертификат GigaChat. Проверьте дату устройства и версию приложения.',
    network: 'Не удалось связаться с GigaChat. Проверьте подключение и повторите попытку.',
    response: 'Ответ GigaChat не удалось обработать. Повторите попытку или проверьте ответ офлайн.',
    rejected: 'GigaChat отклонил запрос (HTTP {0}).',
    storage: 'Не удалось использовать защищённое хранилище. Удалите сохранённый ключ и попробуйте подключить его снова.',
    busy: 'Дождитесь завершения предыдущего запроса.',
    disconnected: 'Сначала подключите GigaChat.',
    cancelled: 'Запрос остановлен.',
  };
  window.gigaErrorText = result => T(errors[result.error] || errors.network, result.status);
  const call = (action, data) => portal.gigaChat(action, data).catch(() => ({ error: 'network' }));

  practice.addEventListener('click', () => open());
  $('#gigachat-open').addEventListener('click', () => open({ setupOnly: true }));
  window.openQuizAssistantSetup = (trigger, study = false) => open({ setupOnly: true, trigger, study });

  async function open({ setupOnly = false, study = false, trigger = $('[popovertarget="settings"]') } = {}) {
    if (dialog.open) return;
    const settings = $('#settings');
    if (settings.matches(':popover-open')) settings.hidePopover();
    const button = (label, run, className = 'tool-btn') => h('button', { type: 'button', class: className, onclick: run }, T(label));
    const node = (label, attrs = {}) => h('p', attrs, T(label));
    const close = h('button', { class: 'icon-btn', autofocus: '', type: 'button',
      'aria-label': T('Закрыть (Esc)'), onclick: () => dialog.close() }, '✕');
    const title = h('div', { class: 'reader-bar' }, h('h2', { id: 'practice-title' },
      T(setupOnly ? 'Настройка GigaChat' : 'Тренировочный тест')), close);
    const body = h('div', { class: 'study-body' }, node('Загрузка…', { role: 'status' }));
    dialog.replaceChildren(title, body);
    dialog.showModal();

    let active = true;
    let pending = false;
    dialog.addEventListener('close', () => {
      active = false;
      if (pending) call('cancel');
      const password = body.querySelector('input[type="password"]');
      if (password) password.value = '';
      // Keep the closing dialog's contents in place until the top-layer transition ends.
      Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished)).then(() => {
        if (!dialog.open && dialog.firstChild === title) dialog.replaceChildren();
      });
      trigger?.focus();
    }, { once: true });
    const { pages } = setupOnly ? { pages: [] } : await call('quiz', { lang: LANG });
    if (!active || !dialog.open) return;
    if (!setupOnly && !pages?.length) {
      body.replaceChildren(node('Тренировочный тест недоступен.', { role: 'status' }));
      return;
    }

    let pageIndex = 0;
    let connected = false;
    let canRemove = false;
    const selected = pages.map(() => new Set());
    const suggestions = new Map();
    const pageStatus = h('p', { class: 'sub', role: 'status' });
    const questions = h('fieldset', { class: 'practice-question' });
    const localReview = h('div', { role: 'status', class: 'practice-result' });
    const modelReview = h('div', { role: 'status', class: 'practice-result giga-result' });
    const connection = h('p', { class: 'sub' });
    const status = h('p', { class: 'sub', role: 'status' });
    const prompt = h('pre', { class: 'giga-preview' });
    const key = h('input', { type: 'password', maxlength: 512, autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off' });
    const connect = h('button', { type: 'submit', class: 'btn giga-button' }, T('Проверить ключ и подключить'));
    const disconnect = button('Отключить GigaChat', async () => {
      const result = await run('disconnect');
      if (!result || result.error) return;
      connected = canRemove = false;
      suggestions.clear();
      modelReview.replaceChildren();
      status.textContent = T('GigaChat отключён.');
      controls();
    });
    const form = h('form', { class: 'giga-form', onsubmit: async (event) => {
      event.preventDefault();
      const value = key.value.trim();
      key.value = '';
      const result = await run('connect', { key: value }, 'Подключение к GigaChat…');
      if (!result || result.error) return;
      connected = canRemove = result.connected;
      suggestions.clear();
      modelReview.replaceChildren();
      status.textContent = T('GigaChat готов к работе.');
      controls();
    } }, h('label', { class: 'study-field' }, 'Authorization Key', key),
    h('div', { class: 'study-actions' }, connect, disconnect));
    const previous = button('Предыдущий вопрос', () => showPage(pageIndex - 1));
    const next = button('Следующий вопрос', () => showPage(pageIndex + 1));
    const check = button('Проверить офлайн', () => {
      const page = pages[pageIndex];
      const picks = selected[pageIndex];
      const correct = picks.size === page.answer.length && page.answer.every((index) => picks.has(index));
      renderResult(localReview, correct ? 'Правильно!' : 'Ответы для самопроверки', page.answer, page.explanation);
    });
    const ask = button('Спросить GigaChat', async () => {
      modelReview.replaceChildren();
      const result = await run('review', { lang: LANG, page: pageIndex }, 'Запрос к GigaChat…');
      if (!result || result.error) return;
      suggestions.set(pageIndex, result);
      renderGigaReply(result);
      controls();
    }, 'btn giga-button');
    const stop = button('Остановить запрос', () => call('cancel'));
    const setup = h('details', { class: 'giga-setup' }, h('summary', {}, T('Как подключить GigaChat')),
      h('ol', {}, [
        'Откройте Sber Studio в браузере и войдите через Сбер ID.',
        'Создайте проект GigaChat API для физлица и проверьте, что Scope указан как GIGACHAT_API_PERS. Использование учитывается на вашем тарифе.',
        'В проекте откройте «Настройки API» → «Получить ключ». Скопируйте Authorization Key и вставьте его ниже.',
      ].map((line) => h('li', {}, T(line)))),
      h('p', {}, h('strong', {}, T('Сбер показывает Authorization Key только один раз. Если хотите подключить другое устройство, сохраните ключ в менеджере паролей, прежде чем закрыть окно Сбера.'))),
      h('div', { class: 'study-actions' },
        button('Открыть Sber Studio', () => portal.open(studio)), button('Инструкция Сбера', () => portal.open(guide))),
      form, node('Приложение хранит ключ на этом устройстве в зашифрованном виде. Вход в Сбер выполняется в браузере.', { class: 'sub' }));
    setup.open = setupOnly;
    if (setupOnly) {
      body.replaceChildren(node(study ? 'Подключите личный ключ и закройте это окно, чтобы вернуться к промту.'
        : 'Подключите личный ключ GigaChat, чтобы получать подсказки к тестам. Начните попытку в Moodle и откройте кнопку AI.', { class: 'sub' }),
        h('section', { class: 'giga-panel' }, connection, setup, status,
          h('div', { class: 'study-actions' }, stop)));
    } else body.replaceChildren(node('Учебные вопросы вымышлены. Проверка ответов работает офлайн.', { class: 'sub' }),
      pageStatus, questions, h('div', { class: 'study-actions' }, check, previous, next), localReview,
      h('section', { class: 'giga-panel', 'aria-labelledby': 'giga-title' },
        h('div', { class: 'giga-heading' }, h('h3', { id: 'giga-title' }, 'GigaChat'), h('span', {}, T('Личный ключ API'))),
        connection, setup, node('GigaChat получит только вымышленный вопрос и варианты ответа. Ваш выбор и данные портала останутся на устройстве.', { class: 'sub' }),
        h('details', {}, h('summary', {}, T('Что будет отправлено в GigaChat')), prompt),
        h('div', { class: 'study-actions' }, ask, stop), status, modelReview));

    function renderResult(container, heading, choices, explanation) {
      const page = pages[pageIndex];
      container.replaceChildren(h('strong', {}, T(heading)), choices.length
        ? h('ul', {}, choices.map((index) => h('li', {}, page.options[index])))
        : node('GigaChat не выбрал вариант.'), explanation ? h('p', { class: 'practice-explanation' }, explanation) : null);
    }

    function renderGigaReply(reply) {
      if (reply.choices) {
        renderResult(modelReview, 'Предложение GigaChat', reply.choices, reply.explanation);
      } else {
        modelReview.replaceChildren(h('strong', {}, T('Ответ GigaChat')),
          reply.message ? h('pre', { class: 'giga-preview' }, reply.message) : node('GigaChat не вернул текст.'),
          reply.message ? node('Варианты ответа не удалось сопоставить.', { class: 'sub' }) : null);
      }
      if (reply.incomplete) modelReview.append(node('GigaChat достиг лимита длины ответа.', { class: 'sub' }));
      if (reply.filtered) modelReview.append(node('GigaChat ограничил содержимое ответа.', { class: 'sub' }));
      if (reply.tokens != null) modelReview.append(h('p', { class: 'sub giga-usage' }, T('Токенов по данным GigaChat: {0}', reply.tokens)));
    }

    function controls() {
      previous.disabled = pending || pageIndex === 0;
      next.disabled = pending || pageIndex === pages.length - 1;
      ask.disabled = pending || !connected || suggestions.has(pageIndex);
      key.disabled = connect.disabled = disconnect.disabled = pending;
      disconnect.hidden = !canRemove;
      stop.hidden = !pending;
      connection.closest('.giga-panel')?.toggleAttribute('data-working', pending);
      check.disabled = !selected[pageIndex]?.size;
      prompt.textContent = pages[pageIndex]?.prompt ?? '';
      connection.textContent = T(connected ? 'GigaChat подключён на этом устройстве.' : 'Подключите личный ключ, чтобы запросить объяснение у GigaChat.');
    }

    async function run(action, data, message) {
      if (pending) return undefined;
      pending = true;
      status.textContent = message ? T(message) : '';
      controls();
      const result = await call(action, data);
      if (!active || !dialog.open) return undefined;
      pending = false;
      status.textContent = result.error ? T(errors[result.error] || 'Тренировочный тест недоступен.', result.status) : '';
      controls();
      return result;
    }

    function showPage(index) {
      pageIndex = index;
      const page = pages[index];
      const picks = selected[index];
      const single = page.answer.length === 1;
      pageStatus.textContent = T('Вопрос {0} из {1}', index + 1, pages.length);
      questions.replaceChildren(h('legend', {}, page.question),
        node(single ? 'Выберите один вариант.' : 'Выберите все подходящие варианты.', { class: 'sub' }),
        h('div', { class: 'practice-options' }, page.options.map((option, i) => {
          const input = h('input', { name: 'practice-answer', type: single ? 'radio' : 'checkbox' });
          input.checked = picks.has(i);
          input.onchange = () => {
            if (single) picks.clear();
            if (input.checked) picks.add(i); else picks.delete(i);
            localReview.replaceChildren();
            controls();
          };
          return h('label', { class: 'study-row' }, input, option);
        })));
      localReview.replaceChildren();
      modelReview.replaceChildren();
      const saved = suggestions.get(pageIndex);
      if (saved) renderGigaReply(saved);
      status.textContent = '';
      controls();
    }

    if (setupOnly) controls(); else showPage(0);
    const result = await call('status');
    if (!active || !dialog.open || pending) return;
    connected = Boolean(result.connected);
    canRemove = connected || result.error === 'storage';
    if (result.error) status.textContent = T(errors[result.error] || 'Тренировочный тест недоступен.');
    controls();
  }
})();
