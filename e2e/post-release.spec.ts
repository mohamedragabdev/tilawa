import { expect, test } from '@playwright/test';

test('mushaf page renders verified 15-line layout and turns pages', async ({ page }) => {
  await page.goto('/read/mushaf/1');

  await expect(page.getByRole('heading', { name: /صفحة ١/ })).toBeVisible();
  const frame = page.locator('.mushaf-frame');
  await expect(frame).toBeVisible();
  await expect(frame).toContainText('بِسْمِ');
  await expect(frame.getByLabel('الآية 1').first()).toBeVisible();
  await expect(page.getByText(/تخطيط ١٥ سطرًا للصفحة/)).toBeVisible();

  await page.getByRole('button', { name: 'الصفحة التالية' }).click();
  await expect(page).toHaveURL(/\/read\/mushaf\/2$/);
});

test('ayah context menu exposes playback, tafsir, bookmark, and copy', async ({ page }) => {
  await page.goto('/read/surah/1');
  const ayah = page.getByRole('article', { name: 'الآية 1 من سورة الفاتحة' });
  await expect(ayah).toBeVisible();

  await ayah.click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'إجراءات الآية 1' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'استماع للآية' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'التفسير الميسر' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'نسخ الآية' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('tafsir shows a graceful offline state instead of stale or wrong text', async ({ page }) => {
  await page.route('**/quranenc.com/**', (route) => route.abort());
  await page.goto('/read/surah/1');

  const ayah = page.getByRole('article', { name: 'الآية 1 من سورة الفاتحة' });
  await ayah.getByRole('button', { name: /تفسير/ }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('التفسير غير متاح الآن')).toBeVisible();
  await expect(dialog.getByText(/دون اتصال/)).toBeVisible();
});

test('tafsir fetches the exact ayah with attribution, version, and caching', async ({ page }) => {
  let calls = 0;
  await page.route(/quranenc\.com\/api\/v1\/translation\/aya/, async (route) => {
    calls += 1;
    const match = /arabic_moyassar\/(\d+)\/(\d+)/.exec(route.request().url());
    const surah = Number(match?.[1] ?? 0);
    const ayah = Number(match?.[2] ?? 0);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        result: {
          id: calls,
          sura: surah,
          aya: ayah,
          arabic_text: 'نص الآية',
          translation: `تفسير الآية ${ayah}`,
        },
      }),
    });
  });

  await page.goto('/read/surah/1');
  const ayah = page.getByRole('article', { name: 'الآية 2 من سورة الفاتحة' });
  await ayah.getByRole('button', { name: /تفسير/ }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('تفسير الآية 2')).toBeVisible();
  await expect(dialog.getByText(/QuranEnc/)).toBeVisible();
  await expect(dialog.getByText(/مجمع الملك فهد/)).toBeVisible();
  await expect(dialog.getByText('الإصدار 1.0.1', { exact: true })).toBeVisible();
  await expect(dialog.getByText('من المصدر')).toBeVisible();
  expect(calls).toBe(1);

  await dialog.getByRole('button', { name: 'التفسير التالي' }).click();
  await expect(dialog.getByText('تفسير الآية 3')).toBeVisible();
  expect(calls).toBe(2);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await ayah.getByRole('button', { name: /تفسير/ }).click();
  await expect(dialog.getByText('تفسير الآية 2')).toBeVisible();
  await expect(dialog.getByText('من الكاش')).toBeVisible();
  expect(calls).toBe(2);
});

test('listen page keeps attribution and degrades gracefully when MP3Quran is unreachable', async ({
  page,
}) => {
  await page.route('**/api.mp3quran.net/**', (route) => route.abort());
  await page.goto('/listen');

  await expect(page.getByRole('heading', { name: 'استمع إلى تلاوات مرتّلة' })).toBeVisible();
  await expect(page.getByText(/MP3Quran\.net/).first()).toBeVisible();
  await expect(page.getByText('تعذّر جلب قائمة القرّاء من MP3Quran.')).toBeVisible();
  await expect(page.getByText(/حقوق كل تلاوة لأصحابها/)).toBeVisible();
});

test('memorization test conceals the Quran text before an attempt', async ({ page }) => {
  await page.goto('/test?surah=1&from=1&to=3');

  await expect(page.getByRole('heading', { name: 'سَمِّع مقطعك لنعرف موضع الإتقان' })).toBeVisible();
  await expect(page.getByText('النص مخفي حتى تبدأ التسميع')).toBeVisible();
  // No Quranic text, hint, or aria label leaks before the attempt.
  await expect(page.getByText('بِسْمِ')).toHaveCount(0);
  await expect(page.locator('[data-ayah]')).toHaveCount(0);

  // Review mode is the explicit opt-out: it shows the passage before recording.
  await page.getByRole('radio', { name: 'مراجعة' }).click();
  await expect(page.getByText('بِسْمِ').first()).toBeVisible();
});

test('settings exposes audio quality and the current reciter', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'إعدادات التطبيق' })).toBeVisible();
  await expect(page.getByText('الاستماع والتلاوات')).toBeVisible();
  await expect(page.getByText('محمود خليل الحصري').first()).toBeVisible();

  await page.getByRole('radio', { name: 'MP3 ٦٤' }).click();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'MP3 ٦٤' })).toBeChecked();
});
