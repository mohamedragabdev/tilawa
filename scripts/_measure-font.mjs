import { chromium } from '@playwright/test';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1300 } });
await page.goto('http://127.0.0.1:5173/read/mushaf/1');
await page.evaluate(() => document.fonts.ready);
const result = await page.evaluate(async () => {
  const [quran, layout] = await Promise.all([
    fetch('/data/quran.json').then((r) => r.json()),
    fetch('/data/mushaf-layout.json').then((r) => r.json()),
  ]);
  const ayahByKey = new Map();
  for (const a of quran.ayahs) ayahByKey.set(`${a.s}:${a.a}`, a);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = '22px "Amiri Quran"';
  const space = ctx.measureText(' ').width;
  const marker = 22 * 1.75; // min-width of ayah rosette at 22px em
  let max = { em: 0, page: 0, line: 0 };
  const pageMax = [];
  for (const p of layout.pages) {
    let pm = 0;
    p.lines.forEach((line, index) => {
      if (!line.length) return;
      let w = 0;
      let items = 0;
      for (const [s, a, from, to] of line) {
        const rec = ayahByKey.get(`${s}:${a}`);
        if (!rec) continue;
        const words = rec.w.slice(from - 1, to);
        for (const word of words) { w += ctx.measureText(word).width; items += 1; }
        if (to === rec.w.length) { w += marker + space; items += 1; }
      }
      w += space * Math.max(0, items - 1);
      if (w > pm) pm = w;
      if (w > max.em) max = { em: w / 22, page: p.page, line: index + 1 };
    });
    pageMax.push({ page: p.page, em: pm / 22 });
  }
  pageMax.sort((a, b) => b.em - a.em);
  return { max, top: pageMax.slice(0, 10), median: pageMax[Math.floor(pageMax.length / 2)] };
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
