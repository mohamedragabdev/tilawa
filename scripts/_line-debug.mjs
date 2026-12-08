import { chromium } from '@playwright/test';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1300 } });
await page.goto('http://127.0.0.1:5173/read/mushaf/578');
await page.waitForSelector('.mushaf-word');
await page.evaluate(() => document.fonts.ready);
const out = await page.evaluate(async () => {
  const quran = await fetch('/data/quran.json').then((r) => r.json());
  const layout = await fetch('/data/mushaf-layout.json').then((r) => r.json());
  const ayahByKey = new Map();
  for (const a of quran.ayahs) ayahByKey.set(`${a.s}:${a.a}`, a);
  const p = layout.pages.find((x) => x.page === 578);
  const rows = [...document.querySelectorAll('.mushaf-line--words')];
  const lines = rows.map((line) => {
    let sum = 0;
    for (const c of line.children) sum += c.getBoundingClientRect().width;
    const spans = [...line.children].map((c) => `${c.textContent}:${Math.round(c.getBoundingClientRect().width)}`);
    return { avail: line.clientWidth, sum: Math.round(sum), ratio: +(sum / line.clientWidth).toFixed(3), spans };
  });
  const canvas = document.createElement('canvas').getContext('2d');
  canvas.font = '16.4288px "Amiri Quran"';
  const even = p.lines.filter((l) => l.length).map((line, i) => {
    let w = 0;
    for (const [s, a, from, to] of line) {
      const rec = ayahByKey.get(`${s}:${a}`);
      for (const word of rec.w.slice(from - 1, to)) w += canvas.measureText(word).width;
      if (to === rec.w.length) w += 16.4288 * 1.75;
    }
    return Math.round(w);
  });
  return { lines, even };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
