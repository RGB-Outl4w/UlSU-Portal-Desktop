# Changelog / История изменений

## 1.3.5 — New Year’s Eve Update · Новогоднее обновление — 2026-12-30

### English

Happy New Year! Snow has arrived in UlSU Portal. The New Year’s Eve Update also makes large courses lighter to open and improves session recovery after restarting the app.

- **Winter decorations.** Both snow effects are on by default in Classic and Liquid Glass. Choose Off, Static, Falling or Both in **Settings → Snow**. Reduce Motion pauses snowfall.
- **Mobile layout.** The app background extends behind the system bars on Android and iOS. The clock, navigation controls and gesture area stay available.
- **Performance.** Closed course sections load their contents on demand. Search starts indexing after two characters and stops when closed. Chats, images, downloads and study previews use fewer repeated requests and copies.
- **Sign-in and privacy.** Desktop and iOS restore saved portal sessions after restart. The university can still end a session early. Sign-in and MAX codes stay on the university form. Logout clears saved account data and cancels outstanding reads.

**Installation.** Use the Windows installer, the Mac DMG for your chip or the signed Android APK. Install the APK over 1.3.4 or either public beta to keep your data. Verify downloads against `SHA256SUMS.txt` before installing or signing.

**Experimental iOS 17+ support.** The arm64 IPA is **unsigned**. [Sign it with ESign or a comparable tool](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/blob/v1.3.5/docs/IOS.md) using your own valid certificate and matching provisioning profile. A tester signed an earlier beta with ESign and installed it on a physical iPhone. Installation of this exact build, live portal login and session recovery still need device confirmation. Signing and expiry are separate from UlSU Portal. There is no App Store or TestFlight distribution.

On iOS, message checks run only while the app is active. Scheduled alerts, the Android timetable widget and live quiz assistance are unavailable. Use the university portal for graded quizzes and submissions.

### Русский

С наступающим Новым годом! В УлГУ Портале пошёл снег. В новогоднем обновлении большие курсы открываются быстрее, а приложение лучше сохраняет вход после перезапуска.

- **Зимнее оформление.** В классической теме и Liquid Glass по умолчанию включены оба эффекта. В разделе **Настройки → Снег** можно оставить только статичный снег, только снегопад, оба эффекта или отключить их. Системное уменьшение движения приостанавливает снегопад.
- **На телефоне.** Фон приложения на Android и iOS продолжается под системными панелями. Часы, кнопки навигации и область жестов остаются доступными.
- **Производительность.** Содержимое свёрнутых разделов курса отображается по мере раскрытия. Поиск начинает строить индекс после двух символов и останавливается при закрытии. В чатах, загрузках файлов и помощнике по учёбе стало меньше повторных запросов и копирования данных.
- **Вход и конфиденциальность.** На компьютере и iOS приложение восстанавливает сохранённую сессию после перезапуска. Университет может завершить её раньше. Пароль и код MAX вводятся на странице университета. При выходе приложение очищает данные учётной записи и отменяет незавершённое чтение.

**Установка.** Выберите установщик для Windows, DMG для своего процессора Mac или подписанный APK для Android. Установите APK поверх 1.3.4 или любой из двух публичных бета-версий, чтобы сохранить данные. Перед установкой или подписью сверьте хеш файла с `SHA256SUMS.txt`.

**Экспериментальная версия для iOS 17+.** IPA для arm64 поставляется **без подписи**. [Подпишите его в ESign или аналогичном приложении](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/blob/v1.3.5/docs/IOS.md#установка-на-ios) своим действующим сертификатом с подходящим профилем. Во время бета-тестирования приложение успешно подписали в ESign и установили на реальный iPhone. Установку именно этой сборки, вход на портал и восстановление сессии ещё нужно проверить на устройстве. Подпись и срок её действия не зависят от УлГУ Портала. Через App Store и TestFlight приложение не распространяется.

На iOS сообщения проверяются только при активном приложении. Фоновые уведомления по расписанию, виджет Android и подсказки во время реального теста недоступны. Проходите тесты на оценку и отправляйте задания на портале университета.

---

## 1.3.5-beta.2 — 2026-12-29

## English

**UlSU Portal 1.3.5 Beta 2** focuses on staying signed in after restarting the app. It includes the experimental iOS port and edge-to-edge Android and iOS layouts from Beta 1.

- **iOS** — The app restores a confirmed portal session from the device-only Keychain before the first portal request. The university login and MAX pages now use the app’s styling. Passwords and MAX codes stay on the university form.
- **macOS and Windows** — The app saves the session cookie as it arrives and waits for pending writes on quit. Unrelated service errors should trigger fewer sign-in prompts.
- **Session limits** — The app remembers a session locally for up to 30 days. The university can end it sooner. Sign in again if needed after upgrading. Logging out clears the saved session.
- **Installation** — The iOS 17+ arm64 IPA is **unsigned**. [Sign it with ESign or a comparable tool](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/blob/v1.3.5-beta.2/docs/IOS.md) using your own valid certificate and matching provisioning profile. Keep the same signing team and app ID when updating. Signing and expiry are external to UlSU Portal. The signed Android APK updates public v1.3.4 and Beta 1 in place. If you installed the higher-numbered internal candidate, wait for a higher build to preserve your data.
- **Testing** — Synthetic restart checks passed on macOS and iPhone Simulator. A tester successfully signed the iOS beta with ESign and installed it on a physical iPhone. Live sign-in and session recovery in Beta 2 still need verification. iOS checks messages only while active. Scheduled background alerts, Android widgets and live quiz assistance are unavailable on iOS. Use the portal for real tests and submissions.

Check downloads against `SHA256SUMS.txt` before installing or signing. [Stable downloads](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/releases/latest) remain separate.

## Русский

**UlSU Portal 1.3.5 Бета 2** улучшает сохранение входа после перезапуска приложения. В сборке остаются экспериментальная версия для iOS и интерфейс от края до края экрана на Android и iOS из первой беты.

- **iOS** — Приложение восстанавливает подтверждённую сессию из связки ключей этого устройства до первого запроса к порталу. Страницы входа и подтверждения через MAX теперь оформлены в стиле приложения. Пароль и код MAX вводятся на странице университета.
- **macOS и Windows** — Приложение сохраняет cookie сессии сразу после получения и дожидается записи при выходе. Посторонние ошибки сервисов реже приводят к повторному запросу входа.
- **Срок действия** — Сессия хранится на устройстве до 30 дней. Университет может завершить её раньше. После обновления может понадобиться повторный вход. При выходе из аккаунта сохранённая сессия удаляется.
- **Установка** — IPA для iOS 17+ и arm64 поставляется **без подписи**. [Подпишите его в ESign или аналогичном приложении](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/blob/v1.3.5-beta.2/docs/IOS.md#установка-на-ios) своим действующим сертификатом с подходящим профилем. При обновлении сохраните прежние Team ID и идентификатор приложения. Срок действия подписи не зависит от UlSU Portal. Подписанный APK обновляет публичную версию 1.3.4 и Бету 1 без переустановки. Если установлена внутренняя сборка с более высоким кодом версии, дождитесь следующей сборки с большим кодом, чтобы сохранить данные.
- **Проверка** — Тесты перезапуска с искусственными данными прошли на macOS и в симуляторе iPhone. Во время тестирования бета-версию для iOS успешно подписали в ESign и установили на реальный iPhone. Вход на портал и восстановление сессии в Бете 2 ещё нужно проверить с реальной учётной записью. На iOS сообщения проверяются только при активном приложении. Фоновые уведомления по расписанию, виджеты Android и подсказки во время реального теста недоступны. Проходите тесты и отправляйте задания на самом портале.

Перед установкой или подписью сверьте хеш файла с `SHA256SUMS.txt`. [Стабильная версия](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/releases/latest) доступна отдельно.

## 1.3.5-beta.1 — 2026-12-26

## English

**UlSU Portal 1.3.5 Beta 1** introduces an experimental iOS 17+ port. On Android and iOS, Classic and Liquid Glass now extend behind the system bars. The clock, connectivity indicators and navigation controls remain visible. Headers, dialogs and bottom navigation account for cutouts and the keyboard.

- **iPhone** — The arm64 device IPA is **unsigned**. [Sign it yourself with ESign or a comparable tool](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/blob/v1.3.5-beta.1/docs/IOS.md) using your own valid certificate and matching provisioning profile. This is a sideloading beta outside the App Store and TestFlight. Signing, renewal and expiry are external to UlSU Portal.
- **Validation limits** — Physical iPhone installation, ESign compatibility, live portal login and session recovery remain unverified. iOS checks messages in the foreground only. Scheduled background alerts, the Android timetable widget and live quiz suggestions are unavailable on iOS. Optional GigaChat practice and study features still need live testing. Use the portal itself for real quizzes and submissions.
- **Android** — The signed APK updates public v1.3.4 in place. The earlier internal 1.3.5 candidate has a higher version code. Android will reject this beta over that build. Keep your data and wait for a higher build if you installed that candidate.
- **Desktop** — Choose the Windows installer or the Mac build for Intel (x64) or Apple Silicon (arm64). The Windows installer is unsigned and the Mac builds are ad hoc signed and unnotarized.

Check the downloaded file against `SHA256SUMS.txt` before installing or signing. [Stable downloads](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/releases/latest) remain separate.

## Русский

**UlSU Portal 1.3.5 Бета 1** — первая экспериментальная версия для iOS 17 и новее. На Android и iOS фон классического интерфейса и Liquid Glass продолжается под системными панелями. Часы, индикаторы связи и элементы навигации остаются видимыми. Заголовки, диалоги и нижняя панель учитывают вырезы экрана и клавиатуру.

- **iPhone** — IPA для устройств arm64 поставляется **без подписи**. [Подпишите его самостоятельно в ESign или аналогичном приложении](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/blob/v1.3.5-beta.1/docs/IOS.md#установка-на-ios) с помощью своего действующего сертификата и подходящего профиля подготовки. Бета устанавливается вне App Store и TestFlight. Подпись, продление и срок действия сертификата зависят от выбранного способа установки.
- **Ограничения** — Установка на реальный iPhone, совместимость с ESign, вход на портал и восстановление сессии ещё не проверены. На iOS сообщения проверяются только при активном приложении. Фоновые уведомления по расписанию, виджет Android и подсказки во время реального теста недоступны. Помощник GigaChat для тренировки и учёбы требует проверки с подключённым аккаунтом. Проходите тесты и отправляйте задания на самом портале.
- **Android** — Подписанный APK обновляет публичную версию 1.3.4 без переустановки. У предыдущей внутренней сборки 1.3.5 код версии выше. Поверх неё Android установить бету не даст. Чтобы сохранить данные, дождитесь сборки с более высоким кодом.
- **Компьютер** — Выберите установщик Windows либо сборку для Mac с Intel (x64) или Apple Silicon (arm64). Установщик Windows без подписи. У сборок macOS локальная подпись ad hoc, проверку Apple они не проходили.

Перед установкой или подписью сверьте хеш файла с `SHA256SUMS.txt`. [Стабильная версия](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/releases/latest) доступна отдельно.

## 1.3.4 — 2026-12-21

**English**
- Choose Liquid Glass in Settings → Interface style. Classic stays selected by default. Both styles follow your preferred accent and light, dark or system theme.
- Liquid Glass adds translucent navigation, dashboard and editing controls, course cards, materials, chat bubbles and dialogs. On desktop, highlights fade smoothly between cards.
- Turn on Reduce transparency for more opaque surfaces. The interface also respects reduced motion.

**Русский**
- В настройках появился раздел «Стиль интерфейса». Здесь можно выбрать Liquid Glass. По умолчанию остаётся классический стиль. Оба стиля сохраняют выбранный акцент и поддерживают светлую, тёмную и системную темы.
- Полупрозрачное оформление получили навигация, блоки «Сегодня» и их настройка, карточки курсов, материалы, сообщения и диалоги. На компьютере подсветка плавно переходит с одной карточки на другую.
- Чтобы сделать панели плотнее, включите «Уменьшить прозрачность». Интерфейс также учитывает системную настройку уменьшения движения.

## 1.3.3 — 2026-12-19

**English**
- Study Assistant can recover text from some damaged PDFs, read plain text and accept pasted excerpts after extraction failures. You can review, edit and explicitly send a study prompt to your personal GigaChat account.
- Switch tasks without losing edited prompts. Copy or save answers from the current session, check the prompt length and open GigaChat setup directly from the assistant.
- New motion highlights extraction, GigaChat requests and incoming answers. Reduced motion also covers dialog backdrops.
- If Moodle reports a database read error during a quiz, Retry opens the quiz overview or dashboard without resending answers or starting an attempt. Check the timer and continue the existing attempt if available.
- Notification checks now keep the current session when Moodle reports a database read error.

**Русский**
- ИИ-помощник читает обычный текст, восстанавливает текст некоторых повреждённых PDF и позволяет вставить фрагмент вручную при ошибке извлечения. Учебный промт можно проверить, отредактировать и отправить в GigaChat с личным ключом.
- При смене задания сохраняются черновики промтов. До закрытия окна можно скопировать или сохранить ответы. В помощнике появились индикатор длины промта и кнопка настройки GigaChat.
- Новые анимации показывают извлечение текста, запрос к GigaChat и появление ответа. Режим уменьшения движения действует и на фон диалогов.
- При ошибке чтения базы данных Moodle кнопка «Повторить» откроет страницу теста или личный кабинет без повторной отправки ответов и без начала новой попытки. Проверьте таймер и по возможности продолжите текущую попытку.
- При ошибке чтения базы данных во время проверки уведомлений приложение сохраняет текущий сеанс.

## 1.3.2 — 2026-12-14

**English**
- If GigaChat cuts off an explanation, the quiz assistant can still show a complete selection after validating it against the available options. Recovery uses no extra request.
- Choice and matching questions now allow up to 160 output tokens. Short written answers keep the 80-token limit.

**Русский**
- Если пояснение GigaChat оборвалось, помощник по тестам проверит полностью полученный ответ по списку вариантов и покажет его без повторного запроса.
- Для вопросов с выбором вариантов и на сопоставление лимит ответа увеличен до 160 токенов. Для кратких письменных ответов он составляет 80 токенов.

## 1.3.1 — 2026-12-14

**English**
- Open **Settings → GigaChat setup** to find the connection guide and personal API key field. The **?** button beside a quiz opens the same guide.
- Fixed a blank area above the Android keyboard that covered the portal sign-in form and MAX code fields.

**Русский**
- В разделе **Настройки → Настройка GigaChat** теперь доступны инструкция по подключению и поле для личного ключа API. Кнопка **?** рядом с тестом открывает ту же инструкцию.
- Убрана пустая область над клавиатурой Android, которая перекрывала форму входа в портал и поля для кода из MAX.

## 1.3.0 — 2026-12-11

**English**
- **Stay on top of classes and deadlines.** Add the Android timetable widget for the next class, even offline. Enable deadline reminders and course grade alerts in Settings.
- **Study from course materials.** The AI Study Assistant extracts text on your device from Moodle pages and books, PDF, DOCX, and PPTX. Choose materials, preview a prompt, then copy it or export it as TXT.
- **Practice and quiz suggestions.** Check built-in questions offline. With a personal GigaChat key, preview and request help with one supported Moodle question at a time. Moodle handles answer selection and submission.
- **Reader and navigation.** Improved file loading, quiz panels, and motion. The desktop quiz panel resizes vertically. About returns you to the tab you came from.
- **Android and notifications.** Improved file picking and personal-file uploads on Android, and removed repeated titles in desktop and mobile notifications.
- **Mac requirements.** Builds use Electron 45 and require macOS 13 or later. [Electron compatibility notes](https://www.electronjs.org/blog/electron-44-0#removed-macos-12-support)

**Русский**
- **Расписание, дедлайны и оценки.** Виджет Android показывает следующую пару даже без сети. В настройках можно включить напоминания о дедлайнах и уведомления об итоговых оценках по курсам.
- **Помощь с учебными материалами.** ИИ-помощник извлекает текст на устройстве со страниц и из книг Moodle, PDF, DOCX и PPTX. Выберите материалы, проверьте промт, скопируйте его или сохраните в TXT.
- **Тренировка и подсказки к тестам.** Проверяйте встроенные вопросы офлайн. С личным ключом GigaChat можно проверить запрос и получить подсказку к одному поддерживаемому вопросу Moodle. Выбор и отправка ответов остаются в Moodle.
- **Просмотр и навигация.** Улучшены загрузка файлов, панели тестов и анимации. На компьютере высоту панели помощника можно менять. Кнопка в разделе «О приложении» возвращает на предыдущую вкладку.
- **Android и уведомления.** Улучшены выбор и загрузка личных файлов на Android, убраны повторяющиеся заголовки уведомлений на компьютере и телефоне.
- **Требования для Mac.** Сборки на Electron 45 требуют macOS 13 или новее. [Примечания Electron о совместимости](https://www.electronjs.org/blog/electron-44-0#removed-macos-12-support)

## 1.3.0-rc.1 — 2026-12-11 (release candidate)

- First release candidate for the 1.3.0 features listed above. Android supports updating from beta.9 to the release candidate.
- Первый кандидат в релиз с функциями 1.3.0, перечисленными выше. Android поддерживает обновление с beta.9 до кандидата.

## 1.3.0-beta.9 — 2026-12-11 (pre-release)

**English**
- The quiz assistant supports Moodle dropdown matching and short-answer questions. It numbers answer choices from one and leaves selections and typed answers in Moodle.
- The **?** button next to a quiz in Courses opens the GigaChat setup and personal key guide.
- The request preview starts collapsed. The refreshed panel has themed scrollbars, animated feedback, and reduced-motion support.
- On desktop, the panel stays docked and can be resized vertically. The assistant remembers the launcher's position and the panel's height between questions.

**Русский**
- Помощник поддерживает сопоставление с выпадающими списками и краткие ответы. Варианты нумеруются с единицы, а выбор и введённый текст остаются в Moodle.
- Кнопка **?** рядом с тестом в курсах открывает подключение GigaChat и инструкцию по личному ключу.
- Предпросмотр запроса свёрнут по умолчанию. В обновлённой панели есть полосы прокрутки в цветах темы и анимации с учётом настройки уменьшенного движения.
- На компьютере панель закреплена в углу и меняет высоту. Помощник запоминает положение кнопки и высоту панели при переходе между вопросами.

## 1.3.0-beta.8 — 2026-12-10 (pre-release)

**English**
- Study Assistant extraction keeps labeled PDF text boxes separate and rejoins some words split across lines within a label.
- Added a document-loading animation and Study Assistant panel transitions that respect reduced-motion settings.
- Added an offline practice quiz and optional GigaChat suggestions using a personal API key, with setup instructions in the app.
- Added an opt-in quiz assistant to Moodle attempt windows on desktop and Android. Preview one supported question, then request a GigaChat suggestion using your personal key. Moodle's controls remain manual.
- The draggable quiz launcher uses the app's accent color, chooses contrasting text, and gives feedback when pressed or dragged.

**Русский**
- При извлечении текста из PDF ИИ-помощник разделяет подписи в текстовых блоках и соединяет слова, разорванные переносом внутри подписи.
- Добавлены анимация загрузки документов и переходы в ИИ-помощнике с учётом настройки уменьшенного движения.
- Добавлен тренировочный тест с офлайн-проверкой и подсказками GigaChat по личному ключу API. Инструкция по подключению доступна в приложении.
- В окнах прохождения тестов Moodle на компьютере и Android доступен помощник. Перед запросом к GigaChat по личному ключу можно проверить текст одного поддерживаемого вопроса. Управление тестом остаётся ручным.
- Перетаскиваемая кнопка помощника использует выбранный цвет приложения, подбирает контрастный цвет текста и реагирует на нажатие и перетаскивание.

## 1.3.0-beta.7 — 2026-12-10 (pre-release)

- Dropdown menus follow their buttons while scrolling and close when tapped again. Study Assistant extraction joins words where the source marks a discretionary line break.
- Выпадающие меню следуют за кнопками при прокрутке и закрываются при повторном нажатии. ИИ-помощник соединяет части слова, если в источнике есть мягкий перенос.

## 1.3.0-beta.6 — 2026-12-10 (pre-release)

**English**
- The Study Assistant’s template and topic menus follow the app theme.
- PDF extraction keeps adjacent text runs together and preserves line boundaries. DOCX and PPTX extraction retains explicit line breaks, including tabs in Word text.
- Desktop notifications show repeated Moodle subjects only once.

**Русский**
- Меню шаблонов и тем ИИ-помощника используют тему приложения.
- При извлечении из PDF сохраняются границы строк и не добавляются пробелы между соседними частями слова. В DOCX и PPTX сохраняются явные переносы строк, а в Word также сохраняются табуляции.
- Уведомления на компьютере показывают повторяющийся заголовок Moodle один раз.

## 1.3.0-beta.5 — 2026-12-08 (pre-release)

- Fixed the Study Assistant dialog’s dark theme background, icon spacing, and custom instructions field.
- Исправлены фон окна ИИ-помощника в тёмной теме, отступ возле значка и размер поля для своего задания.

## 1.3.0-beta.4 — 2026-12-08 (pre-release)

**English**
- **AI Study Assistant** in Courses and the reader. Select course materials, extract text locally, preview a Russian or English study prompt, then copy it or save it as TXT. Prompts include source IDs for citations and list partial or missing text. An optional shortcut copies the prompt and opens ChatGPT for manual pasting.
- If the portal session expires during extraction, the assistant keeps available text and stops further authenticated requests.
- The Android updater explains how to respond to Play Protect scan prompts and install blocks.

**Русский**
- **ИИ-помощник по учёбе** в курсах и окне чтения. Выберите материалы, извлеките текст на устройстве, просмотрите промт на русском или английском и скопируйте его либо сохраните в TXT. Промт нумерует источники для ссылок и перечисляет пропущенные или частично прочитанные материалы. Дополнительная кнопка копирует промт и открывает ChatGPT для ручной вставки.
- Если во время извлечения истекает сессия портала, помощник сохраняет доступный текст и прекращает запросы, требующие входа.
- Экран обновления Android объясняет, что делать при запросе проверки или блокировке установки Play Защитой.

## 1.3.0-beta.3 — 2026-12-08 (pre-release)

**English**
- Android notifications show repeated Moodle subjects only once.
- The Android timetable widget has a refreshed light and dark layout with separate time and room rows.
- The download page and READMEs explain Android install permissions and how to handle Play Protect warnings.

**Русский**
- Уведомления Android больше не повторяют заголовок Moodle в тексте.
- Виджет расписания Android получил обновлённое оформление для светлой и тёмной тем, отдельные строки времени и аудитории.
- Страница загрузки и README объясняют разрешения на установку в Android и предупреждения Play Защиты.

## 1.3.0-beta.2 — 2026-12-08 (pre-release)

**English**
- Includes the Android next-class widget, deadline reminders, and course grade alerts from the beta.1 test build.
- Fixes Android personal-file uploads and uses Android’s file picker for file inputs on portal pages. Failed uploads show which file failed and let you select it again.

**Русский**
- Включены виджет следующей пары на Android, напоминания о дедлайнах и уведомления об изменениях итоговых оценок из тестовой сборки beta.1.
- Исправлена загрузка личных файлов на Android. Для выбора файлов на страницах портала используется системное окно. Если загрузка не удалась, приложение показывает имя файла и позволяет выбрать его снова.

## 1.3.0-beta.1 — 2026-11-23 (pre-release)

**English**
- **Android widget.** Add **ULSU timetable** from the home-screen widget picker. Open Schedule online once to load your timetable. The widget shows your next class offline and opens Schedule when tapped.
- **Alerts.** Enable deadline reminders or course grade alerts in Settings. Reminders cover the final 24 hours before a deadline. Grade alerts report a change after saving the first set of course grades.

**Русский**
- **Виджет Android.** Добавьте **Расписание УлГУ** на главный экран и один раз откройте раздел «Расписание» с подключением к интернету. Виджет показывает следующую пару без сети. Нажатие открывает расписание.
- **Уведомления.** В настройках можно включить напоминания в течение 24 часов до дедлайна и уведомления об изменениях итоговых оценок по курсам.

## 1.2.12 — 2026-11-21

- Updated the author credits in the app, website, and documentation.
- Обновили сведения об авторе в приложении, на сайте и в документации.

## 1.2.11 — 2026-11-17

**Phone layout fixes and a clearer empty next week.** / **Исправления для телефонов и понятная пустая следующая неделя.**

**English**
- When the portal hasn't published next week's timetable yet, Schedule, the Today tile and the calendar now say so, instead of "no classes".
- Phones: the date beside "Upcoming classes" no longer breaks onto two lines; the number tiles on Academic record and Study plan sit two per row; recent courses scroll sideways instead of shrinking; Academic record rows put "Rate" and the mark under the subject; refresh, search and month arrows are bigger to tap.
- Android: the update screen now explains what to do if Google Play Protect warns about the app.

**Русский**
- Если портал ещё не опубликовал расписание на следующую неделю, «Расписание», плитка на «Сегодня» и календарь теперь так и пишут, а не «занятий нет».
- Телефоны: дата рядом с «Ближайшие занятия» больше не переносится на две строки; плитки с цифрами в «Успеваемости» и «Учебном плане» стоят по две в ряд; недавние курсы прокручиваются вбок, а не сжимаются; в «Успеваемости» кнопка «Оценить» и отметка стоят под названием предмета; кнопки обновления, поиска и стрелки месяцев стало легче нажимать.
- Android: экран обновления подсказывает, что делать, если Google Play Защита предупредит о приложении.

## 1.2.10 — 2026-11-16

**Updates from inside the app.** / **Обновление прямо из приложения.**

**English**
- Install updates in the app: when a new version is out, the update bar and About → Updates show **Install**. The app downloads the file from GitHub with a progress bar and checks its SHA-256 checksum. Windows installs it silently and restarts the app. macOS opens the disk image to drag into Applications. Android opens its install screen; the first time, it asks you to allow installs from this app. Nothing downloads until you press the button. This works from 1.2.10 on: install 1.2.10 itself the usual way.
- Privacy policy updated (16 November 2026) to describe this.

**Русский**
- Установка обновлений в приложении: когда выходит новая версия, в полосе обновления и в разделе «О приложении → Обновления» появляется кнопка **«Установить»**. Приложение скачивает файл с GitHub, показывает ход загрузки и сверяет контрольную сумму SHA-256. Windows устанавливает его незаметно и перезапускает приложение. macOS открывает образ диска, чтобы перетащить приложение в «Программы». Android открывает экран установки; в первый раз он попросит разрешить установку из этого приложения. Пока вы не нажмёте кнопку, ничего не скачивается. Работает начиная с 1.2.10: саму 1.2.10 установите как обычно.
- Политика конфиденциальности обновлена (16 ноября 2026 г.) с описанием этого.

## 1.2.10-beta.2 — 2026-11-16 (pre-release)

**Test build for in-app updates.** / **Тестовая сборка для проверки обновления из приложения.**

- No changes from beta.1: install it from beta.1 with About → Updates → Install. / Изменений по сравнению с beta.1 нет: установите её из beta.1 через «О приложении → Обновления → Установить».

## 1.2.10-beta.1 — 2026-11-16 (pre-release)

**Updates from inside the app.** / **Обновление прямо из приложения.**

**English**
- Install updates in the app: when a new version is out, the update bar and About → Updates show **Install**. The app downloads the file from GitHub with a progress bar and checks its SHA-256 checksum. Windows installs it silently and restarts the app. macOS opens the disk image to drag into Applications. Android opens its install screen; the first time, it asks you to allow installs from this app. Nothing downloads until you press the button.
- Privacy policy updated (16 November 2026) to describe this.

**Русский**
- Установка обновлений в приложении: когда выходит новая версия, в полосе обновления и в разделе «О приложении → Обновления» появляется кнопка **«Установить»**. Приложение скачивает файл с GitHub, показывает ход загрузки и сверяет контрольную сумму SHA-256. Windows устанавливает его незаметно и перезапускает приложение. macOS открывает образ диска, чтобы перетащить приложение в «Программы». Android открывает экран установки; в первый раз он попросит разрешить установку из этого приложения. Пока вы не нажмёте кнопку, ничего не скачивается.
- Политика конфиденциальности обновлена (16 ноября 2026 г.) с описанием этого.

## 1.2.9 — 2026-11-13

**Announcements, update notices and problem reports.** / **Объявления, сообщения об обновлениях и о проблемах.**

**English**
- Announcements: a bar at the top shows short notices from the developer, for example when the portal changes and the app needs an update. The app checks at start, every hour and when you come back to it. It only reads a public list and sends no personal data. Settings → Developer announcements → Don't check turns them off.
- Update notices: the app checks for a new version every 6 hours and says when one is out, with a link to the download. Nothing downloads or installs by itself. Settings → Updates → Only on request brings back the old behaviour.
- Report a problem: About → Report a problem opens a form in the app. You can attach technical details (app version, system, recent errors without your user name) and see exactly what is sent. No account or personal data is attached. Reports can't be answered; GitHub issues are still there if you need a reply.
- Error reports: new in Settings, off by default. When switched on, the app sends its own error messages, at most 5 a day.
- Android: some portal notifications showed "null" as their text. They now show the message.
- Settings scroll on short screens.
- Privacy policy updated (13 November 2026) to describe all of the above.

**Русский**
- Объявления: вверху появилась полоса с короткими объявлениями разработчика, например когда портал изменился и приложение нужно обновить. Приложение проверяет их при запуске, раз в час и когда вы в него возвращаетесь. Оно только читает общий список и не отправляет личных данных. Настройки → Объявления разработчика → Не проверять выключает их.
- Обновления: приложение каждые 6 часов проверяет, вышла ли новая версия, и сообщает об этом со ссылкой на загрузку. Само оно ничего не скачивает и не устанавливает. Настройки → Обновления → Только по кнопке возвращает прежнее поведение.
- Сообщить о проблеме: О приложении → Сообщить о проблеме открывает форму в приложении. Можно приложить технические сведения (версия приложения, система, последние ошибки без имени пользователя) и посмотреть, что именно уйдёт. Учётная запись и личные данные не прикладываются. Ответить на сообщение нельзя; если нужен ответ, можно создать issue на GitHub.
- Отчёты об ошибках: новый пункт в настройках, по умолчанию выключен. Если включить, приложение само отправляет свои сообщения об ошибках, не больше 5 в день.
- Android: у некоторых уведомлений портала вместо текста было «null». Теперь показывается само сообщение.
- Настройки прокручиваются на невысоких экранах.
- Политика конфиденциальности обновлена (13 ноября 2026 г.) с описанием всего перечисленного.

## 1.2.9-beta.3 — 2026-11-13 (pre-release)

**Report a problem from the app.** / **Сообщения о проблемах из приложения.**

**English**
- About → Report a problem now opens a form in the app instead of GitHub. You can attach technical details (app version, system, recent error messages without your user name) and see exactly what is sent. No account or personal data is attached. Reports can't be answered; GitHub issues are still there if you need a reply.
- New in Settings: Error reports. Off by default; when switched on, the app sends its own error messages, at most 5 a day.
- Privacy policy updated (13 November 2026).

**Русский**
- О приложении → Сообщить о проблеме теперь открывает форму в приложении, а не GitHub. Можно приложить технические сведения (версия приложения, система, последние ошибки без имени пользователя) и посмотреть, что именно уйдёт. Учётная запись и личные данные не прикладываются. Ответить на сообщение нельзя; если нужен ответ, по-прежнему можно создать issue на GitHub.
- Новое в настройках: «Отчёты об ошибках». По умолчанию выключено; если включить, приложение само отправляет свои сообщения об ошибках, не больше 5 в день.
- Политика конфиденциальности обновлена (13 ноября 2026 г.).

## 1.2.9-beta.2 — 2026-11-13 (pre-release)

**English**
- Announcements now appear within an hour, or as soon as you come back to the app, instead of within 6 hours.
- The update check now runs every 6 hours instead of once a day. Its setting is now called «Автоматически» / «Только по кнопке».

**Русский**
- Объявления теперь появляются в течение часа или сразу, когда вы возвращаетесь в приложение, а не в течение 6 часов.
- Обновления теперь проверяются каждые 6 часов, а не раз в день. Пункт в настройках теперь называется «Автоматически» / «Только по кнопке».

## 1.2.9-beta.1 — 2026-11-13 (pre-release)

**Announcements and update notices.** / **Объявления и сообщения об обновлениях.**

**English**
- A bar at the top now shows short notices from the developer, for example when the portal changes and the app needs an update. Notices are read from a public list; the app sends no personal data. Settings → Developer announcements → Don't check turns them off.
- The app now checks for a new version once a day and says when one is out. It only checks and links to the download; nothing installs by itself. Settings → Updates → Only on request brings back the old behaviour.
- The privacy policy is updated to describe both (12 November 2026).
- Android: some portal notifications showed "null" as their text. They now show the message.

**Русский**
- Вверху появилась полоса с короткими объявлениями разработчика, например когда портал изменился и приложение нужно обновить. Объявления читаются из общего списка; приложение не отправляет личных данных. Настройки → Объявления разработчика → Не проверять выключает их.
- Приложение теперь раз в день проверяет, вышла ли новая версия, и сообщает об этом. Оно только проверяет и даёт ссылку на загрузку; само ничего не устанавливает. Настройки → Обновления → Только по кнопке возвращает прежнее поведение.
- Политика конфиденциальности обновлена с описанием обоих пунктов (12 ноября 2026 г.).
- Android: у некоторых уведомлений портала вместо текста было «null». Теперь показывается само сообщение.

## 1.2.8 — 2026-11-08

**Locked materials.** / **Закрытые материалы.**

**English**
- Courses: opening a locked item («Ограничено») no longer shows an error. It says why the item is closed and offers a button to the item it waits for, such as the test to pass first. The app can't unlock items: the portal opens them only when the course conditions are met.
- Materials: locked items are dimmed and marked with a lock and «Закрыто».

**Русский**
- Курсы: закрытый материал («Ограничено») больше не открывается с ошибкой. Приложение показывает, почему он закрыт, и даёт кнопку к элементу, который нужно выполнить, например к тесту. Открыть такой материал раньше нельзя: портал открывает его только после выполнения условий курса.
- Материалы: закрытые материалы приглушены и отмечены замком и словом «Закрыто».

## 1.2.7 — 2026-11-08

**Save materials to your device.** / **Материалы на устройстве.**

**English**
- Courses: save any material to your device, from the reader's new button or by right-clicking or long-pressing an item. Text pages save as .md, .txt or .html, and as .pdf on desktop. Files keep their format, links save as .md or .txt, and folders save with their subfolders. On Android everything goes to Downloads.
- Saved pages: images are inside .html and .pdf, in a folder beside .md, and left out of .txt. An embedded video saves as a link.
- Saving an item marks it viewed on the portal, just like opening it.
- Reader: ‹ › buttons and the arrow keys move to the previous or next material. On the Materials tab they stay within the group.
- Materials: a "Not viewed" switch above the groups, and each group shows how many of its items are viewed (locked items count as not viewed).
- Schedule, Grades, Academic record and Study plan: save what is on screen as .csv or .md. The .csv opens in Excel as columns.
- Files now save straight to disk, so large videos no longer load into memory on desktop, and the save dialog suggests the right extension.
- Toolbar buttons such as «← Курсы» no longer break onto two lines when the toolbar is crowded.

**Русский**
- Курсы: любой материал можно сохранить на устройство новой кнопкой в окне просмотра, правым кликом или долгим нажатием. Текстовые страницы сохраняются как .md, .txt или .html, на компьютере ещё как .pdf. Файлы остаются в своём формате, ссылки сохраняются как .md или .txt, папки — с вложенными папками. На Android всё попадает в «Загрузки».
- Сохранённые страницы: картинки находятся внутри .html и .pdf, в папке рядом с .md, а в .txt их нет. Встроенное видео сохраняется ссылкой.
- Сохранение отмечает материал просмотренным на портале, как и открытие.
- Окно просмотра: кнопки ‹ › и стрелки на клавиатуре открывают предыдущий или следующий материал. На вкладке «Материалы» — внутри своей группы.
- Материалы: переключатель «Не просмотрено» над группами, а у каждой группы показано, сколько её материалов просмотрено (закрытые считаются непросмотренными).
- Расписание, Оценки, Успеваемость и Учебный план: то, что на экране, можно сохранить как .csv или .md. Файл .csv открывается в Excel по столбцам.
- Файлы теперь пишутся прямо на диск: на компьютере большие видео больше не загружаются в память, а окно сохранения предлагает правильное расширение.
- Кнопки панели инструментов, например «← Курсы», больше не переносятся на две строки, когда панель заполнена.

## 1.2.6 — 2026-11-06

**Grades in detail, folders, search everywhere.** / **Подробные оценки, папки, поиск по всему.**

**English**
- Grades: a course in Grades now opens every graded item with its grade, range, percentage, weight and feedback, inside the app.
- Academic record: a Current tab for «Текущая успеваемость». The portal page is empty for now, so the tab shows that; how it will look with real data is untested.
- Courses: folders open inside the app, with subfolders; PDFs open in the viewer and other files save to disk. No real portal folder has been tried yet.
- Courses: presentations (pptx, ppt, odp) now open in your system app in one click. There is no in-app viewer: the portal offers no preview, and sending files to a converter is ruled out by the privacy policy. If a file can't be opened this way, the portal button stays.
- Search: Ctrl/⌘K now also finds chats, messages, notifications, course materials, personal files, deadlines and grades. It reads only what is saved on your device, so it works offline and finds what you have opened at least once. Phones get a search button in the header.
- Optional support: a "Support the project" card in About and an entry in search open Boosty (https://boosty.to/rgboutlaw/donate) in your browser. Also on the website, in the README and as GitHub's Sponsor button. Nothing is locked, and the app never asks.
- Sign-in no longer gets stuck after the MAX code when the portal answers with a file.
- Grades: a course with nothing graded no longer shows "Ошибка" as its total.
- Portal windows: a link that downloads a file no longer leaves a blank window behind.
- Log out now clears your name, picture and profile details from the app at once, and keeps your settings: the Today layout, theme and other settings used to be wiped.
- Closing the sign-in window keeps it closed until you press Sign in, Retry or Refresh.
- After signing in, the open section reloads by itself.
- The MAX code page now follows the app's theme, including dark.
- Sign-in: no more black window with raw text after entering the MAX code.
- Messages and Notifications: nothing opens by itself and an item can be closed with ✕, Esc, Back or a second click. The list then fills the width and squeezes back when an item opens. Phones no longer highlight the last opened item.
- Dropdowns are drawn by the app instead of the system.
- Smoother motion: the profile in the sidebar, the status bar, right-click and long-press menus, course sections, and windows whose content arrives later, like course grades, search and new chat.

**Русский**
- Оценки: курс в разделе «Оценки» теперь открывает в приложении все элементы с оценкой, диапазоном, процентами, весом и отзывом.
- Успеваемость: вкладка «Текущая» для текущей успеваемости. Страница на портале пока пуста, и вкладка это показывает; вид с настоящими данными не проверен.
- Курсы: папки открываются в приложении, с вложенными папками; PDF — в просмотрщике, остальные файлы сохраняются на диск. На настоящей папке портала это ещё не проверялось.
- Курсы: презентации (pptx, ppt, odp) теперь открываются в системном приложении в один клик. Встроенного просмотра нет: портал не даёт предпросмотра, а отправлять файлы в конвертер запрещает политика конфиденциальности. Если файл так не открыть, остаётся кнопка портала.
- Поиск: Ctrl/⌘K теперь находит также диалоги, сообщения, уведомления, материалы курсов, личные файлы, дедлайны и оценки. Он читает только то, что сохранено на устройстве, поэтому работает без сети и находит то, что вы открывали хотя бы раз. На телефоне в заголовке появилась кнопка поиска.
- Поддержка проекта (необязательно): карточка «Поддержать проект» в разделе «О приложении» и пункт в поиске открывают Boosty (https://boosty.to/rgboutlaw/donate) в браузере. Ссылка есть и на сайте, в README и в кнопке Sponsor на GitHub. Ничего не закрыто, и приложение ни о чём не просит.
- Вход больше не зависает после кода MAX, когда портал отвечает файлом.
- Оценки: у курса без оценок вместо итога больше не показывается «Ошибка».
- Окна портала: ссылка на скачивание файла больше не оставляет пустое окно.
- Выход теперь сразу убирает из приложения имя, фото и данные профиля и не трогает настройки: раньше сбрасывались вид «Сегодня», тема и другие настройки.
- Закрытое окно входа больше не открывается само, пока вы не нажмёте «Войти», «Повторить» или «Обновить».
- После входа открытый раздел обновляется сам.
- Страница кода MAX теперь в теме приложения, в том числе в тёмной.
- Вход: после кода MAX больше не мелькает чёрное окно с текстом.
- Сообщения и Уведомления: ничего не открывается само, а открытое можно закрыть кнопкой ✕, клавишей Esc, кнопкой «Назад» или повторным нажатием. Список тогда занимает всю ширину и плавно сжимается, когда что-то открывается. На телефоне последний открытый пункт больше не подсвечивается.
- Выпадающие списки теперь в стиле приложения, а не системные.
- Плавнее движение: профиль в боковой панели, строка состояния, контекстные меню, разделы курса и окна с подгружаемым содержимым, например оценки курса, поиск и новый диалог.

## 1.2.6-beta.2 — 2026-10-31 (pre-release)

**Sign-in fix.** / **Исправление входа.**

**English**
- Sign-in no longer gets stuck after the MAX code. If the session ended while the app was fetching a file (such as the sync file), the portal sent the sign-in window to that file after you signed in: the desktop app asked where to save `sync.json`, the Android app downloaded it, and the window stayed open. Now the app sees you're signed in and closes the window.

**Русский**
- Вход больше не зависает после кода из MAX. Если сессия заканчивалась, пока приложение загружало файл (например, файл синхронизации), после входа портал открывал этот файл в окне входа: на компьютере появлялся вопрос, куда сохранить `sync.json`, на Android файл скачивался, а окно оставалось открытым. Теперь приложение понимает, что вход выполнен, и закрывает окно.

## 1.2.6-beta.1 — 2026-10-31 (pre-release)

**Session diagnostics.** / **Диагностика сессии.**

**English**
- Desktop: the session log (`%APPDATA%\ulportal\session.log`) now records app start, quit, sleep and wake, and every ended session, including one found when a page or file opens. Each entry says how long it had been since the portal last answered, even across restarts. This helps find out what ends portal sessions so early.

**Русский**
- Компьютер: журнал сессии (`%APPDATA%\ulportal\session.log`) теперь записывает запуск, выход, сон и пробуждение, а также каждое завершение сессии, в том числе обнаруженное при открытии страницы или файла. В каждой записи указано, сколько прошло с последнего ответа портала, даже после перезапуска. Это поможет понять, почему сессия на портале заканчивается так рано.

## 1.2.5 — 2026-10-29

**Sync fixes.** / **Исправления синхронизации.**

**English**
- Android: synced pins, archive and unread marks now actually reach the phone. The phone couldn't read the shared sync file, took it as missing and overwrote it with its own copy; this also broke archive sync in earlier versions.
- Sync never overwrites newer data: before writing, the app reads the shared file again and keeps the newer copy of each part.
- A change made while a sync is running is sent right after it instead of at the next check.
- Desktop: settings (Today layout, theme, filters, chat state) are also saved to a file at once, so an update or a forced quit no longer resets them.
- Phones: the chat and notification lists use the full width again.

**Русский**
- Android: закрепление, архив и отметки «непрочитано» теперь действительно доходят до телефона. Телефон не мог прочитать общий файл синхронизации, считал, что его нет, и перезаписывал своей копией; из-за этого в прошлых версиях не синхронизировался и архив.
- Синхронизация больше не затирает более новые данные: перед записью приложение заново читает общий файл и оставляет более свежую версию каждой части.
- Изменение, сделанное во время синхронизации, отправляется сразу после неё, а не при следующей проверке.
- Компьютер: настройки (вид «Сегодня», тема, фильтры, состояние диалогов) сразу сохраняются и в файл, поэтому обновление или принудительное закрытие их больше не сбрасывает.
- Телефон: списки диалогов и уведомлений снова занимают всю ширину.

## 1.2.4 — 2026-10-29

**Messages, sync and Android polish.** / **Сообщения, синхронизация и доработка Android.**

**English**
- Messages: a new chat appears in the list at once, and sending the first message keeps it open (on phones it used to jump back to the list).
- Messages: a chat is marked read only when you actually see it (the app in front, and on phones the chat itself, not the list). The unread mark clears at once and on your other devices.
- Messages: the list and the open chat refresh by themselves every 20 seconds while Messages is open, loading only new messages.
- Messages: Mark as read / Mark as unread and Pin / Unpin in the menu (right-click, or long press on Android). Up to 5 pinned chats stay at the top in your order; drag the handle to reorder.
- Sync: archived and pinned chats (with their order) and chats marked unread sync between devices; changes show up within a few minutes without reloading. Each part syncs on its own, so changes on two devices don't overwrite each other.
- Avatars in the chat list load reliably: initials show until the picture arrives, and failed loads are retried.
- Courses: the filter and sort now match the portal's Course overview (All, In progress, Future, Past, Starred, Removed from view; Course name or Last accessed) and are shared with the website.
- Tapping outside Settings, the profile card or a menu closes it without also opening what's underneath.
- About: the update buttons are aligned.
- Android: drag the More sheet down to close it.
- Android: a new launch screen with a sharp, animated logo that fades into the app, and a branded loader with a progress bar on portal pages instead of the system spinner.
- Sign-in: the portal's own sign-in page (password, then the MAX code) now looks like the app, in light and dark. It is still the real page: what you type goes only to the portal. An RU | EN switch in its header changes the page language.
- Tablets held upright and narrow windows: the sidebar collapses to icons, the toolbar moves under the title, and the calendar's day panel goes under the month instead of squeezing it.
- Android: text on portal pages no longer breaks into one letter per line; a table too wide for the screen scrolls sideways inside itself.
- The welcome notice now waits for "I agree": reading the privacy policy or the disclaimer no longer closes it, and neither do Back or a tap outside.

**Русский**
- Сообщения: новый диалог сразу появляется в списке, а после первого сообщения остаётся открытым (на телефоне раньше возвращался к списку).
- Сообщения: диалог отмечается прочитанным, только когда вы его действительно видите (приложение на экране, а на телефоне — сам диалог, а не список). Отметка о непрочитанном исчезает сразу и на других устройствах.
- Сообщения: пока открыт раздел, список и открытый диалог обновляются сами каждые 20 секунд, подгружая только новые сообщения.
- Сообщения: в меню (правый клик, на Android — долгое нажатие) есть «Прочитано» / «Непрочитано» и «Закрепить» / «Открепить». До 5 закреплённых диалогов стоят наверху в вашем порядке; порядок меняется перетаскиванием за ручку.
- Синхронизация: архивные и закреплённые диалоги (с порядком) и отметки «непрочитано» синхронизируются между устройствами; изменения появляются за несколько минут без перезагрузки. Каждая часть синхронизируется отдельно, поэтому изменения с двух устройств не затирают друг друга.
- Аватары в списке диалогов загружаются надёжно: до загрузки видны инициалы, неудачные загрузки повторяются.
- Курсы: фильтр и сортировка теперь как в «Обзоре курсов» портала (Все, Текущие, Предстоящие, Прошедшие, Помеченные, Скрытые; Название курса или Последнее посещение) и общие с сайтом.
- Нажатие мимо «Настроек», карточки профиля или меню закрывает их и больше не открывает то, что под ними.
- «О приложении»: кнопки обновления выровнены.
- Android: лист «Ещё» закрывается движением вниз.
- Android: новый экран запуска с чётким анимированным логотипом, плавно переходящим в приложение, и фирменный загрузчик с полосой прогресса на страницах портала вместо системного индикатора.
- Вход: собственная страница входа портала (пароль, затем код MAX) теперь выглядит как приложение, в светлой и тёмной теме. Это по-прежнему настоящая страница: то, что вы вводите, уходит только на портал. Переключатель RU | EN в её шапке меняет язык страницы.
- Планшет в вертикальном положении и узкие окна: боковая панель сворачивается до значков, инструменты переносятся под заголовок, а панель дня в календаре встаёт под месяц, а не сжимает его.
- Android: текст на страницах портала больше не разбивается по одной букве в строке; слишком широкая таблица прокручивается вбок внутри себя.
- Приветствие теперь ждёт «Принимаю»: чтение политики конфиденциальности или отказа от ответственности больше его не закрывает, как и «Назад» или нажатие мимо.

## 1.2.3 — 2026-10-29

**Profile picture fix.** / **Исправление фото профиля.**

**English**
- A profile picture changed on one device now shows on your other devices too. Before, the picture only appeared after signing in again there.

**Русский**
- Фото профиля, изменённое на одном устройстве, теперь видно и на других. Раньше оно появлялось там только после повторного входа.

## 1.2.2 — 2026-10-28

**Fixes and features.** / **Исправления и новые возможности.**

**English**
- Android: one Back press closes a portal page opened from the app and returns to the screen you came from. Back no longer leaves the app while a portal page is open. A page left open for 5+ minutes in the background doesn't come back when you reopen the app.
- Android: portal pages fit the screen width, so they scroll vertically only.
- Messages: New chat (search for people on the portal), delete your own messages and delete chats (for you only, as the portal allows), and an Archive for chats you want out of the way (reversible). Archive and Delete are also in a menu on right-click, or a long press on Android.
- Profile picture: change it (gallery or camera on Android, a file on desktop) with a square crop, or remove it. JPG, PNG or WebP up to 5 MB.
- Today: Customize lets you add, remove, move and resize blocks on a grid, with Reset. The layout is saved per account.
- Courses: Recent shows at most 3 courses, newest first, on one line.
- Sync between your devices: the chat archive and the Courses sort and filter are kept in a small `ulportal-sync` folder in your personal files on the portal (hidden in the app). Today layout, theme and other visual settings stay per device.
- Not possible on the portal (Moodle 3.7): editing sent messages, deleting messages for everyone, and starting group chats (they come only from course groups).

**Русский**
- Android: одно нажатие «Назад» закрывает открытую из приложения страницу портала и возвращает на прежний экран. «Назад» больше не сворачивает приложение, пока открыта страница портала. Страница, оставленная в фоне на 5+ минут, не возвращается при повторном открытии приложения.
- Android: страницы портала умещаются по ширине экрана, прокрутка только вертикальная.
- Сообщения: «Новый диалог» (поиск людей на портале), удаление своих сообщений и диалогов (только у себя, как позволяет портал) и «Архив» для диалогов, которые хочется убрать с глаз (можно вернуть). «В архив» и «Удалить» есть и в меню по правому клику, на Android — по долгому нажатию.
- Фото профиля: смена (галерея или камера на Android, файл на компьютере) с квадратной обрезкой и удаление. JPG, PNG или WebP до 5 МБ.
- Сегодня: «Настроить» — добавление, удаление, перемещение и изменение размера блоков по сетке, есть «Сбросить». Раскладка сохраняется для каждой учётной записи.
- Курсы: в «Недавних» не больше 3 курсов, сначала последние, в одну строку.
- Синхронизация между устройствами: архив диалогов, сортировка и фильтр курсов хранятся в небольшой папке `ulportal-sync` в ваших личных файлах на портале (в приложении она скрыта). Вид «Сегодня», тема и прочие настройки внешнего вида остаются на каждом устройстве свои.
- Невозможно на портале (Moodle 3.7): редактирование отправленных сообщений, удаление сообщений у всех и создание групповых бесед (они появляются только из групп курса).

## 1.2.1 — 2026-10-28

**Personal files and small fixes.** / **Личные файлы и мелкие исправления.**

**English**
- Personal files: the name sits over its size and date, so it's no longer squeezed out on phones. Tapping a file's name opens its details (size, dates, author), where you can rename, download or open, and delete it.
- Personal files: new folders, and renaming folders (Edit).
- Desktop: the logo's glow is no longer cut off when the sidebar is collapsed.

**Русский**
- Личные файлы: название стоит над размером и датой и больше не пропадает на телефоне. Нажатие на название файла открывает подробности (размер, даты, автор), где файл можно переименовать, скачать или открыть и удалить.
- Личные файлы: создание папок и переименование папок («Изменить»).
- Компьютер: свечение логотипа больше не обрезается при свёрнутой боковой панели.

## 1.2.0 — 2026-10-27

**Android app.** / **Приложение для Android.**

**English**
- Android 10+ app (`.apk`): the same sections as on desktop, in a phone layout: a bottom tab bar, a More sheet, and list → detail for messages and notifications. The back button works, and there are light and dark themes.
- Sign-in on the real portal page inside the app. When there's no live session it opens straight away, and after sign-in the app takes over smoothly. The session survives the app being closed.
- Background check about every 15 minutes: notifications for new portal notifications and messages, and when the session ends. It also keeps the session alive (Android may run it less often to save battery). Tapping a notification opens its section.
- PDFs open in the phone's own viewer; downloads go to Downloads.
- Since 1.2.0-beta.1: the app's own icon and launch screen, no flash or text selection when tapping buttons, and a tidier course header on phones.
- Windows and macOS: no changes for users.

**Русский**
- Приложение для Android 10+ (`.apk`): те же разделы, что на компьютере, в телефонном интерфейсе: нижняя панель вкладок, лист «Ещё», список → подробности для сообщений и уведомлений. Работает кнопка «Назад», есть светлая и тёмная тема.
- Вход на настоящей странице портала внутри приложения. Если живой сессии нет, страница входа открывается сразу, а после входа плавно сменяется приложением. Сессия сохраняется и после закрытия приложения.
- Фоновая проверка примерно раз в 15 минут: уведомления о новых уведомлениях и сообщениях портала и о завершении сессии. Она же поддерживает сессию (для экономии батареи Android может запускать её реже). Нажатие на уведомление открывает нужный раздел.
- PDF открываются в программе просмотра на телефоне; файлы сохраняются в «Загрузки».
- После 1.2.0-beta.1: собственный значок и экран запуска, кнопки не подсвечиваются и не выделяются при нажатии, аккуратнее шапка курса на телефоне.
- Windows и macOS: для пользователей ничего не изменилось.

## 1.2.0-beta.1 — 2026-10-27 (pre-release)

**Android app.** / **Приложение для Android.**

**English**
- Android 10+ app (`.apk`): the same sections as on desktop, in a phone layout: a bottom tab bar, a More sheet, and list → detail for messages and notifications. The back button works, and there are light and dark themes.
- Sign-in on the real portal page inside the app; the session survives the app being closed.
- Background check about every 15 minutes: notifications for new portal notifications and messages, and when the session ends. It also keeps the session alive (Android may run it less often to save battery).
- PDFs open in the phone's own viewer; downloads go to Downloads.

**Русский**
- Приложение для Android 10+ (`.apk`): те же разделы, что на компьютере, в телефонном интерфейсе: нижняя панель вкладок, лист «Ещё», список → подробности для сообщений и уведомлений. Работает кнопка «Назад», есть светлая и тёмная тема.
- Вход на настоящей странице портала внутри приложения; сессия сохраняется и после закрытия приложения.
- Фоновая проверка примерно раз в 15 минут: уведомления о новых уведомлениях и сообщениях портала и о завершении сессии. Она же поддерживает сессию (для экономии батареи Android может запускать её реже).
- PDF открываются в программе просмотра на телефоне; файлы сохраняются в «Загрузки».

## 1.1.0 — 2026-10-25

**macOS support.** / **Поддержка macOS.**

**English**
- macOS builds for Apple Silicon and Intel (`.dmg`, `.zip`): native window with traffic lights and a translucent sidebar, app menu, menu bar icon, Dock, ⌘ shortcuts, "Open at login".
- Calendar opens at once even when the portal is slow to answer its first calendar request; events arrive afterwards.
- Alerts when the portal ends your session (with a "Sign in" button) and during portal maintenance (saved data stays visible).
- Ctrl/⌘K search shows icons for every section.
- Update check understands pre-releases.
- macOS: the build isn't notarized by Apple yet; see the first-launch steps in the README.

**Русский**
- Сборки для macOS на Apple Silicon и Intel (`.dmg`, `.zip`): нативное окно со «светофором» и полупрозрачной боковой панелью, меню приложения, значок в строке меню, Dock, сочетания с ⌘, «Открывать при входе в систему».
- Календарь открывается сразу, даже если портал долго отвечает на первый запрос календаря; события подгружаются следом.
- Предупреждения, когда портал завершил сессию (с кнопкой «Войти»), и во время техработ на портале (сохранённые данные остаются видны).
- В поиске Ctrl/⌘K у всех разделов есть значки.
- Проверка обновлений понимает тестовые версии.
- macOS: сборка пока не заверена Apple — шаги первого запуска есть в README.

## 1.1.0-beta.2 — 2026-10-25 (pre-release)

Fixes from the first macOS test round. / Исправления по итогам первого круга тестов на macOS.

**English**
- macOS: the window no longer flashes half-transparent when brought back from the Dock or menu bar.
- Ctrl/⌘K search: Messages and Notifications now have their icons.
- Calendar opens right away: the portal's first calendar request in a session can take minutes, so classes and saved events show immediately and fresh events appear when ready. The current month is also loaded in the background shortly after start.
- If the portal ends your session (for example from its side), a bar with a "Sign in" button appears, plus a system notification when the window is hidden.
- During portal maintenance the app shows saved data with an "under maintenance" bar instead of empty sections.

**Русский**
- macOS: окно больше не появляется полупрозрачным при возврате из Dock или строки меню.
- Поиск Ctrl/⌘K: у «Сообщений» и «Уведомлений» появились значки.
- Календарь открывается сразу: первый запрос календаря к порталу за сессию может идти минутами, поэтому занятия и сохранённые события показываются сразу, а свежие события подгружаются следом. Текущий месяц также подгружается в фоне вскоре после запуска.
- Если портал завершил сессию (например, со своей стороны), появляется плашка с кнопкой «Войти», а при скрытом окне — системное уведомление.
- Во время техработ на портале приложение показывает сохранённые данные с плашкой «Портал на техническом обслуживании», а не пустые разделы.

## 1.1.0-beta.1 — 2026-10-25 (pre-release)

First macOS test build. / Первая тестовая сборка для macOS.

**English**
- macOS: separate builds for Apple Silicon (arm64) and Intel (x64), `.dmg` and `.zip`.
- Native macOS window: traffic lights, translucent sidebar, app menu (⌘C/⌘V/⌘Q/⌘W work), menu bar icon, Dock.
- ⌘ shortcuts on macOS (⌘K, ⌘R, ⌘1–9, ⌘B); "Open at login" in the menu bar icon's menu.
- Update check now understands pre-releases; beta builds are told about newer betas too.
- Privacy policy lists the macOS data folder.

**Русский**
- macOS: отдельные сборки для Apple Silicon (arm64) и Intel (x64), `.dmg` и `.zip`.
- Нативное окно macOS: «светофор», полупрозрачная боковая панель, меню приложения (работают ⌘C/⌘V/⌘Q/⌘W), значок в строке меню, Dock.
- Сочетания с ⌘ на macOS (⌘K, ⌘R, ⌘1–9, ⌘B); «Открывать при входе в систему» в меню значка.
- Проверка обновлений понимает тестовые версии и сообщает о более новых бета-версиях.
- В политике конфиденциальности указана папка данных macOS.

**macOS first launch / Первый запуск на macOS:** the build isn't notarized by Apple yet. macOS 15+: open it once, then System Settings → Privacy & Security → "Open Anyway". macOS 12–14: Control-click the app → Open. / Сборка пока не заверена Apple. macOS 15+: попробуйте открыть, затем «Системные настройки → Конфиденциальность и безопасность → Всё равно открыть». macOS 12–14: правый клик по приложению → «Открыть».

## 1.0.0 — 2026-10-25

First public release. / Первый публичный выпуск.

**English**
- Stays signed in: the portal session is saved for up to 30 days and kept alive while the app runs (also from the tray).
- Today screen with a live "now / next class" banner, schedule with I/II weeks, month calendar.
- Courses inside the app: sections, completion, materials, PDF viewer, participants, favourites.
- Deadlines, grades, academic record with averages, study plan with hours.
- Notifications and messages with Windows notifications and unread badges.
- Services: certificate orders, questions to the university, personal files, e-library links.
- Works offline from saved copies; Russian and English interface; light/dark themes.
- About screen, privacy policy, MIT license; update check on request.

**Русский**
- Не нужно входить заново: сессия портала хранится до 30 дней и поддерживается, пока приложение работает (в том числе из трея).
- Экран «Сегодня» с баннером «идёт сейчас / следующая пара», расписание с I/II неделями, календарь на месяц.
- Курсы внутри приложения: разделы, отметки о выполнении, материалы, просмотр PDF, участники, избранное.
- Дедлайны, оценки, успеваемость со средним баллом, учебный план с часами.
- Уведомления и сообщения с уведомлениями Windows и счётчиками непрочитанного.
- Сервисы: заказ справок, вопросы университету, личные файлы, ссылки на электронные библиотеки.
- Работа без сети по сохранённым копиям; русский и английский интерфейс; светлая и тёмная темы.
- Раздел «О приложении», политика конфиденциальности, лицензия MIT; проверка обновлений по кнопке.

**Installation note / Установка:** the installer isn't code-signed yet, so Windows SmartScreen may warn on first run: choose "More info" → "Run anyway". / Установщик пока без цифровой подписи, поэтому SmartScreen может предупредить при первом запуске: «Подробнее» → «Выполнить в любом случае».
