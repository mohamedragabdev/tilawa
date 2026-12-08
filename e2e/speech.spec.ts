import { expect, test } from '@playwright/test';

/**
 * Real-audio speech test.
 *
 * The rest of the suite never downloads the 25–68 MB model or touches the microphone.
 * This test is opt-in because it needs a real recitation WAV on disk:
 *
 *   ffmpeg -i fatiha.mp3 -ac 1 -ar 16000 -c:a pcm_s16le fatiha.wav
 *   TILAWA_E2E_SPEECH=1 TILAWA_E2E_AUDIO=$PWD/fatiha.wav pnpm e2e
 *
 * Chromium's fake device replays the file as a genuine microphone stream, so the
 * engine performs real inference. Nothing about the result is mocked.
 */
const enabled = process.env.TILAWA_E2E_SPEECH === '1';
const audio = process.env.TILAWA_E2E_AUDIO ?? '';

test.use({
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${audio}%noloop`,
    ],
  },
  permissions: ['microphone'],
});

test.describe('speech engine with real recitation audio', () => {
  test.skip(!enabled || !audio, 'set TILAWA_E2E_SPEECH=1 and TILAWA_E2E_AUDIO=<16k mono wav>');

  test('downloads the model, recognizes Al-Fatiha, stops, and reloads offline-ready', async ({
    page,
  }) => {
    test.setTimeout(600_000);

    await page.goto('/');
    await expect(page.getByRole('heading', { name: /حيّاك الله/ })).toBeVisible();

    await page.goto('/settings');
    await page.getByRole('radio', { name: /خفيف/ }).click();

    await page.goto('/live');
    const engineBadge = page.getByText(/المحرّك جاهز/).first();
    await expect(engineBadge).toBeVisible({ timeout: 300_000 });
    await expect(page.getByText(/تعذّر/)).toHaveCount(0);

    await page.getByRole('button', { name: 'بدء التلاوة' }).click();
    await expect(page.getByText('يستمع المحرّك الآن')).toBeVisible({ timeout: 30_000 });

    // The tracker locks and the expected ayah advances only if inference really ran.
    await expect(page.getByText(/موضع مثبّت/)).toBeVisible({ timeout: 120_000 });
    await expect
      .poll(
        async () => {
          const text = await page.locator('body').innerText();
          const match = text.match(/([٠-٩\d]+) كلمة متعرَّف عليها/);
          if (!match) return 0;
          const ascii = match[1].replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
          return Number.parseInt(ascii, 10);
        },
        { timeout: 120_000, intervals: [1_000, 2_000, 5_000] },
      )
      .toBeGreaterThan(5);

    await expect(page.getByText(/الفاتحة\s*·\s*[٠-٩\d]+/).first()).toBeVisible({
      timeout: 120_000,
    });

    await page.getByRole('button', { name: 'إيقاف التلاوة' }).click();
    await expect(page.getByText(/اضغط للتلاوة/)).toBeVisible({ timeout: 40_000 });

    // A reload must re-initialize from cache without touching the network for assets.
    const failed: string[] = [];
    page.on('requestfailed', (request) => failed.push(request.url()));
    await page.reload();
    await expect(engineBadge).toBeVisible({ timeout: 180_000 });
    expect(failed.filter((url) => url.includes('/assets/') && url.endsWith('.wasm'))).toEqual([]);
  });
});
