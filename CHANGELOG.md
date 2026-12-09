# Changelog

All notable changes to Tilawa are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Dates are taken from the tagged commits; no historical release is invented.

> **Repository note:** Tilawa has no root `LICENSE` file yet, so the source is not offered under an OSI license by default. See [Licensing and attribution](README.md#licensing-and-attribution).

## [2.5.1] — 2026-12-09

Documentation and repository-presentation release prepared to match the completed web + Android product. Tag and GitHub Release publication are pending manual action (no GitHub CLI or token is available in the build environment).

### Added

- English product README covering the web and Android applications, screenshots, architecture, privacy, installation, stack, licensing, and known limitations. The previous Arabic guide is preserved as `README.ar.md`.
- Real application screenshots under `docs/screenshots/` for the dashboard, Mushaf, reader, live recitation, memorization test, listening, progress, settings, and three mobile viewports; plus the Android home/Mushaf captures already shipped in `mobile app/`.
- Screenshot inventory and reproduction guide in `docs/screenshots/README.md`, with a reusable capture script.
- `mobile app/README.md` documenting the Capacitor Android wrapper, permissions, offline behaviour, build steps, and the release-signing checklist.
- This changelog, reconstructed only from the repository's tags and commits.

### Changed

- `package.json` version aligned from the initial `0.1.0` to the current released line, `2.5.1`, so the in-app About/Settings version matches the tag.
- Android section and test counts refreshed in the Arabic guide (152 unit tests across 17 files).

### Fixed

- Prettier formatting of `src/features/reader/MushafPageView.tsx` so the repository-wide `format:check` gate passes. Whitespace only; no behaviour changed.

### Removed

- Temporary Mushaf measurement, font-probe, line-debug, and real-audio helper scripts under `scripts/_*.mjs`. They were never part of the build, test, or release pipeline.

## [2.5.0] — 2026-12-09

> Tagged locally and present in `main`; this tag was never pushed to GitHub and has no GitHub release. The same is true of the local `v2.0.0` tag.

### Added

- Android application delivery built with Capacitor 7.6.11:
  - `mobile app/tilawa-android-capacitor.patch` and `mobile app/tilawa-android-capacitor.zip` containing the Android project, `capacitor.config.ts`, manifest permissions, and native build configuration.
  - `mobile app/tilawa-debug.apk` — installable **debug** build (not a store release).
  - Android home and Mushaf screenshots.
- `.github/workflows/android-debug.yml`: builds and uploads a debug APK on pushes to `main` and on manual dispatch.
- Native WebView served from `https://localhost` with `RECORD_AUDIO`/`MODIFY_AUDIO_SETTINGS`, so the local speech engine and microphone work inside the shell.

### Changed

- The service worker is skipped on native platforms (`Capacitor.isNativePlatform()`), because the app assets are already bundled in the APK.
- Android 15 edge-to-edge handled with `adjustMarginsForEdgeToEdge: "auto"`.

## [2.1.0] — 2026-12-08

> Published as a GitHub release and tag.

### Fixed

- Mushaf pages were rendered as ordinary justified inline text, which produced uneven, article-like pages. Each verified line now renders its words as flex items so justification spreads across every word gap, short lines are centred instead of stretched, and leading blank rows of partial pages rotate to the end so content starts at the top of the sheet, as on a printed page.

## [2.0.0] — 2026-12-08

> Tagged locally on commit `e20c1a6`; never pushed to GitHub, so no GitHub release exists for this version.

### Added

- **Live word-level feedback** derived only from engine observations and checker events, with accessible labels and a replaceable pronunciation analyzer. Green requires a locked word above the confidence floor; yellow is used only for engine uncertainty; diacritic grading is declared unsupported by engine 2.1.0.
- **MP3Quran v4 integration:** reciter/recitation catalogue, streaming, explicit downloads with progress/cancel/delete, a separate audio IndexedDB, offline playback, a global mini-player, and ayah playback from verified timing windows (refused when no window exists).
- **Real 604-page Mushaf:** 15-line Madinah-style layout derived from Quran.com `mushaf=4`, rendered with the local `ref-v3` text and Amiri Quran; surah headings, basmalahs, ayah rosettes, page/juz/hizb header, keyboard and touch page turns, reduced-motion support, and bookmark markers.
- **Memorization evaluation v2:** explicit half-threshold hard fail, accuracy/coverage/correct/incorrect/missing/repeated/uncertain/unsupported counts, persistent session history with filters and pagination, and mistake navigation.
- **True concealment modes:** full (default), progressive, and review, keeping Quran text out of the DOM, aria labels, and titles before an attempt.
- **Tafsir Al-Muyassar** from QuranEnc with verse validation, attribution, edition version, 30-day cache, offline state, and ayah navigation.
- **Database v3** audio-download metadata with v1/v2 migration tests; audio blobs and downloads are excluded from JSON backups.
- Documentation, licensing ADR, 130 unit tests (at the time), and 19 permanent E2E tests including real IndexedDB offline playback.

## [1.0.0] — 2026-12-08

Initial public web release at commit `acf9ab3`, published as GitHub release `v1.0.0`. `package.json` still said `0.1.0` at that commit; the published tag is the authoritative version.

### Added

- Local-first React/Vite PWA with Arabic RTL UI, installable manifest, and service-worker precache.
- Verified Quran dataset (`ref-v3`) with 114 surahs, 6,236 ayahs, 77,433 words, and 604 pages, plus local integrity verification.
- Dashboard, surah/juz/hizb/page/rubʿ browsing, full-text search, bookmarks with notes, and reading history.
- Live recitation and memorization-test pages backed by `@tilawa/core` + ONNX Runtime Web (WASM), with microphone level meter, tracker state, and engine setup.
- Memorization plans, SM-2-inspired revision, progress statistics, settings, and Zod-validated JSON backup/restore.
- Docker/nginx deployment, GitHub Actions CI, architecture documentation, and ADRs.

[2.5.1]: https://github.com/mohamedragabdev/tilawa/compare/v2.1.0...v2.5.1
[2.5.0]: https://github.com/mohamedragabdev/tilawa/commit/22eaa8e
[2.1.0]: https://github.com/mohamedragabdev/tilawa/releases/tag/v2.1.0
[2.0.0]: https://github.com/mohamedragabdev/tilawa/commit/e20c1a6
[1.0.0]: https://github.com/mohamedragabdev/tilawa/releases/tag/v1.0.0
