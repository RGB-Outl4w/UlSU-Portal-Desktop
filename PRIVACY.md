# Privacy Policy

**ULSU Portal Desktop** · Applies to version 1.3.3 · [Русская версия](PRIVACY.ru.md)

The app keeps its portal cache on your device. It connects to portal.ulsu.ru, to sites you choose to open, and to GitHub and the developer's public notice board for optional updates and announcements. If you connect a personal GigaChat key and request quiz or study help, the app sends the previewed prompt directly to Sber. The developer receives the problem reports you choose to send and the automatic error reports you choose to enable.

## Who is responsible

ULSU Portal Desktop is an open-source app made by an individual student (see [NOTICE.md](NOTICE.md)). The developer maintains a public notice board and receives optional reports as described below. The university processes portal data under its own rules. Sber processes quiz assistance requests you choose to send under its own terms.

## What the app handles

| Data | Where it comes from | Where it is kept | Why |
|---|---|---|---|
| Login, password, MAX code | You type them on the portal's login page | **Nowhere by the app.** They go straight from the portal page to the portal | To sign in. The app never reads these fields |
| Portal session cookie (`MoodleSession`) and other portal cookies | Set by portal.ulsu.ru after sign-in | Local app cookie store. For MoodleSession without an expiry the app sets a lifetime of up to 30 days. The portal may end the session sooner | So you don't have to sign in and enter a MAX code every time |
| Copies of portal pages and data (schedule, courses, grades, messages, profile, names of your personal files…) | portal.ulsu.ru | Your computer, app data folder (`cache`) | To open instantly, work offline and search. Search reads these copies; its index stays in memory and is not saved |
| Presentations you open | portal.ulsu.ru | Your computer, app data folder (`opened`); on Android, Downloads | So your system app can open them. Clear cache and Log out remove the `opened` folder |
| Session log (sign-in, sign-out, lost sessions and whether a portal cookie was present at startup, without its value) | The app | Your computer (`session.log`) | To understand how long portal sessions last |
| Settings (theme, language, accent, collapsed sidebar, sort order, Today layout) | You | Your computer | To remember your choices |
| Courses filter and sort | You | The portal's own settings for your account (the same ones its Course overview uses) | So the app and the website show the same choice on every device |
| Archived chats, pinned chats and their order, chats you marked unread | You | Your computer, plus a small file `ulportal-sync/sync.json` in your personal files on the portal | So these choices are the same on all your devices. Deleting that folder on the portal stops sharing them; each device keeps its own copy |
| Files you upload or download | You / the portal | Your chosen folder; uploads go to your personal files on the portal | Only when you ask |
| Android widget timetable | The timetable loaded by the app | A local copy of class names, times and rooms in Android’s no-backup app storage, cleared on logout or Clear cache | To show the next class on your home screen if you add the widget |

The app data folder is `%APPDATA%\ulportal` on Windows and `~/Library/Application Support/ulportal` on macOS. On Android everything stays in the app's private storage, which other apps can't read; uninstalling the app deletes it. The Android background check (about every 15 minutes) talks only to portal.ulsu.ru, and its notifications are created on the phone itself.

**iOS (experimental).** Sign-in opens the university page in a separate WKWebView. Native requests use cookies from that store only for direct requests to portal.ulsu.ru. Preferences and the offline cache stay in the app container. To restore a confirmed sign-in after restart, the app keeps its session cookie in the device-only iOS Keychain for up to 30 days. Logging out removes this entry. The optional GigaChat key is stored separately in Keychain. Exported documents remain in Files after logout. Delete them separately, including copies shared with other apps. Message checks run in the foreground. You sign and update the IPA separately. The app does not receive your signing credentials.

## Where data is sent

- **portal.ulsu.ru**: all requests needed to show your data and to perform actions you confirm. This is the same traffic a browser sends when you use the portal.
- **Sites you open yourself**: e-library links (e.g. Lan, Urait, Znanium, IPR SMART, eLIBRARY) open in your default browser. These links contain sign-in details that the portal creates for you. What those sites do is governed by their own policies.
- **Boosty, only if you click.** The optional **Support the project** button opens boosty.to in your default browser, without your portal session. The app itself never contacts Boosty, and Boosty's own policy applies there.
- **GitHub, for update checks.** Every 6 hours while the app runs, and when you press **Check for updates** in About, the app sends one request to api.github.com to read the latest release number. It includes the app version in the User-Agent and no personal data. If a newer version exists, the app says so. Only when you press **Install** does it download the file for your system from GitHub Releases (github.com), check it against the SHA-256 checksum GitHub publishes, and install it: on Windows silently, restarting the app; on macOS it opens the disk image for you to drag in; on Android it opens the system install screen, where you confirm. It never downloads or installs anything by itself. **Settings → Updates → Only on request** limits this to the button.
- **Developer announcements (Supabase).** At start, every hour, and when you come back to the app (at most every 15 minutes) the app reads the list of current notices (for example "the portal changed, please update") from the developer's Supabase project (supabase.co, EU region). This is a plain read. It sends no personal data, no portal data and no identifier. The app filters the list by version and platform on your device. Like any web request it reveals your IP address to Supabase, whose own policy applies. **Settings → Developer announcements → Don't check** turns it off.
- **Problem reports (Supabase), only when you send one.** **About → Report a problem** sends the text you write to the developer's Supabase project. With **Attach technical details** ticked (you see exactly what is sent before sending) it adds the app version, platform, operating system version and the app's recent error messages, with file paths cut down to file names so they don't show your user name. No account, name, portal data or identifier is attached. Please don't type personal data into the report. Reports can't be read back by the app or anyone else, can't be answered, and are deleted automatically after 90 days at the latest.
- **Automatic error reports, off unless you switch them on.** **Settings → Error reports → Send** makes the app send its own error messages the same way (version, platform, operating system, message, file names only), at most 5 a day.
- **GigaChat, when you request it.** The assistants can send the reviewed study prompt or the previewed question and any choices to GigaChat with your personal API connection. See [Quiz assistant and optional GigaChat connection](#quiz-assistant-and-optional-gigachat-connection).
- **Nothing else.** No analytics, tracking, telemetry or advertising.

## AI Study Assistant

The assistant fetches selected course materials with your existing portal session and extracts their text on your device. It keeps extracted text and prompts in memory while the dialog is open. Copy writes to the system clipboard, and TXT export writes a file you choose to save. **Copy and open ChatGPT** writes to the clipboard and opens the site in your browser. You decide whether to paste or send the prompt. The app does not upload this text to ChatGPT or Supabase.

**Run with GigaChat** is optional. Only after confirmation and **Send to GigaChat** does the app send the entire edited preview directly to Sber using your own API account. It omits course, topic and file titles from the generated headings and sends no file attachments. Names and other identifiers may still appear in the text. Local checks block some recognizable credentials, contact details and portal links. Review every excerpt and share only authorized material without personal or confidential data. Edited drafts, sent prompts and replies stay in memory until you close the dialog. You can explicitly copy a reply to the clipboard or save it as a TXT file. Sber processes sent text under its [individual API agreement](https://developers.sber.ru/docs/ru/policies/gigachat-agreement/individuals).

## Quiz assistant and optional GigaChat connection

Offline practice uses built-in questions and checks on your device. If you choose to connect GigaChat, the app encrypts your personal authorization key using your device's credential protection and exchanges it directly with Sber for a short-lived access token. **Test key and connect** checks access by requesting the model list. **Ask GigaChat** sends the previewed prompt directly to Sber. It contains one built-in or visible Moodle question, any answer choices or matching rows, and response instructions. Moodle handles your selections and typed answers. The GigaChat request excludes those answers, attempt identifiers, portal session credentials, account details, and course files. The app holds the portal prompt and reply in memory for the current page. Disconnecting deletes the local key. Usage on the personal GigaChat account is subject to [Sber's agreement](https://developers.sber.ru/docs/ru/policies/gigachat-agreement/individuals).

## Notifications

The app checks the portal for new notifications and messages every few minutes while it runs, including from the tray / menu bar. Notification text is shown by your operating system on your computer and is not sent anywhere else.

If you enable deadline reminders or course grade alerts, the app reads the portal’s deadlines or grade overview during its regular checks. It keeps a local baseline of course grades and the IDs and due times of deadlines it has already signaled. These records are specific to your account on that device and are cleared on logout. The app sends none of these records to the developer.

## Deleting your data

- **Settings → Log out** ends the portal session and deletes the saved cookies and cached copies.
- **About → Clear cache** deletes cached copies but keeps you signed in.
- To remove everything, uninstall the app and delete the app data folder (see above).

Data stored on the portal itself (your account, messages, files, orders) is managed by the university, not by this app.

## Russian personal data law (152-ФЗ)

The app's developer does not obtain or process your personal data: processing happens on your device at your own initiative, and on the university's portal under the university's policies. Problem and error reports are designed to contain no personal data and no identifier, so they can't be linked to you; if you type personal data into a report anyway, it is used only to fix the problem and deleted within 90 days. The developer is therefore not a personal data operator for this app.

## Children

The app is meant for ULSU students and staff and does not knowingly collect anything from anyone.

## Changes

Changes to this policy are published in the project's repository with the date above updated. The full history is visible in the repository.

## Questions

Open an issue: https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/issues
