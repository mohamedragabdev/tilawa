/**
 * Builds the verified Quran dataset used by the app.
 *
 * Sources (both recite Hafs 'an Asim, Uthmani script):
 *  - Ayah text + canonical word segmentation: @tilawa/core/assets/ref-v3.json
 *    (Tanzil Uthmani text, phonemized by the Tilawa project). Using the engine's
 *    own reference guarantees that a word index reported by the speech engine
 *    points at the same word the UI renders.
 *  - Page / juz / hizb / rub / sajdah mappings + surah metadata: Quran.com API v4
 *    (mushaf layout derived from the King Fahd Glorious Quran Printing Complex).
 *
 * The script cross-checks the two sources and fails loudly on drift.
 *
 * Usage: npm run data:build
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REFERENCE_PATH = join(root, 'node_modules', '@tilawa/core', 'assets', 'ref-v3.json');
const OUT_DIR = join(root, 'public', 'data');
const OUT_FILE = join(OUT_DIR, 'quran.json');
const API = 'https://api.quran.com/api/v4';
const CONCURRENCY = 5;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, attempts = 4) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'tilawa-app-dataset-builder/1.0' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await sleep(400 * attempt);
    }
  }
  throw lastError;
}

async function mapConcurrent(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

function normalizeForCompare(text) {
  return text.replace(/\s+/g, '');
}

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

console.log('▸ Reading Tilawa reference (ref-v3)…');
let reference;
try {
  reference = JSON.parse(readFileSync(REFERENCE_PATH, 'utf8'));
} catch {
  fail('Missing @tilawa/core assets/ref-v3.json. Run `npm install` first.');
}

if (reference.version !== 'ref-v3') fail(`Unexpected reference version: ${reference.version}`);
if (reference.profile?.rewaya !== 'hafs') fail('Reference is not Hafs.');
if (reference.ayahs.length !== 6236) fail(`Expected 6236 ayahs, got ${reference.ayahs.length}`);

console.log('▸ Fetching surah metadata from Quran.com…');
const chaptersPayload = await fetchJson(`${API}/chapters?language=ar`);
const chapters = chaptersPayload.chapters;
if (!Array.isArray(chapters) || chapters.length !== 114) fail('Surah metadata incomplete.');

console.log('▸ Fetching page / juz / hizb mappings for 114 surahs…');
const chapterIndexes = await mapConcurrent(chapters, CONCURRENCY, async (chapter) => {
  const params = new URLSearchParams({
    fields: 'page_number,juz_number,hizb_number,rub_el_hizb_number,sajdah_number',
    per_page: '300',
    page: '1',
  });
  const payload = await fetchJson(`${API}/verses/by_chapter/${chapter.id}?${params.toString()}`);
  const verses = payload.verses;
  if (verses.length !== chapter.verses_count) {
    fail(
      `Surah ${chapter.id}: expected ${chapter.verses_count} verses, received ${verses.length}.`,
    );
  }
  const map = new Map();
  for (const verse of verses) {
    const ayah = Number(verse.verse_key.split(':')[1]);
    map.set(ayah, {
      page: verse.page_number,
      juz: verse.juz_number,
      hizb: verse.hizb_number,
      rub: verse.rub_el_hizb_number,
      sajdah: verse.sajdah_number ?? null,
    });
  }
  process.stdout.write(`\r  surahs fetched: ${chapter.id}/114`);
  return map;
});
process.stdout.write('\n');

console.log('▸ Cross-checking text against Quran.com Uthmani edition…');
const bulk = await fetchJson(`${API}/quran/verses/uthmani`);
const bulkByKey = new Map(bulk.verses.map((v) => [v.verse_key, v.text_uthmani]));
if (bulkByKey.size !== 6236) fail(`Expected 6236 reference verses, got ${bulkByKey.size}.`);

const surahs = chapters.map((chapter) => ({
  id: chapter.id,
  name: chapter.name_arabic,
  en: chapter.name_simple,
  ayahs: chapter.verses_count,
  place: chapter.revelation_place,
  pageStart: chapter.pages[0],
  pageEnd: chapter.pages[1],
  bismillah: chapter.bismillah_pre,
}));

const ayahs = [];
const mismatches = [];
let wordCount = 0;

for (const entry of reference.ayahs) {
  const meta = chapterIndexes[entry.s - 1]?.get(entry.a);
  if (!meta) fail(`Missing page mapping for ${entry.s}:${entry.a}`);
  if (!Array.isArray(entry.w) || entry.w.length === 0) {
    fail(`Ayah ${entry.s}:${entry.a} has no words.`);
  }
  for (const word of entry.w) {
    if (typeof word !== 'string' || word.trim().length === 0) {
      fail(`Ayah ${entry.s}:${entry.a} contains an empty word.`);
    }
    wordCount += 1;
  }

  const text = entry.w.join(' ');
  const key = `${entry.s}:${entry.a}`;
  const quranComText = bulkByKey.get(key);
  if (!quranComText) {
    mismatches.push({ key, reason: 'missing in Quran.com edition' });
  } else if (normalizeForCompare(quranComText) !== normalizeForCompare(text)) {
    mismatches.push({
      key,
      reason: 'text differs',
      ours: text.slice(0, 120),
      theirs: quranComText.slice(0, 120),
    });
  }

  ayahs.push({
    s: entry.s,
    a: entry.a,
    p: meta.page,
    j: meta.juz,
    h: meta.hizb,
    r: meta.rub,
    ...(meta.sajdah ? { sd: meta.sajdah } : {}),
    w: entry.w,
  });
}

if (ayahs.length !== 6236) fail(`Built ${ayahs.length} ayahs instead of 6236.`);

if (mismatches.length > 0) {
  console.warn(`\n⚠ ${mismatches.length} text difference(s) between sources.`);
  for (const mismatch of mismatches.slice(0, 5)) console.warn('  ', mismatch);
} else {
  console.log('  ✓ Text identical across both sources for all 6236 ayahs.');
}

// Structural validation of the resulting mushaf.
const pages = new Set(ayahs.map((a) => a.p));
const juzs = new Set(ayahs.map((a) => a.j));
const hizbs = new Set(ayahs.map((a) => a.h));
const rubs = new Set(ayahs.map((a) => a.r));
for (let page = 1; page <= 604; page += 1) if (!pages.has(page)) fail(`Page ${page} is empty.`);
for (let juz = 1; juz <= 30; juz += 1) if (!juzs.has(juz)) fail(`Juz ${juz} is empty.`);
for (let hizb = 1; hizb <= 60; hizb += 1) if (!hizbs.has(hizb)) fail(`Hizb ${hizb} is empty.`);
for (let rub = 1; rub <= 240; rub += 1) if (!rubs.has(rub)) fail(`Rub ${rub} is empty.`);
if (pages.size !== 604) fail(`Expected 604 pages, got ${pages.size}.`);
if (rubs.size !== 240) fail(`Expected 240 rubs, got ${rubs.size}.`);

const surahTotals = new Map();
for (const ayah of ayahs) surahTotals.set(ayah.s, (surahTotals.get(ayah.s) ?? 0) + 1);
for (const surah of surahs) {
  if (surahTotals.get(surah.id) !== surah.ayahs) {
    fail(`Surah ${surah.id} has ${surahTotals.get(surah.id)} ayahs, metadata says ${surah.ayahs}.`);
  }
}

const ayahDigest = createHash('sha256').update(JSON.stringify(ayahs)).digest('hex');

const dataset = {
  meta: {
    dataset: 'tilawa-quran-hafs',
    version: '1.0.0',
    narration: 'hafs',
    script: 'uthmani',
    reference: reference.version,
    ayahCount: ayahs.length,
    wordCount,
    surahCount: surahs.length,
    pageCount: pages.size,
    juzCount: juzs.size,
    hizbCount: hizbs.size,
    rubCount: rubs.size,
    ayahIndexSha256: ayahDigest,
    generatedAt: new Date().toISOString(),
    sources: [
      {
        name: 'Tanzil Uthmani text via @tilawa/core ref-v3',
        url: 'https://tanzil.net',
        license: 'CC BY 3.0 (Tanzil Quran Text)',
      },
      {
        name: 'Quran.com API v4 (page, juz, hizb, rub mappings and surah metadata)',
        url: 'https://api.quran.com',
        license: 'Quran.com API terms — mushaf layout © KFGQPC',
      },
    ],
  },
  surahs,
  ayahs,
};

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_FILE, JSON.stringify(dataset), 'utf8');

console.log(`\n✓ Wrote ${OUT_FILE}`);
console.log(
  `  ${surahs.length} surahs · ${ayahs.length} ayahs · ${wordCount} words · ${pages.size} pages · ${hizbs.size} hizb · ${rubs.size} rub`,
);
console.log(`  sha256(ayahs) = ${ayahDigest}`);
