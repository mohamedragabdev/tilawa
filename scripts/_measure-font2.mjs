import { chromium } from '@playwright/test';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1300 } });
await page.goto('http://127.0.0.1:5173/read/mushaf/578');
await page.waitForSelector('.mushaf-word');
await page.evaluate(() => document.fonts.ready);
const result = await page.evaluate(async () => {
  const [quran, layout] = await Promise.all([
    fetch('/data/quran.json').then((r) => r.json()),
    fetch('/data/mushaf-layout.json').then((r) => r.json()),
  ]);
  const ayahByKey = new Map();
  for (const a of quran.ayahs) ayahByKey.set(`${a.s}:${a.a}`, a);
  const canvas = document.createElement('canvas').getContext('2d');
  canvas.font = '100px "Amiri Quran"';
  const em = (t) => canvas.measureText(t).width / 100;
  const space = em(' ');
  const marker = 1.75;
  const perPage = [];
  for (const p of layout.pages) {
    let pm = 0;
    for (const line of p.lines) {
      if (!line.length) continue;
      let w = 0;
      let items = 0;
      for (const [s, a, from, to] of line) {
        const rec = ayahByKey.get(`${s}:${a}`);
        const words = rec.w.slice(from - 1, to);
        for (const word of words) { w += em(word); items += 1; }
        if (to === rec.w.length) { w += marker + space; items += 1; }
      }
      w += space * Math.max(0, items - 1);
      if (w > pm) pm = w;
    }
    perPage.push({ page: p.page, em: pm });
  }
  // cross-check page 578 against DOM
  const p578 = perPage.find((x) => x.page === 578);
  const rows = [...document.querySelectorAll('.mushaf-line--words')];
  const domMax = Math.max(...rows.map((l) => [...l.children].reduce((s, c) => s + c.getBoundingClientRect().width, 0)));
  const avail = rows[0].clientWidth;
  const sorted = [...perPage].sort((a, b) => b.em - a.em);
  return { max: sorted[0], top: sorted.slice(0, 8), p578Em: p578.em, domMax, avail, domEm: domMax / parseFloat(getComputedStyle(document.querySelector('.mushaf-lines')).fontSize) };
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
