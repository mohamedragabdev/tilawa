/**
 * Production PWA smoke test.
 *
 * Serves the built app with `npm run preview`, then verifies that the service
 * worker is registered, controls the page, and that the reader still works with
 * the network disabled (Quran data + shell served from precache).
 *
 * Usage: npm run preview -- --port 4173 &  npm run verify:pwa
 */
import { chromium } from '@playwright/test';

const base = process.env.PWA_BASE_URL ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch();
const context = await browser.newContext({ locale: 'ar' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

try {
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: /حيّاك الله/ }).waitFor({ timeout: 30_000 });

  const sw = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return { supported: false };
    const registration = await navigator.serviceWorker.ready;
    return {
      supported: true,
      scope: registration.scope,
      active: registration.active?.state ?? null,
      controller: Boolean(navigator.serviceWorker.controller),
    };
  });

  await page.reload({ waitUntil: 'networkidle' });
  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));

  await context.setOffline(true);
  await page.goto(`${base}/read/surah/1`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: /سورة الفاتحة/ }).waitFor({ timeout: 20_000 });
  const ayah = await page.getByRole('article', { name: 'الآية 1 من سورة الفاتحة' }).innerText();
  await context.setOffline(false);

  const manifest = await page.evaluate(async () => {
    const link = document.querySelector('link[rel="manifest"]');
    if (!link) return null;
    const response = await fetch(link.getAttribute('href'));
    const json = await response.json();
    return {
      name: json.name,
      display: json.display,
      startUrl: json.start_url,
      icons: json.icons?.length ?? 0,
    };
  });

  const result = {
    serviceWorker: sw,
    controlledAfterReload: controlled,
    offlineReader: { ayah: ayah.slice(0, 48), ok: ayah.includes('بِسْمِ') },
    manifest,
    pageErrors: errors,
  };
  console.log(JSON.stringify(result, null, 2));

  if (!sw.supported || !controlled || !result.offlineReader.ok || errors.length > 0) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
