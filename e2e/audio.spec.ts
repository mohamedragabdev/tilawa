import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { SILENCE_MP3_BASE64 } from './fixtures/silence';

const AUDIO_BYTES = Buffer.from(SILENCE_MP3_BASE64, 'base64');
const RECITATION_CODE = 'mahmoud-husary/r1';

const reciters = {
  data: [
    {
      id: 1,
      code: 'mahmoud-husary',
      name: 'محمود خليل الحصري',
      name_latin: 'Mahmoud Khalil Al-Husary',
      country: 'EG',
      recitation_count: 1,
      photo_url: null,
    },
  ],
};

const recitation = {
  id: 10,
  code: RECITATION_CODE,
  reciter: { id: 1, code: 'mahmoud-husary', name: 'محمود خليل الحصري' },
  riwayahs: [{ code: 'hafs_an_asim', qiraah: 'hafs', name: 'حفص عن عاصم' }],
  qiraahs: ['hafs'],
  style: 'murattal',
  has_ayah_timings: true,
  coverage: { complete: false, surahs: [1] },
  title: 'مرتّل',
  audio: { base: 'https://cdn.tilawa.test/', files: { original: '001.mp3' } },
};

const timings = {
  data: {
    surah: 1,
    complete: true,
    ayahs: [
      [1, 0, 700],
      [2, 700, 1100],
      [3, 1100, 1400],
      [4, 1400, 1600],
      [5, 1600, 1800],
      [6, 1800, 1900],
      [7, 1900, 2000],
    ],
  },
};

const surahAudio = {
  data: {
    surah: 1,
    duration_ms: 2000,
    files: {
      original: {
        url: 'https://cdn.tilawa.test/001.mp3',
        bytes: AUDIO_BYTES.byteLength,
        sha256: null,
        bitrate_kbps: 64,
      },
    },
  },
};

function json(body: unknown) {
  return {
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(body),
  };
}

/** Mirrors the real MP3Quran v4 routes the app uses, with a 2-second test tone. */
async function mockAudioProvider(page: Page) {
  await page.route(/api\.mp3quran\.net\/v4\//, async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;

    if (path.endsWith('/reciters')) return route.fulfill(json(reciters));
    if (path.endsWith('/ayah-timings')) return route.fulfill(json(timings));
    if (/\/surahs\/\d+$/.test(path)) return route.fulfill(json(surahAudio));
    if (path.endsWith('/recitations')) return route.fulfill(json({ data: [recitation] }));
    if (path.startsWith('/v4/recitations/')) {
      return route.fulfill(json({ data: recitation }));
    }
    return route.fulfill({ status: 404, body: 'not mocked' });
  });

  await page.route('https://cdn.tilawa.test/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/mpeg',
      headers: {
        'access-control-allow-origin': '*',
        'content-length': String(AUDIO_BYTES.byteLength),
      },
      body: AUDIO_BYTES,
    }),
  );
}

/** Exposes the <audio> elements the player creates outside the DOM. */
async function trackAudioElements(page: Page) {
  await page.addInitScript(() => {
    const NativeAudio = window.Audio;
    const captured: HTMLAudioElement[] = [];
    class TrackedAudio extends NativeAudio {
      constructor(...args: ConstructorParameters<typeof Audio>) {
        super(...args);
        captured.push(this);
      }
    }
    Object.defineProperty(window, '__tilawaAudios', { value: captured });
    window.Audio = TrackedAudio;
  });
}

function currentTime(page: Page): Promise<number> {
  return page.evaluate(() => {
    const audios = (window as unknown as { __tilawaAudios?: HTMLAudioElement[] }).__tilawaAudios;
    const element = audios?.at(-1);
    return element?.currentTime ?? 0;
  });
}

test('downloads a surah and plays it offline from device storage', async ({ page, context }) => {
  await mockAudioProvider(page);
  await trackAudioElements(page);

  await page.goto('/listen');
  await expect(page.getByRole('heading', { name: 'استمع إلى تلاوات مرتّلة' })).toBeVisible();
  await expect(page.getByText('محمود خليل الحصري').first()).toBeVisible();

  await page.getByRole('button', { name: 'تنزيل السورة' }).click();

  await expect(page.getByText('محمّلة على الجهاز')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'التحميلات على الجهاز' })).toBeVisible();
  await expect(page.getByText('الفاتحة · محمود خليل الحصري')).toBeVisible();
  await expect(page.getByText(/مساحة الصوت:/).first()).not.toContainText('٠ بايت');

  // Cut the network: playback must come from the stored blob, not the provider.
  await context.setOffline(true);
  await expect(page.getByText('دون اتصال')).toBeVisible();

  const row = page.locator('li').filter({ hasText: 'الفاتحة · محمود خليل الحصري' });
  await row.getByRole('button', { name: 'تشغيل', exact: true }).click();

  await expect(page.getByRole('region', { name: 'مشغّل التلاوة' })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'مشغّل التلاوة' }).getByText('سورة الفاتحة', { exact: true }),
  ).toBeVisible();
  await expect.poll(() => currentTime(page), { timeout: 15_000 }).toBeGreaterThan(0.2);
});

test('per-ayah playback seeks to the verified timing window', async ({ page }) => {
  await mockAudioProvider(page);
  await trackAudioElements(page);

  await page.goto('/read/surah/1');
  const ayah = page.getByRole('article', { name: 'الآية 2 من سورة الفاتحة' });
  await expect(ayah).toBeVisible();

  await ayah.click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'إجراءات الآية 2' });
  await menu.getByRole('menuitem', { name: 'استماع للآية' }).click();

  await expect(page.getByRole('region', { name: 'مشغّل التلاوة' })).toBeVisible();
  await expect(page.getByText('الفاتحة · الآية ٢')).toBeVisible();

  // The verified window starts at 700ms; the element must start there, not at 0.
  await expect.poll(() => currentTime(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(0.65);
  const position = await currentTime(page);
  expect(position).toBeLessThan(1.6);
});
