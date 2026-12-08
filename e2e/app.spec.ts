import { expect, test } from '@playwright/test';

const NAV = { name: 'التنقل الرئيسي' } as const;

test('dashboard boots with the verified mushaf loaded', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /حيّاك الله/ })).toBeVisible();
  await expect(page.getByRole('navigation', NAV)).toBeVisible();
  await expect(page.getByText('سلسلة النشاط')).toBeVisible();
  await expect(page.getByText('متابعة القراءة')).toBeVisible();
});

test('reader opens Al-Fatiha, renders ayahs, and persists a bookmark', async ({ page }) => {
  await page.goto('/read');
  await expect(page.getByRole('heading', { name: 'اقرأ وتنقّل في المصحف' })).toBeVisible();

  await page.getByRole('link', { name: 'الفاتحة', exact: true }).click();
  await expect(page).toHaveURL(/\/read\/surah\/1/);
  await expect(page.getByRole('heading', { name: /سورة الفاتحة/ })).toBeVisible();

  const firstAyah = page.getByRole('article', { name: 'الآية 1 من سورة الفاتحة' });
  await expect(firstAyah).toBeVisible();
  await expect(firstAyah).toContainText('بِسْمِ');

  await firstAyah.getByRole('button', { name: 'إضافة علامة' }).click();
  await expect(firstAyah.getByRole('button', { name: 'إزالة العلامة' })).toBeVisible();

  await page.goto('/read');
  await page.getByRole('button', { name: 'العلامات' }).click();
  await expect(page.getByText(/سورة الفاتحة · الآية ١/).last()).toBeVisible();
});

test('reader search finds real ayahs', async ({ page }) => {
  await page.goto('/read');
  const search = page.getByRole('textbox', { name: 'بحث في نص المصحف' });
  await search.fill('الرحمن');

  await expect(page.getByText(/نتيجة|لا نتائج/)).toBeVisible();
  const hits = page.locator('a[href*="?ayah="]');
  await expect(hits.first()).toBeVisible();
  const href = await hits.first().getAttribute('href');
  expect(href).toMatch(/^\/read\/surah\/\d+\?ayah=\d+$/);
});

test('reader jumps to a specific ayah of Al-Baqarah', async ({ page }) => {
  await page.goto('/read/surah/2?ayah=255');
  await expect(page.getByRole('heading', { name: /سورة البقرة/ })).toBeVisible();
  const ayah = page.getByRole('article', { name: 'الآية 255 من سورة البقرة' });
  await expect(ayah).toBeVisible();
  await expect(ayah).toContainText('ٱلل');
});

test('revision flow adds a card, reveals it, and grades it', async ({ page }) => {
  await page.goto('/revision');
  await expect(page.getByRole('heading', { name: 'ثبّت محفوظك بالمراجعة المتباعدة' })).toBeVisible();

  await page.getByRole('button', { name: 'مقطع جديد' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'إضافة' }).click();

  await expect(page.getByRole('button', { name: 'أظهر المقطع' })).toBeVisible();
  await page.getByRole('button', { name: 'أظهر المقطع' }).click();
  await expect(page.getByText(/الفاتحة/).first()).toBeVisible();

  await page.getByRole('button', { name: /جيد/ }).click();
  await expect(page.getByText('لا مراجعات مستحقة الآن')).toBeVisible();
});

test('creating a hifz track persists and shows progress', async ({ page }) => {
  await page.goto('/hifz');
  await page
    .getByRole('button', { name: /هدف جديد|أنشئ أول هدف/ })
    .first()
    .click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /إنشاء الهدف/ }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText(/حفظ الفاتحة/)).toBeVisible();
  await expect(page.getByText(/من ٧ آية/)).toBeVisible();
});

test('theme choice is applied and survives a reload', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'إعدادات التطبيق' })).toBeVisible();

  await page.getByRole('radio', { name: 'داكن' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'إعدادات التطبيق' })).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('backup export downloads a JSON file', async ({ page }) => {
  await page.goto('/backup');
  await expect(page.getByRole('heading', { name: 'بياناتك ملكك، احتفظ بها' })).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /إنشاء وتنزيل النسخة/ }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toMatch(/^tilawa-backup-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(page.getByText(/نُزّلت النسخة الاحتياطية/)).toBeVisible();
});

test('unknown route shows the not-found page', async ({ page }) => {
  await page.goto('/does-not-exist');
  await expect(page.getByRole('heading', { name: 'هذه الصفحة غير موجودة' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'الرئيسية' }).click();
  await expect(page).toHaveURL('/');
});

test('mobile navigation exposes the four primary sections', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const bottomNav = page.getByRole('navigation', { name: 'التنقل السفلي' });
  await expect(bottomNav).toBeVisible();
  for (const label of ['الرئيسية', 'المصحف', 'مباشر', 'اختبار']) {
    await expect(bottomNav.getByRole('link', { name: new RegExp(label) })).toBeVisible();
  }
});
