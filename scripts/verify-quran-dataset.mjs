/**
 * Verifies the committed Quran dataset against the engine reference.
 * Run: npm run data:verify
 *
 * Fails the build if counts, ranges, known anchor verses or word segmentation drift.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataset = JSON.parse(readFileSync(join(root, 'public/data/quran.json'), 'utf8'));
const reference = JSON.parse(
  readFileSync(join(root, 'node_modules/@tilawa/core/assets/ref-v3.json'), 'utf8'),
);

const errors = [];
const check = (condition, message) => {
  if (!condition) errors.push(message);
};

check(dataset.meta?.narration === 'hafs', 'Narration must be Hafs.');
check(dataset.surahs?.length === 114, `Expected 114 surahs, got ${dataset.surahs?.length}`);
check(dataset.ayahs?.length === 6236, `Expected 6236 ayahs, got ${dataset.ayahs?.length}`);
check(dataset.meta?.wordCount === 77433, `Expected 77433 words, got ${dataset.meta?.wordCount}`);
check(dataset.meta?.pageCount === 604, 'Expected 604 pages.');
check(dataset.meta?.juzCount === 30, 'Expected 30 juz.');
check(dataset.meta?.hizbCount === 60, 'Expected 60 hizb.');

const referenceByKey = new Map(reference.ayahs.map((a) => [`${a.s}:${a.a}`, a]));
const byKey = new Map(dataset.ayahs.map((a) => [`${a.s}:${a.a}`, a]));

check(byKey.size === 6236, 'Duplicate verse keys in dataset.');
for (const [key, ref] of referenceByKey) {
  const ayah = byKey.get(key);
  if (!ayah) {
    errors.push(`Missing ayah ${key}`);
    continue;
  }
  if (ayah.w.length !== ref.w.length) {
    errors.push(`Word count mismatch at ${key}: ${ayah.w.length} vs ${ref.w.length}`);
  }
  if (ayah.w.join(' ') !== ref.w.join(' ')) {
    errors.push(`Word text mismatch at ${key}`);
  }
  if (!Number.isInteger(ayah.p) || ayah.p < 1 || ayah.p > 604) {
    errors.push(`Invalid page at ${key}: ${ayah.p}`);
  }
  if (!Number.isInteger(ayah.j) || ayah.j < 1 || ayah.j > 30) {
    errors.push(`Invalid juz at ${key}: ${ayah.j}`);
  }
  if (!Number.isInteger(ayah.h) || ayah.h < 1 || ayah.h > 60) {
    errors.push(`Invalid hizb at ${key}: ${ayah.h}`);
  }
  if (!Number.isInteger(ayah.r) || ayah.r < 1 || ayah.r > 240) {
    errors.push(`Invalid rub at ${key}: ${ayah.r}`);
  }
  if (errors.length > 20) break;
}

// Anchor checks compare base letters, not encoding of vowel/waqf marks.
const normalize = (text) =>
  text
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[ٱأإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();

const anchors = [
  ['1:1', 'بسم الله الرحمن الرحيم'],
  ['2:255', 'الله لا اله الا هو الحي القيوم'],
  ['112:1', 'قل هو الله احد'],
  ['114:6', 'من الجنه والناس'],
];
for (const [key, expected] of anchors) {
  const ayah = byKey.get(key);
  if (!ayah) {
    errors.push(`Missing anchor ${key}`);
    continue;
  }
  if (!normalize(ayah.w.join(' ')).startsWith(expected)) {
    errors.push(`Anchor text drifted at ${key}: ${normalize(ayah.w.join(' ')).slice(0, 80)}`);
  }
}

const surahCounts = new Map();
for (const ayah of dataset.ayahs) surahCounts.set(ayah.s, (surahCounts.get(ayah.s) ?? 0) + 1);
for (const surah of dataset.surahs) {
  const count = surahCounts.get(surah.id);
  if (count !== surah.ayahs) errors.push(`Surah ${surah.id}: ${count} != ${surah.ayahs}`);
  if (!surah.name || !surah.en) errors.push(`Surah ${surah.id} is missing a name.`);
}

const unique = (values) => new Set(values).size;
if (unique(dataset.ayahs.map((a) => a.p)) !== 604) errors.push('Page coverage is incomplete.');
if (unique(dataset.ayahs.map((a) => a.j)) !== 30) errors.push('Juz coverage is incomplete.');
if (unique(dataset.ayahs.map((a) => a.h)) !== 60) errors.push('Hizb coverage is incomplete.');

if (errors.length > 0) {
  console.error(`✖ Quran dataset verification failed (${errors.length} issues):`);
  for (const error of errors.slice(0, 30)) console.error('  -', error);
  process.exit(1);
}

console.log(
  `✓ Quran dataset verified: ${dataset.meta.surahCount} surahs, ${dataset.meta.ayahCount} ayahs, ${dataset.meta.wordCount} words, ${dataset.meta.pageCount} pages.`,
);
console.log(
  `  reference ${dataset.meta.reference} · sha256 ${dataset.meta.ayahIndexSha256.slice(0, 16)}…`,
);
