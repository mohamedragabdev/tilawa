# Tilawa · تلاوة

**An offline-first Quran learning platform for reading, recitation, memorization, and revision — on web and Android.**

Tilawa (تلاوة) is a local-first React application that brings a 604-page Madinah Mushaf, word-by-word recitation tracking, memorization evaluation, spaced revision, recitation audio, and Tafsir Al-Muyassar into one installable product. The canonical Quran text, page layout, and user data stay on the device; there is no account system and no backend.

[العربية](README.ar.md) · [Documentation](#documentation) · [Web app](#web-application) · [Android app](#android-application)

[![CI](https://github.com/mohamedragabdev/tilawa/actions/workflows/ci.yml/badge.svg)](https://github.com/mohamedragabdev/tilawa/actions/workflows/ci.yml)
[![React 19](https://img.shields.io/badge/React-19.3-149eca?logo=react&logoColor=white)](https://react.dev)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite 8](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vite.dev)
[![PWA](https://img.shields.io/badge/PWA-offline--first-0f766e)](docs/ARCHITECTURE.md#8-pwa)
[![Unit tests](https://img.shields.io/badge/unit_tests-152_passing-1c7a52)](#development-and-production-commands)
[![Android](https://img.shields.io/badge/Android-debug_APK-3ddc84?logo=android&logoColor=white)](mobile%20app/README.md)

> **Distribution status.** The web app is self-hosted from source; this repository does not publish a public deployment URL. The Android build in `mobile app/` is a **debug APK** built with Capacitor — not a Play Store release. See [Android application](#android-application).

---

## Product overview

|                   |                                                                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Who it is for** | Qur'an readers, memorizers (ḥuffāẓ), teachers, and students who want a private, installable study companion.                                                                                     |
| **Reading**       | The full ʿUthmānī text (114 surahs, 6,236 ayahs, 77,433 words) with a verified 604-page, 15-line Madinah-style Mushaf, surah headings, basmalahs, ayah rosettes, bookmarks, and reading history. |
| **Recitation**    | Live word-by-word tracking from the on-device Tilawa speech engine, with honest green/yellow/red feedback derived only from engine events.                                                       |
| **Memorization**  | Passage tests with accuracy, coverage, counted error classes, pass/fail rules, session history, and true concealment modes.                                                                      |
| **Revision**      | SM-2-inspired spaced repetition, daily plans, memorization goals, and progress statistics.                                                                                                       |
| **Listening**     | The MP3Quran v4 catalogue: stream, explicit downloads with progress, offline playback, and ayah playback from verified timings.                                                                  |
| **Tafsir**        | Tafsir Al-Muyassar from QuranEnc with attribution, edition version, and a 30-day offline cache.                                                                                                  |
| **Offline**       | Installable PWA with precached shell, Quran data, layout, fonts, and service worker; downloaded audio lives in a separate IndexedDB.                                                             |
| **Platforms**     | Any modern browser (secure context required for the microphone), plus an Android WebView build via Capacitor.                                                                                    |

Tilawa does **not** rewrite the Quran: the text, ayah numbering, and word index come from the verified `ref-v3` dataset used by the speech engine, and the page layout is checked against the canonical word index at build time.

---

## Screenshots

All screenshots below are captured from the running application in this repository. The capture procedure is documented in [`docs/screenshots/README.md`](docs/screenshots/README.md).

### Web application

| Home                                                                                                                       | Mushaf (page 3)                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/home.png" width="460" alt="Tilawa home dashboard showing today's summary and reading status" /> | <img src="docs/screenshots/mushaf-page-3.png" width="460" alt="Tilawa Mushaf page 3 showing 15 justified lines of Al-Baqarah" /> |

| Reader · Al-Baqarah                                                                                                      | Live recitation                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/reader-baqarah.png" width="460" alt="Surah reader showing Ayat al-Kursi with ayah actions" /> | <img src="docs/screenshots/live-recitation.png" width="460" alt="Live recitation page with microphone setup" /> |

| Memorization test                                                                                                                            | Listening                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| <img src="docs/screenshots/memorization-test.png" width="460" alt="Memorization test setup with passage, concealment mode, and threshold" /> | <img src="docs/screenshots/listen.png" width="460" alt="Reciter catalogue from MP3Quran with download controls" /> |

### Mobile application

| Android · home                                                                                    | Android · Mushaf                                                                                    | Android · live recitation                                                                                 |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/mobile-phone-home.png" width="230" alt="Tilawa Android home screen" /> | <img src="docs/screenshots/mobile-phone-mushaf.png" width="230" alt="Tilawa Android Mushaf page" /> | <img src="docs/screenshots/mobile-live.png" width="230" alt="Tilawa responsive live recitation screen" /> |

| Web · mobile viewport                                                                                 | Web · Mushaf on mobile                                                                                    | Progress                                                                               |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/mobile-home.png" width="230" alt="Tilawa home page at a 390px viewport" /> | <img src="docs/screenshots/mobile-mushaf.png" width="230" alt="Tilawa Mushaf page at a 390px viewport" /> | <img src="docs/screenshots/progress.png" width="230" alt="Progress statistics page" /> |

---

## Features

Implemented features only. Every boundary or unsupported capability is stated in [Known limitations](#known-limitations).

| Area                  | What works today                                                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard**         | Daily summary, activity streak, today's tasks, reading resume card, latest tests, quick stats.                                                                                              |
| **Mushaf**            | Real 604-page, 15-line page layout; surah basmalahs and headings; ayah rosettes; page/juz/hizb metadata; page turning by buttons, keyboard arrows, and touch swipe; reduced-motion support. |
| **Reader**            | Surah, juz, hizb, page, and rubʿ browsing; full-text search; multiple bookmarks with notes; reading history; ayah context menu (play, tafsir, bookmark, copy); jump to ayah.                |
| **Live recitation**   | Engine setup, microphone meter, word-by-word tracker state, live mistake notes, word-level feedback, session persistence.                                                                   |
| **Memorization test** | Passage picker, concealment (full / progressive / review), accuracy and coverage scoring, error counts, half-threshold hard fail, history with filters and pagination, mistake navigation.  |
| **Audio**             | MP3Quran reciter/recitation/quality catalogue, streaming, download with progress/cancel/delete, storage indicator, offline playback, mini-player, verified ayah playback.                   |
| **Tafsir**            | Tafsir Al-Muyassar per ayah, attribution and edition version, previous/next navigation, copy, 30-day cache, explicit offline-unavailable state.                                             |
| **Plans & revision**  | Memorization goals with manual progress, day-by-day plan generation, SM-2-style review cards and grading, review history.                                                                   |
| **Statistics**        | 14/30-day activity, streak, recitation time, average accuracy, mistakes by class, memorized ayahs by surah.                                                                                 |
| **Settings**          | Theme, Quran font size, model tier, VAD, error-confirmation policy, confidence, pass threshold, reduced motion, PWA install, engine cache deletion.                                         |
| **Backup**            | JSON export of all app tables, merge/replace restore with Zod validation per record, full wipe with typed confirmation. Audio downloads are excluded by design.                             |
| **About**             | Design principles, dataset version and fingerprint, engine status, source attributions and licenses.                                                                                        |

### Recitation feedback semantics

Word states are `pending`, `correct`, `word_error`, `diacritic_error`, `missing`, and `uncertain`. Green is granted only to a word the engine locked on above the configured confidence and for which no confirmed error exists. Yellow is used only for engine uncertainty; **diacritic/tajweed grading is not implemented by `@tilawa/core` 2.1.0**, so the UI never claims a diacritic error it cannot prove. The pronunciation analyzer interface is replaceable and declares `supportsDiacritics = false`.

The memorization pass rule is explicit and preserved from the shipped release: the engine must actually recognize speech, coverage must be ≥ 80%, accuracy must reach the configured threshold, and accuracy below half the threshold is an automatic failure.

---

## Web application

### Architecture

Tilawa is a static SPA with a strict dependency direction:

```
features → application → domain
application → infrastructure (through interfaces)
domain imports no React and no Dexie
```

- `src/domain/` — pure logic: Quran index, page mapping, scheduling, plan generation, mistakes, statistics, memorization evaluation, audio timing, tafsir types.
- `src/application/` — use-case services and Zustand stores (reader, recitation, plans, memorization, review, backup, audio player).
- `src/infrastructure/` — Dexie/IndexedDB, speech adapter, MP3Quran client, QuranEnc repository, Quran/layout loaders, PWA plumbing.
- `src/features/` — one page per module plus the speech bridge.
- `src/components/` — the design system (buttons, cards, forms, overlays, ayah text/cards).
- `src/styles/` — design tokens, RTL, typography, word feedback, Mushaf page styles.

The full architecture, dependency rule, data model, and external-content flow are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

### Technology

React 19.3 · TypeScript 5.9 (strict) · Vite 8.4 · Tailwind CSS 4.3 · React Router 7.18 · Zustand 5.1 · Zod 4.6 · Dexie 4.4 · `vite-plugin-pwa` 2 (Workbox) · Vitest 5 · Testing Library · Playwright 1.65.

### PWA installation and offline behaviour

- The service worker is registered in production with `autoUpdate`.
- Precached: app shell, fonts, `public/data/quran.json`, `public/data/mushaf-layout.json`, icons.
- The ONNX Runtime `.wasm` is emitted as a hashed asset and cached on first engine use.
- The speech model and reference come from `https://tilawa.dev/v2/` with a CacheFirst strategy; model bytes are stored in the `tilawa-models` cache.
- Downloaded recitations live in the separate `tilawa-audio` IndexedDB, never in the JSON backup.
- Tafsir is cached for 30 days; when no cached copy exists and the network is down, the UI shows an explicit unavailable state.
- Offline navigation falls back to `index.html`.

### Browser requirements

- Modern Chromium, Firefox, or Safari with WebAssembly, IndexedDB, and Cache API support.
- Microphone capture requires a **secure context** (`https://` or `localhost`).
- iOS Safari requires microphone setup to start from a user gesture; the app does this, but background audio and permission behaviour vary by iOS version.

### Development and production commands

```bash
pnpm install
pnpm dev            # http://localhost:5173
pnpm build          # typecheck + production PWA build
pnpm preview        # serve the build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm test:coverage
pnpm e2e
pnpm data:verify
pnpm data:build     # regenerate the Quran dataset (network)
pnpm icons:build
pnpm verify:pwa     # production service-worker/offline check
```

Production PWA verification:

```bash
pnpm build
pnpm preview -- --port 4173 &
pnpm verify:pwa
```

Deployment is a static `dist/` upload with SPA fallback and HTTPS. A Docker image (nginx) is included:

```bash
docker build -t tilawa .
docker run --rm -p 8080:80 tilawa
```

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for hosting, cache headers, and rollback.

---

## Android application

The Android build is a **Capacitor 7.6 wrapper around the same web bundle** — no feature code was forked. The integration lives in `mobile app/tilawa-android-capacitor.patch` (and as a full source snapshot in `tilawa-android-capacitor.zip`); the built artifact is `mobile app/tilawa-debug.apk`.

### Download Tilawa for Android

- **[Download from Google Drive](https://drive.google.com/file/d/1oYzFgLoHn-PADcacS2aRe9tuCpf1P2ch/view?usp=drive_link)** — an alternative download mirror.
- **[Browse GitHub Releases](https://github.com/mohamedragabdev/tilawa/releases)** — the official source for release versions and changelogs.

> **Note:** The Android APK currently provided by this repository is a debug build, not a Google Play release. Keep the Google Drive copy synchronized with the APK attached to the latest GitHub Release.

| Item          | Value                                                |
| ------------- | ---------------------------------------------------- |
| Framework     | Capacitor 7.6.11 (Android WebView)                   |
| App ID / name | `com.mohamedragabdev.tilawa` / `Tilawa`              |
| Platforms     | Android only (no iOS target in this repository)      |
| SDK           | compileSdk/targetSdk 35, minSdk 23, JDK 21           |
| Distribution  | Debug APK; no Google Play listing                    |
| Web assets    | Bundled in the APK; service worker disabled natively |
| Permissions   | `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `INTERNET`  |
| Storage       | WebView IndexedDB (app data and downloaded audio)    |

The native shell serves the bundle from `https://localhost`, so `window.isSecureContext` is true and microphone capture works through Capacitor's Android permission bridge. Because the assets are already inside the APK, the service worker is skipped on native; offline behaviour is provided by the bundled files, while downloads and tafsir still require network on first use.

### Build the Android app

Requirements: Node ≥ 20.19, pnpm 11, JDK 21, Android SDK platform 35 + build-tools 35.0.0.

```bash
git apply "mobile app/tilawa-android-capacitor.patch"
pnpm install
pnpm build
npx cap sync android
cd android && ./gradlew assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

The patch also adds `.github/workflows/android-debug.yml`, which builds and uploads a debug APK on pushes to `main`. See [`mobile app/README.md`](mobile%20app/README.md) for details and for the pre-publishing checklist (versioning, signing, Play requirements).

> The committed APK is a **debug** build signed with the throwaway debug keystore. It is not suitable for store distribution. A release build requires your own keystore, versionCode/versionName, and signing configuration.

---

## Architecture

```mermaid
flowchart TB
  subgraph Device["Browser or Android WebView"]
    UI["React UI<br/>features/*"]
    APP["Application services<br/>and Zustand stores"]
    DOMAIN["Domain logic<br/>quran · memorization · plans · review · audio"]
    RULE["Pure TypeScript<br/>no React · no Dexie"]
    INFRA["Infrastructure adapters"]
    IDB[("IndexedDB<br/>tilawa + tilawa-audio")]
    CACHE[("Cache API<br/>shell · data · engine")]
    ENGINE["@tilawa/core 2.1.0<br/>onnxruntime-web (WASM)"]

    UI --> APP
    APP --> DOMAIN
    APP --> INFRA
    DOMAIN -.- RULE
    INFRA --> IDB
    INFRA --> CACHE
    INFRA --> ENGINE
  end

  MP3Q["MP3Quran API v4<br/>recitations"]
  QENC["QuranEnc API<br/>Tafsir Al-Muyassar"]
  TDEV["tilawa.dev/v2<br/>model + reference"]

  INFRA --> MP3Q
  INFRA --> QENC
  INFRA --> TDEV
```

The web app and the Android shell share the same `src/` tree and the same build. The only native code change is service-worker registration (`src/main.tsx` skips it when `Capacitor.isNativePlatform()`), plus the Android project generated by Capacitor.

---

## Privacy

- **No server, no account.** All user data is stored in IndexedDB on the device.
- **Microphone audio is never recorded or uploaded.** Samples go only to the local WASM speech engine via `getUserMedia` and `AudioWorklet`.
- **Downloaded recitations stay on the device** in the separate `tilawa-audio` database and can be deleted from the Listening page. They are excluded from JSON backups.
- **External requests happen only on demand:** MP3Quran for recitations, QuranEnc for tafsir, and `tilawa.dev` for the engine model/reference on first setup.
- **No analytics, no telemetry, no tracking.**
- Clearing browser data erases local history — export a JSON backup periodically from the Backup page.

---

## Installation

### Web (from source)

```bash
git clone https://github.com/mohamedragabdev/tilawa.git
cd tilawa
pnpm install
pnpm dev
```

Open `http://localhost:5173`. On first use of Live Recitation or Memorization Test, press **Load and prepare** to download the engine model (full ≈ 68 MB, light ≈ 25 MB) and reference; later sessions work offline.

### PWA (installed)

Build and serve over HTTPS, then use the browser's **Install app** action (or the in-app install button on the Settings page). The service worker precaches the shell and Quran data.

### Android

Choose either download source:

- **[Google Drive download](https://drive.google.com/file/d/1oYzFgLoHn-PADcacS2aRe9tuCpf1P2ch/view?usp=drive_link)** — convenient alternative for downloading the APK.
- **[GitHub Releases](https://github.com/mohamedragabdev/tilawa/releases)** — official release page and changelog.
- **[APK included in the repository](mobile%20app/tilawa-debug.apk)** — available when browsing or cloning the repository.

Install the APK on an Android 6.0+ device (minSdk 23), allowing installation from the file source. For a reproducible build, follow the [Android build steps](#build-the-android-app).

---

## Technology stack

| Layer          | Web                                                              | Android                          | Notes                        |
| -------------- | ---------------------------------------------------------------- | -------------------------------- | ---------------------------- |
| UI             | React 19.3, React Router 7.18, Tailwind CSS 4.3, Lucide icons    | Same bundle in Capacitor WebView | RTL-first, Arabic typography |
| Language       | TypeScript 5.9, strict                                           | Same                             |                              |
| Build          | Vite 8.4, `vite-plugin-pwa` 2                                    | Gradle 8 / Android SDK 35        |                              |
| State          | Zustand 5.1                                                      | Same                             |                              |
| Validation     | Zod 4.6                                                          | Same                             | DB records and backups       |
| Storage        | Dexie 4.4 / IndexedDB; Cache API                                 | WebView IndexedDB                | Local-first                  |
| Speech         | `@tilawa/core` 2.1.0 + `onnxruntime-web` 1.30.0 (WASM, 1 thread) | Same                             | Model fetched on first use   |
| Fonts          | Amiri Quran (OFL 1.1), IBM Plex Sans Arabic (OFL 1.1)            | Same                             | Bundled locally              |
| Tests          | Vitest 5, Testing Library, Playwright 1.65                       | Shared web tests                 | 152 unit tests, 17 files     |
| Infrastructure | GitHub Actions CI, Docker + nginx                                | Capacitor Android project        |                              |

---

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — layers, data flow, dependency rule, PWA, external content.
- [`docs/FEATURES-POST-RELEASE.md`](docs/FEATURES-POST-RELEASE.md) — post-release feature scope and honest boundaries.
- [`docs/DATA.md`](docs/DATA.md) — Quran dataset sources, generation, verification, fingerprints.
- [`docs/SPEECH.md`](docs/SPEECH.md) — engine lifecycle, contract, models, evaluation, privacy.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — hosting, headers, verification, rollback.
- [`docs/ADR/`](docs/ADR/) — architecture decision records, including [external-content licensing](docs/ADR/0006-external-content-licensing.md).
- [`mobile app/README.md`](mobile%20app/README.md) — Android wrapper, build, and release checklist.
- [`docs/screenshots/README.md`](docs/screenshots/README.md) — screenshot inventory and capture method.
- [`docs/releases/v2.5.1.md`](docs/releases/v2.5.1.md) — release notes for this documentation release.
- [`CHANGELOG.md`](CHANGELOG.md) — release history derived from tags and commits.

---

## Licensing and attribution

> This section reports what the repository actually contains. It is not legal advice; verify each source before redistribution.

### Application source

The repository has **no root `LICENSE` file**. The source code is therefore not granted an open-source license by default; copyright remains with the author. Third-party dependencies keep their own licenses.

### Quran text, index, and page layout

- **Text and word index:** Tilawa reference dataset `ref-v3` from `@tilawa/core/assets/ref-v3.json` (Hafs ʿan ʿĀṣim), whose word boundaries match the speech engine. The app never edits the text.
- **Surah, juz, hizb, rubʿ, and page metadata:** [Quran.com API v4](https://api-docs.quran.com/), cross-checked against Quran.com's ʿUthmānī text.
- **Mushaf line layout:** derived from Quran.com `mushaf=4` (15 lines per page, 604 pages) by `scripts/build-mushaf-layout.mjs`, then validated so every word is covered exactly once. Only layout coordinates are stored, never a QCF font.
- **Font:** Amiri Quran via `@fontsource/amiri-quran`, SIL Open Font License 1.1. QCF/QPC page fonts are **not** used.
- No Quran text, tafsir text, or audio is re-hosted by this repository.

### Speech engine and models

- [`@tilawa/core`](https://www.npmjs.com/package/@tilawa/core) 2.1.0 — MIT (per its package metadata).
- [ONNX Runtime Web](https://onnxruntime.ai/) 1.30.0 — MIT.
- Model weights and reference bytes are fetched from `https://tilawa.dev/v2/`; they are **not** committed here. Consult the engine project's terms before redistributing model files.

### Recitations — MP3Quran

- Source: `https://api.mp3quran.net/v4` (no API key).
- MP3Quran's published privacy/rights page permits use of site material and links; Tilawa streams from the source, never re-hosts files, attributes MP3Quran and the reciter, and leaves downloading as an explicit user action. Rights remain with the reciter and MP3Quran.
- Ayah timings are produced automatically and may be off by up to ~50 ms. If a verified timing window is missing, ayah playback is refused rather than guessed.

### Tafsir — QuranEnc

- Source: `https://quranenc.com/api/v1/translation/aya/arabic_moyassar/{surah}/{ayah}`.
- Publisher: King Fahd Complex for the Printing of the Holy Quran, Madinah. Edition `1.0.1` (verified 2026-11-09).
- QuranEnc's terms allow reuse without modification, with clear attribution to the publisher/source, edition number, and version metadata. Tilawa displays the text unchanged with attribution and caches it for 30 days.
- If the source edition changes, update `src/domain/tafsir/index.ts` and re-verify before release.

### Fonts, icons, and libraries

- IBM Plex Sans Arabic — SIL OFL 1.1; Amiri Quran — SIL OFL 1.1.
- Lucide — ISC.
- React, React DOM, React Router, Zustand, Zod, Vite, Vitest, Tailwind CSS, `vite-plugin-pwa`, Workbox — MIT.
- Dexie — Apache-2.0. Playwright and TypeScript — Apache-2.0. ESLint and its plugins — MIT.

Full third-party license texts remain with their packages; consult `node_modules/<package>/LICENSE` or the upstream projects.

---

## Contributing

1. Create a focused branch from `main`; do not rewrite published history.
2. Keep the dependency rule (`features → application → domain`) and keep `domain` free of React/Dexie.
3. Never commit model files (`*.onnx`), downloaded audio, user backups, or secrets.
4. Run the full gate before opening a pull request:

```bash
pnpm data:verify
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm build
pnpm e2e
```

5. Update the relevant document under `docs/` and add a `CHANGELOG.md` entry when behaviour changes.
6. For content or licensing changes, update [`docs/ADR/0006-external-content-licensing.md`](docs/ADR/0006-external-content-licensing.md) with the verification date and source terms.

Bug reports should include the browser/Android version, whether the engine was prepared, the relevant page or surah/ayah, and console output from the optional speech debug flag.

---

## Acknowledgements

- The Tilawa speech engine team for `@tilawa/core` and the hosted model/reference assets.
- [Quran.com](https://quran.com) for the API and the `mushaf=4` line layout that makes the 604-page reader possible.
- [MP3Quran.net](https://www.mp3quran.net) and every reciter whose recordings are streamed from the source.
- [QuranEnc](https://quranenc.com) and the King Fahd Complex for Tafsir Al-Muyassar.
- The Amiri and IBM Plex font projects, Lucide, and the maintainers of the open-source libraries listed above.
- Every reader and memorizer whose feedback shaped the honest uncertainty states and the explicit pass/fail rules.

---

## Known limitations

- **Recognition quality is device- and environment-dependent.** The optional real-audio E2E test is opt-in (`TILAWA_E2E_SPEECH=1` plus a 16 kHz mono WAV of Al-Fātiḥah), so it is skipped in the default suite; background noise, accent, and hardware still affect accuracy. No result is fabricated when the microphone is unavailable.
- **No diacritic or tajweed grading.** `@tilawa/core` 2.1.0 grades memorization at the word/passage level only. Yellow means engine uncertainty, not a proven diacritic error.
- **First engine setup needs network** (~25–68 MB). Later sessions work offline.
- **Ayah timings may drift up to ~50 ms**, and the source's server-side clip endpoint was not usable during verification; playback uses only documented timing windows.
- **Tafsir needs network on first request**, then caches for 30 days. A source edition change requires a code update and re-verification.
- **Android is a debug build.** No release signing, no Play Store listing, no iOS target.
- **No cross-device sync.** Transfer is manual JSON export/restore; audio downloads are excluded.
- **Quran data loads as a single ~1.7 MB file** at boot. Acceptable locally; splitting it is future work.
- **External source terms can change.** Re-check the licensing ADR before broad redistribution.
- **No public web deployment is published by this repository.** Hosting is your responsibility; HTTPS is mandatory for microphone and service worker.
