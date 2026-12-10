# Local Moodle quiz lab

This development fixture exercises the assistant overlay on an actual Moodle attempt with synthetic single-choice, multiple-choice, and true/false questions. Use a disposable Moodle instance. Its seeded quiz and test student are separate from university accounts and attempts.

## Set up the lab

1. Install Moodle 4.5 on a local PHP and database stack. Set the site URL to `http://127.0.0.1:39170` and the site short name to `Quiz Lab`. Bind both services to the loopback interface. [Moodle server requirements](https://moodledev.io/general/releases/4.5)
2. Set `ULPORTAL_LAB_STUDENT_PASSWORD` in your shell to a password for the synthetic student. From the UlPortal repository root, run `php test-fixtures/moodle-lab/seed.php <Moodle directory>`. The script copies the overlay assets into that Moodle instance and creates the `quizlabstudent` account and the practice quiz. Use `127.0.0.1` consistently for Moodle URLs.
3. If you want to test live suggestions on desktop, connect your personal GigaChat key in UlPortal's **Practice quiz** Settings first. Quit the desktop app and run `npm start -- --moodle-lab`. Sign in as `quizlabstudent` and start **Database fundamentals practice** manually. The draggable **AI** button appears on the attempt pages. Open it to preview the current question. **Ask GigaChat** uses the saved personal key. **Check locally** uses the synthetic answer key when GigaChat is disconnected.

The overlay only recognizes the matching built-in question and answer options. A review leaves the Moodle controls alone. Moving to another question opens a fresh page. The window uses a separate Moodle session and its network access is scoped to the lab origin. Desktop packages exclude these fixture files and ignore the lab flag.

## Run on Android

```sh
npm run android:sync
cd android
./gradlew :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:39170 tcp:39170
adb shell am start -n ru.ulportal.app/.MoodleQuizLabActivity
```

Use the same synthetic student account. The debug WebView tests the overlay with the local answer key. Press Android Back to close the panel first. Release builds exclude the lab activity and its loopback network configuration.

## Verify the flow

`npx electron moodle-overlay.test.js` runs the mocked provider regression, including origin gating, shuffled choices, cancellation, and preserving selections. For a live Moodle smoke test using only its local answer key, start a fresh test window and run `node test-fixtures/moodle-lab/smoke.cjs <DevTools port>` with the synthetic student's password in `ULPORTAL_LAB_STUDENT_PASSWORD`. Use an Electron test profile with no saved GigaChat key, or forward the Android debug WebView's DevTools socket to a local port. The smoke test signs in, opens a local attempt, verifies all three question types, and leaves submission to the tester.
