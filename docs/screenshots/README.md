# Screenshots

Every image here was captured from the application in this repository — no mockups, no edited text, no stock photos.

## Inventory

| File                      | View             | Route                    | Notes                                       |
| ------------------------- | ---------------- | ------------------------ | ------------------------------------------- |
| `home.png`                | Desktop 1440×960 | `/`                      | Dashboard with today's summary              |
| `mushaf-page-1.png`       | Desktop 1440×960 | `/read/mushaf/1`         | Al-Fātiḥah, opening page                    |
| `mushaf-page-3.png`       | Desktop 1440×960 | `/read/mushaf/3`         | Al-Baqarah, full 15-line page               |
| `reader-fatiha.png`       | Desktop 1440×960 | `/read/surah/1`          | Surah reader                                |
| `reader-baqarah.png`      | Desktop 1440×960 | `/read/surah/2?ayah=255` | Ayat al-Kursī with ayah actions             |
| `live-recitation.png`     | Desktop 1440×960 | `/live`                  | Live recitation setup (engine not prepared) |
| `memorization-test.png`   | Desktop 1440×960 | `/test`                  | Test setup and concealment                  |
| `listen.png`              | Desktop 1440×960 | `/listen`                | MP3Quran catalogue                          |
| `hifz-plan.png`           | Desktop 1440×960 | `/hifz`                  | Memorization plan                           |
| `progress.png`            | Desktop 1440×960 | `/progress`              | Statistics                                  |
| `settings.png`            | Desktop 1440×960 | `/settings`              | Settings, including the app version         |
| `backup.png`              | Desktop 1440×960 | `/backup`                | JSON backup and restore                     |
| `mobile-home.png`         | 390×844, DPR 2   | `/`                      | Responsive web at a phone viewport          |
| `mobile-mushaf.png`       | 390×844, DPR 2   | `/read/mushaf/1`         | Responsive Mushaf at a phone viewport       |
| `mobile-live.png`         | 390×844, DPR 2   | `/live`                  | Responsive live recitation                  |
| `mobile-phone-home.png`   | Android device   | —                        | Captured from the Capacitor debug APK       |
| `mobile-phone-mushaf.png` | Android device   | —                        | Captured from the Capacitor debug APK       |

The two `mobile-phone-*` files were originally shipped in `mobile app/` and are copied here so the README can reference a single directory.

## Regenerate the web screenshots

Start a dev server, then run the capture script:

```bash
pnpm dev -- --host 127.0.0.1 --port 5173
node scripts/capture-screenshots.mjs
```

To capture a production build instead:

```bash
pnpm build
pnpm preview -- --port 4173
BASE_URL=http://127.0.0.1:4173 node scripts/capture-screenshots.mjs
```

The script waits for `document.fonts.ready` and 900 ms of settling time before each shot so the Amiri Quran text and page layout are fully rendered.

## Rules

- Never commit a screenshot that shows invented data, a broken layout, or a feature that is not implemented.
- Keep the paragraph text of the Quran visible only where the running application renders it; do not paste text into images.
- If a page changes visually, re-capture all shots in the same run so the set stays consistent.
- Android screenshots must come from the actual APK, not a resized browser viewport.
