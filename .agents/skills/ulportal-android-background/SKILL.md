---
name: ulportal-android-background
description: Diagnose or change UlPortal's Android background polling, session persistence, notifications, or next-class home-screen widget. Use for unread counts, grade and deadline alerts, notification tap navigation, or stale widget data.
---

# UlPortal Android background checks

- Start in [PortalCheck.java](../../../android/app/src/main/java/ru/ulportal/app/PortalCheck.java). The job and foreground plugin share `check()`. WorkManager schedules one network-constrained periodic job. Its 15-minute interval is subject to Android scheduling and battery limits.
- Trace failures through the WebView cookie jar and cached Moodle user ID and session key. Preserve the bounded retry through `/my/`, and keep expired sessions, portal maintenance, and network failures distinct. Session persistence and logout reset are wired through [UlPortalPlugin.java](../../../android/app/src/main/java/ru/ulportal/app/UlPortalPlugin.java).
- Preserve the first successful poll as the notification baseline. Subsequent polls use persisted last-seen IDs to avoid duplicates. Check notification permission separately from unread counts. Trace taps from the native notification through the plugin's `navigate` event to the listener in [app.js](../../../app.js). Compare with `poll()` in [main.js](../../../main.js) when changing behavior shared with desktop.
- For deadline and grade alerts, compare [PortalAlerts.java](../../../android/app/src/main/java/ru/ulportal/app/PortalAlerts.java) with [alerts.js](../../../alerts.js). Check that a first grade snapshot stays quiet, reminders are deduplicated by due date, and disabling an alert prevents in-flight checks from notifying. Run `node --test alerts.test.js` for desktop alert logic and the Android `PortalAlertsTest` for native logic.
- For the next-class widget, trace a fresh timetable from `app.js` through the bridge to [ScheduleWidget.java](../../../android/app/src/main/java/ru/ulportal/app/ScheduleWidget.java). Keep offline or predicted data out of the stored snapshot. Preserve expiry and the generation check that prevents an in-flight write from restoring data after logout. Check next-class selection, expiry, and logout on the home screen.

Run `npm ci` and `npm run android:sync`. With JDK 21 and the Android SDK configured, run `./gradlew :app:testDebugUnitTest` from `android/` for the native alert and widget tests, or `./gradlew assembleDebug` for an emulator or device build. Use `./gradlew.bat` on Windows. Verify the affected device behaviors with a synthetic response or an authorized test account and report the cases exercised.
