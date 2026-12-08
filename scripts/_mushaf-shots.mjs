import { chromium } from '@playwright/test';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1300 }, deviceScaleFactor: 2 });
for (const n of [1, 2, 3, 50, 578, 604]) {
  await page.goto(`http://127.0.0.1:5173/read/mushaf/${n}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForSelector('.mushaf-page');
  await page.waitForTimeout(250);
  const metrics = await page.evaluate(() => {
    const pageEl = document.querySelector('.mushaf-page');
    const lines = [...document.querySelectorAll('.mushaf-line')];
    const words = [...document.querySelectorAll('.mushaf-word')];
    const r = pageEl.getBoundingClientRect();
    let overflow = 0;
    for (const line of lines) {
      const lr = line.getBoundingClientRect();
      for (const child of line.children) {
        const cr = child.getBoundingClientRect();
        if (cr.right > lr.right + 1 || cr.left < lr.left - 1) overflow += 1;
      }
    }
    return {
      w: Math.round(r.width), h: Math.round(r.height), ratio: +(r.width / r.height).toFixed(3),
      rows: lines.length, words: words.length, overflow,
      font: getComputedStyle(document.querySelector('.mushaf-lines')).fontSize,
      lineHeights: lines.slice(0, 3).map((l) => Math.round(l.getBoundingClientRect().height)),
      scrollW: document.documentElement.scrollWidth,
    };
  });
  console.log(n, JSON.stringify(metrics));
  const frame = page.locator('.mushaf-frame');
  await frame.screenshot({ path: `/tmp/opencode/mushaf-new-${n}.png` });
}
await browser.close();
