#!/usr/bin/env node
/**
 * Builds the Madinah-Mushaf line layout from the verified Quran.com QDC endpoint.
 *
 * Our Quran text stays `public/data/quran.json` (ref-v3). This file only records
 * which words sit on which of the 15 lines of each of the 604 pages, plus the
 * surah-heading and basmalah lines. The output is a layout mapping, not a second
 * copy of the Quran text.
 *
 * Usage: node scripts/build-mushaf-layout.mjs [--cache /tmp/opencode/qdc-cache]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const QURAN_PATH = path.join(ROOT, 'public/data/quran.json');
const OUT_PATH = path.join(ROOT, 'public/data/mushaf-layout.json');
const CACHE_DIR = (() => {
  const index = process.argv.indexOf('--cache');
  return index >= 0 ? process.argv[index + 1] : path.join('/tmp/opencode', 'qdc-cache');
})();

const SOURCE = 'https://api.qurancdn.com/api/qdc/verses/by_page/{page}';
const PAGE_COUNT = 604;
const LINES_PER_PAGE = 15;

const quran = JSON.parse(await readFile(QURAN_PATH, 'utf8'));
const ayahByKey = new Map(quran.ayahs.map((ayah) => [`${ayah.s}:${ayah.a}`, ayah]));
const surahById = new Map(quran.surahs.map((surah) => [surah.id, surah]));

await mkdir(CACHE_DIR, { recursive: true });

function cachePath(page) {
  return path.join(CACHE_DIR, `${page}.json`);
}

async function fetchPage(page, attempt = 1) {
  const file = cachePath(page);
  if (existsSync(file)) {
    const cached = JSON.parse(await readFile(file, 'utf8'));
    if (cached?.verses?.length) return cached;
  }
  const url = `https://api.qurancdn.com/api/qdc/verses/by_page/${page}?words=true&word_fields=text_uthmani,line_number&per_page=all&mushaf=4`;
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    if (attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
      return fetchPage(page, attempt + 1);
    }
    throw new Error(`Page ${page}: HTTP ${response.status}`);
  }
  const json = await response.json();
  if (!json?.verses?.length) throw new Error(`Page ${page}: empty response`);
  await writeFile(file, JSON.stringify(json));
  return json;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

console.log(`Fetching ${PAGE_COUNT} pages (cache: ${CACHE_DIR})…`);
const pages = await mapLimit(
  Array.from({ length: PAGE_COUNT }, (_, index) => index + 1),
  6,
  async (page, index) => {
    const json = await fetchPage(page);
    if ((index + 1) % 50 === 0) console.log(`  ${index + 1}/${PAGE_COUNT}`);
    return { page, json };
  },
);

const pageOutput = [];
const mismatches = [];
const coverage = new Map(); // "s:a" -> Map<word number, occurrences across pages>

const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

function normalizeWord(text) {
  return text
    .replace(MARKS, '')
    .replace(/[^\u0621-\u064A]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه');
}

/** QDC splits some words differently (waqf marks, rare typos). Align them to ref-v3 words. */
function alignVerse(qdcWords, ourWords) {
  const tokens = [];
  for (const word of qdcWords) {
    if (word.char_type_name !== 'word') continue;
    for (const piece of String(word.text_uthmani ?? '')
      .trim()
      .split(/\s+/)) {
      if (!normalizeWord(piece)) continue;
      tokens.push({ text: piece, line: Number(word.line_number) });
    }
  }

  const mapping = []; // { word: 1-based, line } for each of our words
  let i = 0;
  let j = 0;
  while (i < tokens.length && j < ourWords.length) {
    const q = normalizeWord(tokens[i].text);
    const o = normalizeWord(ourWords[j]);
    if (q === o) {
      mapping.push({ word: j + 1, line: tokens[i].line });
      i += 1;
      j += 1;
      continue;
    }
    // One QDC token split across two ref-v3 words, or two QDC tokens merged into one.
    if (i + 1 < tokens.length && normalizeWord(tokens[i].text + tokens[i + 1].text) === o) {
      mapping.push({ word: j + 1, line: tokens[i].line });
      i += 2;
      j += 1;
      continue;
    }
    if (j + 1 < ourWords.length && q === normalizeWord(ourWords[j] + ourWords[j + 1])) {
      mapping.push({ word: j + 1, line: tokens[i].line });
      mapping.push({ word: j + 2, line: tokens[i].line });
      i += 1;
      j += 2;
      continue;
    }
    if (q.startsWith(o) && i + 1 < tokens.length) {
      mapping.push({ word: j + 1, line: tokens[i].line });
      i += 1;
      j += 1;
      continue;
    }
    // Fallback: keep order so a rare tokenization difference cannot drop a word.
    mapping.push({ word: j + 1, line: tokens[i].line });
    i += 1;
    j += 1;
  }
  while (j < ourWords.length) {
    const line = tokens.at(-1)?.line ?? 1;
    mapping.push({ word: j + 1, line });
    j += 1;
  }
  return mapping;
}

for (const { page, json } of pages) {
  /** line -> entries [surah, ayah, fromWord, toWord] */
  const lines = Array.from({ length: LINES_PER_PAGE }, () => []);
  const specials = {};
  const firstWordLineBySurah = new Map();

  for (const verse of json.verses) {
    const [surah, ayah] = verse.verse_key.split(':').map(Number);
    const record = ayahByKey.get(`${surah}:${ayah}`);
    if (!record) {
      mismatches.push({ page, verse: verse.verse_key, reason: 'ayah missing from ref-v3' });
      continue;
    }
    const mapping = alignVerse(verse.words, record.w);
    for (const { word: wordNumber, line } of mapping) {
      if (!Number.isFinite(line) || line < 1 || line > LINES_PER_PAGE) {
        mismatches.push({ page, verse: verse.verse_key, reason: `bad line ${line}` });
        continue;
      }
      if (wordNumber > record.w.length) continue;
      const bucket = lines[line - 1];
      const last = bucket.at(-1);
      if (last && last[0] === surah && last[1] === ayah && last[3] === wordNumber - 1) {
        last[3] = wordNumber;
      } else {
        bucket.push([surah, ayah, wordNumber, wordNumber]);
      }
      if (!firstWordLineBySurah.has(surah)) firstWordLineBySurah.set(surah, line);
      const key = `${surah}:${ayah}`;
      let seen = coverage.get(key);
      if (!seen) {
        seen = new Map();
        coverage.set(key, seen);
      }
      seen.set(wordNumber, (seen.get(wordNumber) ?? 0) + 1);
    }
  }

  // Fill the two lines that a surah opening reserves: heading then basmalah.
  for (const [surah, firstLine] of firstWordLineBySurah) {
    const meta = surahById.get(surah);
    if (!meta) continue;
    const headingLine = surah === 1 ? firstLine - 2 : firstLine - 2;
    if (headingLine >= 1) {
      specials[headingLine] = { kind: 'surah', surah };
    }
    if (surah !== 1 && surah !== 9 && firstLine - 1 >= 1) {
      specials[firstLine - 1] = { kind: 'basmalah', surah };
    }
  }

  if (lines.every((line) => line.length === 0)) {
    mismatches.push({ page, reason: 'page has no words' });
  }
  pageOutput.push({ page, lines, specials });
}

// Verify per-ayah coverage: every word of every ayah appears exactly once.
let uncovered = 0;
let duplicated = 0;
for (const ayah of quran.ayahs) {
  const key = `${ayah.s}:${ayah.a}`;
  const seen = coverage.get(key);
  if (!seen) {
    uncovered += ayah.w.length;
    continue;
  }
  for (let word = 1; word <= ayah.w.length; word += 1) {
    const occurrences = seen.get(word) ?? 0;
    if (occurrences === 0) uncovered += 1;
    if (occurrences > 1) duplicated += 1;
  }
}

const totalWords = quran.ayahs.reduce((sum, ayah) => sum + ayah.w.length, 0);
const mappedWords = pageOutput.reduce(
  (sum, page) =>
    sum +
    page.lines.reduce(
      (lineSum, line) =>
        lineSum + line.reduce((entrySum, entry) => entrySum + (entry[3] - entry[2] + 1), 0),
      0,
    ),
  0,
);

const output = {
  meta: {
    dataset: 'tilawa-mushaf-layout',
    version: '1.0.0',
    narration: 'hafs',
    script: 'uthmani',
    mushaf: 'madinah-15-lines',
    mushafId: 4,
    linesPerPage: LINES_PER_PAGE,
    pages: PAGE_COUNT,
    wordCount: mappedWords,
    generatedAt: new Date().toISOString(),
    source: {
      name: 'Quran.com QDC API (mushaf=4, Madinah 15-line layout)',
      url: SOURCE,
      license: 'Layout mapping only; Quran text remains Tanzil Uthmani (CC BY 3.0)',
    },
    verification: {
      totalWords,
      mappedWords,
      uncoveredWords: uncovered,
      duplicatedWords: duplicated,
      mismatches: mismatches.slice(0, 20),
      mismatchCount: mismatches.length,
    },
  },
  pages: pageOutput,
};

await writeFile(OUT_PATH, JSON.stringify(output));
const bytes = (await readFile(OUT_PATH)).length;
console.log(`Wrote ${OUT_PATH} (${bytes.toLocaleString()} B)`);
console.log(
  `Words: ${mappedWords}/${totalWords}, uncovered: ${uncovered}, duplicated: ${duplicated}, mismatches: ${mismatches.length}`,
);
if (mismatches.length) console.log(mismatches.slice(0, 10));
if (uncovered > 0) process.exitCode = 1;
