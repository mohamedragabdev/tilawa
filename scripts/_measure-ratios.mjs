import { chromium } from '@playwright/test';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1300 } });
for (const n of [1, 2, 3, 50, 578, 604]) {
  await page.goto(`http://127.0.0.1:5173/read/mushaf/${n}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForSelector('.mushaf-page');
  const ratios = await page.evaluate(() => {
    const lines = [...document.querySelectorAll('.mushaf-line--words')];
    return lines.map((line) => {
      const avail = line.clientWidth;
      let nat = 0;
      for (const child of line.children) nat += child.getBoundingClientRect().width;
      return +(nat / avail).toFixed(3);
    });
  });
  console.log(n, JSON.stringify(ratios));
}
await browser.close();
