import { chromium } from '@playwright/test';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1000 } });
await page.goto('http://127.0.0.1:5173/read/mushaf/1');
await page.evaluate(() => document.fonts.ready);
const result = await page.evaluate(async () => {
  const [quran, layout] = await Promise.all([
    fetch('/data/quran.json').then((r) => r.json()),
    fetch('/data/mushaf-layout.json').then((r) => r.json()),
  ]);
  const ayahByKey = new Map();
  for (const a of quran.ayahs) ayahByKey.set(`${a.s}:${a.a}`, a);
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font-family:"Amiri Quran",serif;font-size:22px;';
  document.body.appendChild(probe);
  let max = { width: 0, page: 0, line: 0, text: '' };
  for (const p of layout.pages) {
    p.lines.forEach((line, index) => {
      if (!line.length) return;
      const parts = [];
      for (const [s, a, from, to] of line) {
        const rec = ayahByKey.get(`${s}:${a}`);
        if (!rec) continue;
        parts.push(rec.w.slice(from - 1, to).join(' '));
        if (to === rec.w.length) parts.push('۝');
      }
      probe.textContent = parts.join(' ');
      const width = probe.getBoundingClientRect().width;
      if (width > max.width) max = { width, page: p.page, line: index + 1, text: parts.join(' ').slice(0, 40) };
    });
  }
  probe.remove();
  return max;
});
console.log(result);
await browser.close();
