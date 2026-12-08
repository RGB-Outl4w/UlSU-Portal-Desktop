---
name: ulportal-platform-bridge
description: Change or debug UlPortal's window.portal bridge on Electron and Capacitor Android. Use for IPC and plugin methods, file uploads or downloads, portal WebView navigation, and platform-specific results or events consumed by the shared UI.
---

# UlPortal platform bridge

1. Start at the `window.portal` call or event subscription in [app.js](../../../app.js). Trace Electron through [preload.js](../../../preload.js) to the IPC handler in [main.js](../../../main.js). Trace Android through [portal-android.js](../../../portal-android.js) to `CapacitorHttp` or [UlPortalPlugin.java](../../../android/app/src/main/java/ru/ulportal/app/UlPortalPlugin.java).
2. Compare arguments, resolved values, errors, byte handling, and event payloads at the shared boundary. Fix the platform where the contract breaks and check callers on both platforms. Keep changes to authenticated requests inside the existing platform session.
3. For Android file issues, distinguish the shared UI's personal-files upload from the portal overlay's native WebView file chooser. Check the former in `portal-android.js` and the latter in `UlPortalPlugin.java`. Exercise the affected flow with a disposable file and check that all bytes arrive, including after a retry if the flow supports it.

Use the VM and mocked Capacitor calls in [portal-android.test.js](../../../portal-android.test.js) for request and byte regressions. Run `node --test portal-android.test.js`. For WebView or native plugin behavior, run `npm run android:sync` and test the flow in an Android build. [build-www.js](../../../build-www.js) injects the Android bridge before `app.js`. Make web edits at the repository root.
