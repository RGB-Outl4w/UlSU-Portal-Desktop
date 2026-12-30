<div align="center">

<img src="logo.svg" width="96" alt="ULSU Portal Desktop logo">

# ULSU Portal Desktop

**An unofficial app for [portal.ulsu.ru](https://portal.ulsu.ru), the student portal of Ulyanovsk State University, on Windows, macOS, Android and iOS (experimental).**
Stay signed in, see your day at a glance, and keep courses, deadlines, grades and messages one click away.

[![Version](https://img.shields.io/badge/version-1.3.5-0d45ca)](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-12a06a)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Android%20%7C%20iOS-5c677d)](#install)
[![Electron](https://img.shields.io/badge/Electron-45-47848f)](https://www.electronjs.org)
[![Unofficial](https://img.shields.io/badge/unofficial-not%20affiliated%20with%20ULSU-d9770b)](NOTICE.md)

**English** · [Русский](README.ru.md) · [Website](https://rgb-outl4w.github.io/UlSU-Portal-Desktop/)

</div>

**[1.3.5 · New Year’s Eve Update](CHANGELOG.md)** brings winter decorations, faster search, improved session recovery and edge-to-edge mobile layouts.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark-today.webp"><img src="docs/screenshots/light-today.webp" alt="The Today screen: next class, today's classes, deadlines and notifications"></picture></p>

---

## Why

The portal logs you out every time you close the browser, and signing back in means waiting for a MAX code again. ULSU Portal Desktop keeps your session on your own computer, so you can reopen an active session. It also wraps the portal in a faster, cleaner interface.

## Features

| | |
|---|---|
| **Today** | Live "now / next class" banner, today's classes, upcoming deadlines, latest notifications, debts. Blocks can be moved, resized, added and removed |
| **Schedule** | Current and next week with the I/II week parity, the class in progress highlighted |
| **Android widget** | Add **ULSU timetable** from your launcher’s widget picker. It shows the next class from your saved timetable, even offline. Tap it to open Schedule. |
| **Calendar** | Month view with classes and course events; later weeks estimated from the I/II alternation |
| **Courses** | Courses open inside the app: sections, completion checkboxes, a materials gallery, an in-app PDF viewer, folders, presentations in one click (system app), participants, favourites, the 3 most recent courses; the same filter and sort as the portal's Course overview, shared with the website |
| **Deadlines & grades** | Upcoming and overdue work; grades with sorting and filters, and every graded item of a course |
| **Academic record** | Exam marks per semester with your average, current performance when the portal has it, and the full study plan with hours and syllabi |
| **Notifications & messages** | Reading pane, chats with bubbles, sending, new chats, live refresh, deleting messages and chats, mark read/unread, up to 5 pinned chats, an archive; pins, archive and unread marks sync between your devices; unread badges, system notifications |
| **Services** | Certificate orders, questions to the university, personal files (upload/download), e-library sign-in links |
| **Offline** | Every section is saved after you open it, so it still works without a connection |
| **Sign-in** | The real portal page (password, then the MAX code) in the app's look, with an RU / EN switch; the app never sees your password or code |
| **Comfort** | Profile picture with square crop, light/dark theme, accent colours, Russian and English, search across everything saved on your device (Ctrl+K, or the search button on phones), keyboard shortcuts, reduced-motion support; a layout for tablets held upright |
| **Winter decorations** | In Settings → Snow, choose Off, Static, Falling or Both (default). The app saves your choice on this device. Reduce Motion pauses snowfall. |

## Screenshots

Real screenshots of the app. Names, the group and the avatar are replaced with sample data.

| Schedule | Calendar | Courses |
|---|---|---|
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark-schedule.webp"><img src="docs/screenshots/light-schedule.webp" alt="Schedule"></picture> | <img src="docs/screenshots/dark-calendar.webp" alt="Calendar"> | <img src="docs/screenshots/dark-courses.webp" alt="Courses"> |

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/phone-dark-today.webp"><img src="docs/screenshots/phone-light-today.webp" width="260" alt="Today on a phone"></picture> &nbsp; <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/phone-dark-schedule.webp"><img src="docs/screenshots/phone-light-schedule.webp" width="260" alt="Schedule on a phone"></picture></p>

## Install

Download from the **[latest stable release](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/releases/latest)**.

| Your device | File |
|---|---|
| Windows 10/11 | `ULSU-Portal-Desktop-Setup-<version>.exe` |
| Mac with Apple silicon, macOS 13+ | `ULSU-Portal-Desktop-<version>-arm64.dmg` |
| Mac with Intel, macOS 13+ | `ULSU-Portal-Desktop-<version>-x64.dmg` |
| Android 10+ phone | `ULSU-Portal-Android-<version>.apk` |
| iPhone running iOS 17+ (experimental) | `ULSU-Portal-iOS-<version>-unsigned.ipa` |

**Experimental iOS 17+ support.** [Sign and sideload the IPA](docs/IOS.md) with your own certificate and matching profile. A tester successfully signed the beta with ESign and installed it on an iPhone. Live login and session recovery in this build still need device testing.

Not sure which Mac you have?  → **About This Mac** → **Chip**.

**Windows:** run the installer. The installer isn't code-signed yet, so SmartScreen may warn: **More info** → **Run anyway**.

**macOS 13+:** open the `.dmg` and drag the app to **Applications**. The app isn't notarized by Apple yet, so the first launch needs one extra step:
- **macOS 15 and newer:** open the app once, then **System Settings** → **Privacy & Security** → **Open Anyway**.
- **macOS 13–14:** Control-click the app → **Open** → **Open**.
- If macOS still refuses, run in Terminal: `xattr -dr com.apple.quarantine "/Applications/ULSU Portal Desktop.app"`

**Android 10+:** download the signed `.apk` from [GitHub Releases](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/releases) and open it on your phone. Android may ask you to allow your browser or file manager to install apps. This is the normal per-source permission for installing an APK. [Android installation guide](https://developer.android.com/distribute/marketing-tools/alternative-distribution#user-opt-in)

**Play Protect warnings.** ULSU Portal is distributed through GitHub. Play Protect may offer to scan an APK from outside Google Play when it hasn't seen it before. Let the scan finish. The in-app updater also asks Android to open its installer when you choose to install an update. If Play Protect reports the APK as harmful or blocks installation, stop and [report the exact warning](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/issues) with your Android version and the release number. [Google Play Protect help](https://support.google.com/googleplay/answer/2812853)

The app asks for permission to show notifications. In the background it checks for new notifications and messages about every 15 minutes, which also keeps the portal session alive. Android may check less often to save battery.

### Run from source

```bash
git clone https://github.com/RGB-Outl4w/UlSU-Portal-Desktop.git
cd UlSU-Portal-Desktop
npm install
npm start
```

For Android run `npm run android:sync`. For iOS on a Mac run `npm run ios:sync`, open `ios/App/App.xcodeproj` in Xcode and select your signing team. Repeat sync after editing web sources.

Requires [Node.js](https://nodejs.org) 22.13 or newer.

### AI Study Assistant

In **Courses**, open **AI Study Assistant** from a course, section, material row or reader. Select the whole section, a topic group, or individual materials. Extract text, choose a template or enter your own instructions, then review the prompt and its estimated size. You can copy it, save a UTF-8 TXT file, or copy it and open ChatGPT to paste it yourself. **Create a prompt** is the default. If extraction fails, paste the relevant passage in the fallback field. Check any PDF recovery warning against the original.

With a personal key, choose **Run with GigaChat**. Review the entire editable preview, remove personal or confidential details, confirm you have permission to share it, then choose **Send to GigaChat**. Switching templates or materials resets confirmation. Returning to the same selection, text and task restores your edited preview. Answers stay paired with the prompts you sent until you close the dialog. Copy an answer or save it as TXT to keep it. Earlier messages are never automatically included in a new request. Each send uses your own quota for one turn, with up to 24,000 input characters and 1,024 output tokens. An interactive template starts with the first question. You can shorten a long prompt or keep it local. Stopping a request cannot undo transmission or guarantee a token refund.

The app reads Moodle pages and printable books, section descriptions and labels, selectable PDF text, DOCX and PPTX. Prompts assign IDs to readable sources for citation and list any selected materials that were skipped or only partly read. Scanned PDFs, videos, and legacy DOC/PPT need a separate text source. The portal may mark fetched material as viewed. Extraction uses the current session and takes place on your device. Closing the dialog clears the extracted text, and sending a prompt to any external service is your choice.

### Quiz assistant and GigaChat (opt-in pilot)

Open **Settings → GigaChat setup** for the connection guide and personal key. The **?** button next to a quiz in **Courses** opens the same setup. Start the attempt in Moodle, open the floating **AI** button, and expand the request preview to see what **Ask GigaChat** will send. The assistant supports pages with one visible single-choice, multiple-choice, true/false, matching question with a shared answer list, or short-answer question. GigaChat shows its suggestion in the assistant panel. Your selections and typed answers stay in Moodle. Use the assistant where your course permits AI assistance and you can share the displayed text.

Open **Settings → Practice quiz**. If the portal sign-in window opens, close it to reach Settings. The two built-in database questions are a test bench for the assistant. **Check offline** works without a university session, internet connection, or AI account.

To also get GigaChat suggestions using your own personal quota:

1. Open [Sber Studio](https://developers.sber.ru/studio/workspaces/my-space/get/gigachat-api) and sign in with Sber ID in your browser.
2. Select **Создать проект** (Create project) → **AI-модели** (AI models) → **GigaChat API**, name your project, and accept Sber's terms. Check that the **Scope** is `GIGACHAT_API_PERS` and review the current personal Freemium terms. [Sber's project setup guide](https://developers.sber.ru/docs/ru/gigachat/quickstart/ind-create-project)
3. In the project, select **Настройки API** (API settings) → **Получить ключ** (Get key). **Sber shows the Authorization Key only once.** Save it in your password manager before closing the window if you plan to connect another device. If you lose it, generate a replacement in Sber Studio. [Sber's key guide](https://developers.sber.ru/docs/ru/gigachain/tools/js/gigachat)
4. In **Settings → GigaChat setup**, paste the key and select **Test key and connect**. The test checks access without sending a question. To try it on a built-in question, open **Settings → Practice quiz**, review **What will be sent to GigaChat**, and select **Ask GigaChat**.

The app encrypts the key on this device. **Disconnect GigaChat** removes it from the app. You can rotate it in Sber Studio. If access is rejected, check the project scope and that you copied the Authorization Key. If you hit the provider's limit, check usage in Sber Studio or continue offline. Each suggestion uses one request. The output limit is 160 tokens for choices and matching, and 80 for short written answers. If the explanation is cut off, the app keeps complete, validated choices without retrying. If the reply does not match the answer choices, the app shows the reply as text. It shows total token usage when GigaChat reports it. Revisiting a question in the open quiz reuses its reply. Only the built-in practice questions and answer options can be submitted from this screen. The project has no shared API key or provider bill.

For a browser-style attempt from source, quit the running desktop app and run `npm start -- --quiz-fixture`. Select **Attempt quiz now** and open the draggable **AI** button. **Scripted review** runs locally, and **Ask about the choices** uses the personal GigaChat key saved in the desktop app. On page two, **Ask about the written question** makes a separate request for a short sample answer. Only the built-in prompts are sent. Your written draft stays on your device. This test window is available in development builds.

The [local Moodle lab](test-fixtures/moodle-lab/README.md) runs the draggable overlay on actual Moodle attempt pages using synthetic questions.

## How it works

- **Sign-in.** The app opens the portal's real login page in its own window. You enter your login, password and MAX code there. The app never reads those fields.
- **Staying signed in.** The app keeps the portal session cookie locally for up to 30 days. The portal can end the session sooner and require another sign-in. Desktop checks continue from the tray. iOS checks only while the app is active.
- **Data.** The portal has no public API for this, so the app uses the same requests the website makes, and reads some pages (schedule, academic record, study plan) directly.
- **Speed and offline.** Each section first shows its saved copy instantly, then refreshes quietly from the network.

### Deadline reminders and course grade alerts

Enable either in Settings. Reminders cover actionable deadlines in the next 24 hours. Grade alerts track changes to course grades shown on the Grades screen. The first check records current values. Checks run while the desktop app is open or in the tray, and through Android’s background refresh, whose timing depends on the device.

## Privacy

The app keeps its portal cache on your device. Settings control update checks, developer announcements, and automatic error reports. You can also send a problem report from About. If you connect a personal GigaChat key and request quiz or study help, the app sends the previewed prompt directly to Sber. Moodle handles your selections and typed answers. See the [Privacy Policy](PRIVACY.md) for what each service receives.

## Disclaimer

This is an **unofficial** project. It is not made, endorsed or supported by Ulyanovsk State University. Names such as "УлГУ" and "ULSU" are used only to say which website the app works with. Always check important information on the official portal. See [NOTICE.md](NOTICE.md).

## Project layout

```
main.js        Electron main process: session, network, disk cache, tray, notifications
preload.js     The small API the window may use (window.portal)
app.js         Interface: views, portal page parsers, navigation
i18n.js        English strings (the interface is written in Russian)
index.html     Window markup, icons, dialogs
app.css        Design tokens, layout, animations
offline.html   Page shown in portal windows when there's no connection
build/         App icons for packaging (macOS icon, menu bar template source)
portal-android.js   Shared Capacitor bridge for Android and iOS
android/, ios/      Native projects and plugins
docs/          Project website (GitHub Pages)
```

The development notes and milestones live in [ROADMAP.md](ROADMAP.md).

## Contributing

Bug reports and ideas are welcome in [Issues](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/issues). The portal changes from time to time; if a section stops loading, an issue with the section name and what you see helps the most. Please never include your password, MAX codes, cookies or screenshots with other people's personal data.

## Support

The app is free and every feature stays free. If it saves you time, you can [support its development on Boosty](https://boosty.to/rgboutlaw/donate). It's entirely optional. Donations go to the independent author, not to the university (see [NOTICE.md](NOTICE.md)).

## Credits

Created by **Maksim Surgutskii** (Сургутский Максим Эдуардович), student, group ИС-О-25/1.

Built with [Electron](https://www.electronjs.org). Icons based on [Lucide](https://lucide.dev). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE) © 2026 Maksim Surgutskii
