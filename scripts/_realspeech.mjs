import { chromium } from '@playwright/test';
const audio = process.env.AUDIO ?? '/tmp/opencode/fatiha.wav';
const browser = await chromium.launch({ args: [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-audio-capture=${audio}%noloop`,
]});
const context = await browser.newContext({ permissions: ['microphone'], viewport: { width: 1200, height: 1000 } });
const page = await context.newPage();
page.on('console', (m) => { const t = m.text(); if (t.includes('checker event') || t.includes('tracker state')) console.log('CONSOLE', t.slice(0, 200)); });
await page.goto('http://127.0.0.1:5173/settings');
await page.getByRole('radio', { name: /خفيف/ }).click();
await page.goto('http://127.0.0.1:5173/test?surah=1&from=1&to=7');
await page.getByText(/المحرّك جاهز|جهّز المحرّك/).first().waitFor({ timeout: 300000 });
console.log('engine ready');
await page.getByRole('button', { name: 'ابدأ التسميع' }).click();
await page.waitForTimeout(56000);
await page.getByRole('button', { name: 'أنهِ التسميع' }).click();
await page.waitForTimeout(7000);
const res = await page.evaluate(async () => {
  const words = [...document.querySelectorAll('.word-span[data-feedback]')];
  const counts = {};
  for (const w of words) counts[w.dataset.feedback] = (counts[w.dataset.feedback] ?? 0) + 1;
  const list = words.map(w => `${w.textContent}:${w.dataset.feedback}`);
  // read the stored test record from IndexedDB
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('tilawa');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const tx = db.transaction('memorizationTests', 'readonly');
  const all = await new Promise((resolve, reject) => {
    const req = tx.objectStore('memorizationTests').getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const last = all[all.length - 1];
  return {
    counts,
    list,
    resultText: document.body.innerText.slice(0, 2200),
    stored: last ? {
      accuracy: last.accuracy, coverage: last.coverage, correct: last.correct,
      incorrect: last.incorrect, missing: last.missing, uncertain: last.uncertain,
      extra: last.extra, recognized: last.recognized, passed: last.passed,
      scoringVersion: last.scoringVersion, words: last.wordCount,
      evalCount: last.evaluatedWords?.length,
      evalStates: (last.evaluatedWords ?? []).reduce((a,w)=>{a[w.state]=(a[w.state]??0)+1;return a;},{}),
      mistakes: last.mistakes?.map(m=>`${m.errorClass}/${m.state}@${m.surah}:${m.ayah}:${m.word}`),
    } : null,
  };
});
console.log('RESULT', JSON.stringify(res, null, 1));
await page.screenshot({ path: `/tmp/opencode/test-${process.env.TAG ?? 'full'}.png`, fullPage: true });
await browser.close();
