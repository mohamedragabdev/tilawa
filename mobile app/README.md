# Tilawa for Android

Tilawa for Android is a **Capacitor 7.6 wrapper around the existing web bundle**. No feature code is forked and no separate mobile UI exists: `src/` is built by Vite, copied into an Android project, and served by the Capacitor WebView from `https://localhost`.

This directory is a **delivery bundle**, not a standalone source tree:

| File                                               | What it is                                                                                                                                                                                                                   |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tilawa-android-capacitor.patch`                   | The complete integration diff: Capacitor config, Android project, Gradle files, manifest permissions, launcher icons, the Android debug workflow, and the one `src/main.tsx` change that skips the service worker on native. |
| `tilawa-android-capacitor.zip`                     | A source snapshot of the repository with the patch already applied.                                                                                                                                                          |
| `tilawa-debug.apk`                                 | A built **debug** APK (~14 MB) signed with the throwaway debug keystore. Installable for testing; not suitable for store distribution.                                                                                       |
| `tilawa-phone-home.png`, `tilawa-phone-mushaf.png` | Real captures from the Android build.                                                                                                                                                                                        |

## Status

| Item                   | Value                                |
| ---------------------- | ------------------------------------ |
| Framework              | Capacitor 7.6.11                     |
| App ID                 | `com.mohamedragabdev.tilawa`         |
| App name               | `Tilawa`                             |
| Platform               | Android only                         |
| compileSdk / targetSdk | 35                                   |
| minSdk                 | 23 (Android 6.0)                     |
| JDK                    | 21                                   |
| Distribution           | Debug APK / CI artifact              |
| Google Play            | **Not published**                    |
| iOS                    | **Not available** in this repository |

## Requirements

- Node.js ≥ 20.19
- pnpm 11 (the repository uses `pnpm-lock.yaml`)
- JDK 21
- Android SDK with `platforms;android-35`, `build-tools;35.0.0`, and `platform-tools`
- Android Studio (optional; the `android/` folder opens directly)

## Install the existing debug APK

1. Copy `tilawa-debug.apk` to the device.
2. Allow installation from the file source when prompted.
3. Open **Tilawa**. On first use of Live Recitation or Memorization Test, prepare the speech engine (network required once, ~25–68 MB).

The debug APK is signed with the default debug keystore. Android will treat it as a test build and it cannot be updated by a differently signed release build.

## Build from the patch

Apply the patch to a clean checkout of `main` (verified with `git apply --check`):

```bash
git clone https://github.com/mohamedragabdev/tilawa.git
cd tilawa
git apply "mobile app/tilawa-android-capacitor.patch"

pnpm install
pnpm build
npx cap sync android
cd android
./gradlew assembleDebug
```

The APK lands at `android/app/build/outputs/apk/debug/app-debug.apk`.

Useful commands after the first sync:

```bash
npx cap sync android          # copy a new dist/ build into the Android project
cd android && ./gradlew clean # clean Gradle output
cd android && ./gradlew assembleDebug --stacktrace
```

The patch also adds `.github/workflows/android-debug.yml`, which runs the same build on pushes to `main` and uploads the APK as the `tilawa-debug-apk` artifact (30-day retention).

## How the native shell works

- `capacitor.config.ts` sets `webDir: "dist"`, `androidScheme: "https"`, and `adjustMarginsForEdgeToEdge: "auto"`.
- Serving from `https://localhost` keeps `window.isSecureContext === true`, so the speech engine capability probe and `getUserMedia` succeed.
- Capacitor's `BridgeWebChromeClient` handles the WebView audio-capture request by asking for Android's `RECORD_AUDIO` runtime permission.
- Manifest permissions: `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `INTERNET`.
- The ONNX Runtime wasm is bundled as a hashed asset in the APK and loaded through `env.wasm.wasmPaths`; it is not fetched from a CDN. The engine runs with `threads: 1`, so no `SharedArrayBuffer` or cross-origin isolation is required.
- IndexedDB / Dexie data (including downloaded recitations in `tilawa-audio`) persists in the WebView data directory.
- The service worker is skipped natively (`Capacitor.isNativePlatform()`), because the assets are already packaged; offline reading works from the bundle, while model, audio, and tafsir still need a network connection the first time.
- No cleartext traffic: everything the app loads is HTTPS or bundled.

## Permissions and privacy

Tilawa has no account system or backend. The microphone stream is processed only by the local WASM engine; it is never recorded or uploaded. Android declares only the permissions needed for microphone capture, audio settings, and optional network content (engine model, recitations, tafsir).

## Offline behaviour

| Capability                                    | Offline?                               |
| --------------------------------------------- | -------------------------------------- |
| Quran text, 604-page layout, fonts, app shell | Yes — bundled in the APK               |
| Reading, bookmarks, plans, statistics, backup | Yes — local IndexedDB                  |
| Recitation / memorization after engine setup  | Yes — model cached in WebView storage  |
| First engine setup                            | No — downloads model/reference         |
| Streaming recitations                         | No                                     |
| Downloaded recitations                        | Yes — separate IndexedDB               |
| Tafsir                                        | Only if cached within the last 30 days |

## Testing

The Android shell runs the same web application, so the web test suite is the regression gate:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm e2e
```

A real device smoke test should cover: install, first launch, opening the Mushaf, granting the microphone permission, engine preparation, and playing a downloaded surah in airplane mode.

## Release checklist (before Google Play)

- [ ] Set a real `versionCode` and `versionName` in `android/app/build.gradle`. The generated project ships the template defaults `versionCode 1` / `versionName "1.0"`.
- [ ] Create a release keystore and `keystore.properties`; configure `signingConfigs.release`.
- [ ] Build an **AAB** (`./gradlew bundleRelease`), not the debug APK.
- [ ] Verify `targetSdk 35` (Play requirement at the time of writing).
- [ ] Replace the generated launcher icons if branding changes.
- [ ] Test on a physical device with Android 15 edge-to-edge and on the minimum SDK 23.
- [ ] Prepare the store listing: title, short description, screenshots, privacy policy, and data-safety answers.
- [ ] Confirm the app does not claim features the engine does not provide (e.g., tajweed/diacritic grading).
- [ ] Re-check external content terms (MP3Quran, QuranEnc, engine model) before distribution.

## Known limitations

- Debug build only; no release signing, no AAB, no Play listing.
- Android only; no iOS project is included.
- Background audio, lock-screen controls, and media notifications are **not** implemented.
- The speech engine still needs its first-time model download over the network.
- Store metadata, screenshots, and privacy policy are the publisher's responsibility.
- The APK in this directory is the exact debug artifact produced during verification; rebuild it from the patch for a reproducible release.
