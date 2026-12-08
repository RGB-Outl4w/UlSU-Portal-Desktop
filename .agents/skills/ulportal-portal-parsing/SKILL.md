---
name: ulportal-portal-parsing
description: Diagnose and fix UlPortal data extraction from Moodle or university portal pages, including timetable, grades, courses, and file listings. Use for changed markup, missing fields, or data rendered differently after parsing.
---

# UlPortal portal parsing

1. Trace the affected view to its loader in [app.js](../../../app.js). Some parsers, including schedule and course parsing, live there. [parse.js](../../../parse.js) contains shared parsers for grade details, current progress and Moodle folders, as well as export and HTML cleaning helpers.
2. Identify whether the input is a valid page with empty or changed markup, an expired session, maintenance, or an offline fallback. Read the loader before changing selectors. Keep the existing fallback and empty states. Use the existing `pget` and `pajax` helpers for cache-backed view reads so offline data keeps its source timestamp.
3. Use a minimal synthetic fixture that preserves the relevant DOM structure. Include the failing shape and check the existing normal or empty shape. Remove student data, private URLs, cookies, and session keys from any supplied sample before adding it to the repository or a report.
4. Keep portal HTML on the existing rendering path, including the `rich()` allowlist or `Parse.cleanPage` where used. Preserve output fields consumed by views, caches, and exports.

Run `npm ci`, then `npx --no-install electron parse.test.js` for the shared parsers. [parse.test.js](../../../parse.test.js) needs Chromium's `DOMParser` and uses a temporary Electron profile. If the affected parser stays in `app.js`, verify its view with the reproduced input and check the corresponding offline or empty state.
