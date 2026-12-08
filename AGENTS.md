# UlPortal project instructions

## Starting a task

- Run `git status --short --branch` and preserve existing changes. For a focused change, read the callers and the relevant test. When resuming, verify any handoff against the current tree.
- Make each change on a short-lived branch and open a pull request into `main`.
- Use [Run from source](README.md#run-from-source) and [Project layout](README.md#project-layout) for setup and entry points.

## Invariants

- Electron and Android share the UI in `index.html` and `app.js`. Keep the `window.portal` contract aligned across `preload.js` / `main.js` and `portal-android.js` / `android/app/src/main/java/ru/ulportal/app/UlPortalPlugin.java`.
- Edit the root web sources and regenerate Android assets with `npm run android:sync` (`build-www.js` and Capacitor).
- Keep login, password, and MAX code entry on the portal's own sign-in page. Use synthetic fixtures for tests and keep real credentials, session cookies, and student data out of fixtures and logs. See [Privacy Policy](PRIVACY.md#what-the-app-handles).
- New SQL migrations in `supabase/migrations/` deploy to production from `main`. Add a new migration for schema changes and preserve migrations already pushed. See [Supabase deployment](supabase/README.md#how-changes-reach-the-database).

## Verification

- After `npm ci`, run `node layout.test.js` for layout or `npx electron parse.test.js` for parsing. For shared UI or bridge changes, exercise the affected flow on Electron and Android. Run `npm run android:sync` before testing Android.
- Build release installers and APKs through [GitHub Actions](.github/workflows/build.yml). After the release PR merges, tag the merged commit `vX.Y.Z` to trigger the Build workflow.
- For a stable release, verify the Windows installer, both macOS builds, and the signed Android APK in the draft before publishing it.
