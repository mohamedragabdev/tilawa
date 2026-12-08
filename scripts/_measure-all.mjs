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
  const reference = document.querySelector('.mushaf-lines');
  const fontSize = parseFloat(getComputedStyle(reference).fontSize);
  const available = document.querySelector('.mushaf-line--words').clientWidth;
  const host = document.createElement('div');
  host.style.cssText = `position:absolute;left:-99999px;top:0;font-family:"Amiri Quran",serif;font-size:${fontSize}px;line-height:1;white-space:nowrap;`;
  document.body.appendChild(host);
  const perPage = [];
  for (const p of layout.pages) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;align-items:center;justify-content:flex-start;white-space:nowrap;';
    let pm = 0;
    for (const line of p.lines) {
      if (!line.length) continue;
      wrap.textContent = '';
      for (const [s, a, from, to] of line) {
        const rec = ayahByKey.get(`${s}:${a}`);
        for (const word of rec.w.slice(from - 1, to)) {
          const span = document.createElement('span');
          span.textContent = word;
          wrap.appendChild(span);
        }
        if (to === rec.w.length) {
          const marker = document.createElement('span');
          marker.textContent = '۝';
          marker.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;min-width:1.75em;height:1.75em;margin-inline:0.12em;font-size:0.5em;';
          wrap.appendChild(marker);
        }
      }
      host.appendChild(wrap);
      let sum = 0;
      for (const child of wrap.children) sum += child.getBoundingClientRect().width;
      if (sum > pm) pm = sum;
      host.removeChild(wrap);
    }
    perPage.push({ page: p.page, width: pm, em: pm / fontSize, ratio: pm / available });
  }
  host.remove();
  const sorted = [...perPage].sort((a, b) => b.em - a.em);
  return { fontSize, available, top: sorted.slice(0, 10), maxEm: sorted[0].em };
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
