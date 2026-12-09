/**
 * Captures the real application screenshots used by README.md.
 *
 * Usage:
 *   pnpm dev -- --host 127.0.0.1 --port 5173 &
 *   node scripts/capture-screenshots.mjs
 *
 * Override the target with BASE_URL, e.g. a preview server:
 *   BASE_URL=http://127.0.0.1:4173 node scripts/capture-screenshots.mjs
 */
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const baseUrl = process.env.BASE_URL ?? 'http://127.0.0.1:5173';
const outputDir = 'docs/screenshots';

const DESKTOP = [
  ['home', '/'],
  ['mushaf-page-1', '/read/mushaf/1'],
  ['mushaf-page-3', '/read/mushaf/3'],
  ['reader-fatiha', '/read/surah/1'],
  ['reader-baqarah', '/read/surah/2?ayah=255'],
  ['live-recitation', '/live'],
  ['memorization-test', '/test'],
  ['listen', '/listen'],
  ['hifz-plan', '/hifz'],
  ['progress', '/progress'],
  ['settings', '/settings'],
  ['backup', '/backup'],
];

const MOBILE = [
  ['mobile-home', '/'],
  ['mobile-mushaf', '/read/mushaf/1'],
  ['mobile-live', '/live'],
];

async function open(page, path) {
  await page.goto(`${baseUrl}${path}`, { waitUntil: 'networkidle' }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready).catch(() => undefined);
  await page.waitForTimeout(900);
}

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch();

try {
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    deviceScaleFactor: 1,
    locale: 'ar',
  });
  const page = await desktop.newPage();
  for (const [name, path] of DESKTOP) {
    await open(page, path);
    await page.screenshot({ path: `${outputDir}/${name}.png` });
    console.log(`captured ${name}.png`);
  }
  await desktop.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'ar',
    isMobile: true,
    hasTouch: true,
  });
  const phone = await mobile.newPage();
  for (const [name, path] of MOBILE) {
    await open(phone, path);
    await phone.screenshot({ path: `${outputDir}/${name}.png` });
    console.log(`captured ${name}.png`);
  }
  await mobile.close();
} finally {
  await browser.close();
}
