import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createQuranIndex,
  keyOf,
  passageFromAyahRange,
  wordAt,
  type QuranDataset,
  type QuranIndex,
} from './index';

let qi: QuranIndex;

beforeAll(() => {
  const raw = readFileSync(resolve(process.cwd(), 'public/data/quran.json'), 'utf8');
  qi = createQuranIndex(JSON.parse(raw) as QuranDataset);
});

describe('dataset shape', () => {
  it('contains the full Hafs mushaf', () => {
    expect(qi.surahs).toHaveLength(114);
    expect(qi.totalAyahs).toBe(6236);
    expect(qi.totalWords).toBe(qi.meta.wordCount);
    expect(qi.meta.pageCount).toBe(604);
    expect(qi.meta.juzCount).toBe(30);
    expect(qi.meta.hizbCount).toBe(60);
  });

  it('rejects datasets with the wrong number of surahs or ayahs', () => {
    expect(() => createQuranIndex({ meta: {} } as unknown as QuranDataset)).toThrow();
    expect(() =>
      createQuranIndex({
        meta: qi.meta,
        surahs: [...qi.surahs.slice(0, 113)],
        ayahs: [],
      }),
    ).toThrow(/114/);
  });

  it('exposes surah metadata with real ayah counts', () => {
    expect(qi.requireSurah(1)).toMatchObject({ name: 'الفاتحة', ayahs: 7 });
    expect(qi.requireSurah(2).ayahs).toBe(286);
    expect(qi.requireSurah(112)).toMatchObject({ ayahs: 4 });
    expect(qi.requireSurah(114).ayahs).toBe(6);
    expect(qi.getSurahName(18)).toBe('الكهف');
    expect(qi.getSurah(115)).toBeUndefined();
    expect(() => qi.requireSurah(0)).toThrow();
  });
});

describe('ayah access', () => {
  it('returns real text for known ayahs', () => {
    const fatiha = qi.requireAyah(1, 1);
    expect(fatiha.w.length).toBeGreaterThan(0);
    expect(qi.getText(fatiha)).toBe(fatiha.w.join(' '));
    expect(qi.getAyah(2, 255)?.w.join(' ')).toMatch(/ٱلل/);
    expect(qi.getAyah(1, 8)).toBeUndefined();
  });

  it('round-trips the global ayah index', () => {
    expect(qi.getGlobalIndex(1, 1)).toBe(0);
    expect(qi.getGlobalIndex(114, 6)).toBe(6235);
    for (const [surah, ayah] of [
      [1, 1],
      [2, 255],
      [18, 10],
      [114, 6],
    ] as const) {
      const index = qi.getGlobalIndex(surah, ayah);
      expect(qi.getAyahAtGlobal(index)).toMatchObject({ s: surah, a: ayah });
    }
    expect(qi.getAyahAtGlobal(-1)).toBeUndefined();
    expect(qi.getAyahAtGlobal(7000)).toBeUndefined();
  });

  it('walks across surah boundaries', () => {
    expect(keyOf(qi.getNext({ surah: 1, ayah: 7 })!)).toBe('2:1');
    expect(keyOf(qi.getPrevious({ surah: 2, ayah: 1 })!)).toBe('1:7');
    expect(qi.getNext({ surah: 114, ayah: 6 })).toBeNull();
    expect(qi.getPrevious({ surah: 1, ayah: 1 })).toBeNull();
  });

  it('returns passages and ranges inclusively', () => {
    expect(qi.getPassage({ surah: 2, fromAyah: 255, toAyah: 257 })).toHaveLength(3);
    expect(qi.getRange({ surah: 1, ayah: 6 }, { surah: 2, ayah: 2 })).toHaveLength(4);
    expect(qi.getRange({ surah: 2, ayah: 2 }, { surah: 1, ayah: 6 })).toHaveLength(0);
    expect(passageFromAyahRange({ surah: 1, ayah: 1 }, { surah: 1, ayah: 7 })).toEqual({
      surah: 1,
      fromAyah: 1,
      toAyah: 7,
    });
    expect(passageFromAyahRange({ surah: 2, ayah: 1 }, { surah: 1, ayah: 1 })).toBeNull();
  });

  it('exposes words for highlighting', () => {
    const ayah = qi.requireAyah(1, 1);
    expect(wordAt(ayah, 1)).toBe(ayah.w[0]);
    expect(wordAt(ayah, 0)).toBeUndefined();
    expect(wordAt(ayah, ayah.w.length + 1)).toBeUndefined();
    expect(qi.countWords([ayah, qi.requireAyah(1, 2)])).toBe(
      ayah.w.length + qi.requireAyah(1, 2).w.length,
    );
  });
});

describe('mushaf navigation', () => {
  it('maps pages, juz, hizb, and rubs to ayahs', () => {
    const page1 = qi.getPageAyahs(1);
    expect(page1[0]).toMatchObject({ s: 1, a: 1 });
    const page604 = qi.getPageAyahs(604);
    expect(page604.at(-1)).toMatchObject({ s: 114, a: 6 });
    expect(qi.getPageAyahs(605)).toEqual([]);

    const juz30 = qi.getJuzAyahs(30);
    expect(juz30[0]).toMatchObject({ s: 78, a: 1 });
    expect(juz30.at(-1)).toMatchObject({ s: 114, a: 6 });

    expect(qi.getHizbAyahs(1)[0]).toMatchObject({ s: 1, a: 1 });
    expect(qi.getRubAyahs(240).at(-1)).toMatchObject({ s: 114, a: 6 });
  });

  it('keeps every ayah on exactly one page', () => {
    const seen = new Set<string>();
    for (let page = 1; page <= 604; page += 1) {
      for (const ayah of qi.getPageAyahs(page)) {
        const key = keyOf(ayah);
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }
    expect(seen.size).toBe(6236);
  });
});

describe('search', () => {
  it('finds normalized Arabic text and returns an excerpt', () => {
    const hits = qi.search('الرحمن', 5);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.excerpt.length).toBeGreaterThan(0);
    expect(hits[0]?.text).toBe(hits[0]?.ayah.w.join(' '));
  });

  it('returns nothing for empty or unmatched queries', () => {
    expect(qi.search('')).toEqual([]);
    expect(qi.search('   ')).toEqual([]);
    expect(qi.search('زززززززز')).toEqual([]);
  });
});
