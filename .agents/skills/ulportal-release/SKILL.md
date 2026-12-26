---
name: ulportal-release
description: Prepare or verify UlPortal releases, including version bumps, update compatibility, GitHub Actions builds, and Windows, macOS, and signed Android artifacts. Use when asked to cut a release or investigate a packaging or update failure.
---

# UlPortal releases

1. Confirm the requested version and channel. Keep [package.json](../../../package.json), [package-lock.json](../../../package-lock.json), and [CHANGELOG.md](../../../CHANGELOG.md) aligned in the release PR. Android derives its version and numeric version code in [android/app/build.gradle](../../../android/app/build.gradle). Check the numeric Apple versions in package.json and the Xcode project, and the full release label in Info.plist. Verify the Android code increases from the previous release and that a beta sorts below its corresponding stable release.
2. Follow the [repository release workflow](../../../AGENTS.md). With authorization to tag the release, confirm the release PR is merged and the exact merged commit contains the matching package version before pushing `v<version>`. [The Build workflow](../../../.github/workflows/build.yml) uses CI signing for the APK. Tags stage drafts. For a prerelease, verify the attached files before publishing with the prerelease flag and --latest=false.
3. Check Build results and attached artifacts for the Windows installer, macOS Intel and Apple Silicon builds, the signed APK, and the unsigned device IPA. Use the macOS architecture and signature checks, Apple Silicon smoke job output, and APK signature verification as evidence. Record any platform smoke tests still pending before publishing a stable draft.
4. If investigating updater breakage, compare asset names with `package.json`, the tag and channel selection in [main.js](../../../main.js) and [portal-android.js](../../../portal-android.js), and the SHA-256 digest used for the installer or APK.

Treat preparation, verification, tagging, and publication as distinct actions. A preparation or review request ends with the release PR or findings.
