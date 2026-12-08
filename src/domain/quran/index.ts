import type { AyahRef, Passage } from '@/domain/types';
import { ayahKey } from '@/domain/types';
import { normalizeArabic, excerptAround } from './arabic';

export interface SurahMeta {
  id: number;
  name: string;
  en: string;
  ayahs: number;
  place: string;
  pageStart: number;
  pageEnd: number;
  bismillah: boolean;
}

export interface AyahRecord {
  s: number;
  a: number;
  p: number;
  j: number;
  h: number;
  r: number;
  sd?: number;
  w: string[];
}

export interface QuranDatasetMeta {
  dataset: string;
  version: string;
  narration: string;
  script: string;
  reference: string;
  ayahCount: number;
  wordCount: number;
  surahCount: number;
  pageCount: number;
  juzCount: number;
  hizbCount: number;
  rubCount: number;
  ayahIndexSha256: string;
  generatedAt: string;
  sources: Array<{ name: string; url: string; license: string }>;
}

export interface QuranDataset {
  meta: QuranDatasetMeta;
  surahs: SurahMeta[];
  ayahs: AyahRecord[];
}

export interface SearchHit {
  ayah: AyahRecord;
  text: string;
  excerpt: string;
}

export interface QuranIndex {
  readonly meta: QuranDatasetMeta;
  readonly surahs: readonly SurahMeta[];
  readonly ayahs: readonly AyahRecord[];
  readonly totalAyahs: number;
  readonly totalWords: number;

  getSurah(surah: number): SurahMeta | undefined;
  requireSurah(surah: number): SurahMeta;
  getAyah(surah: number, ayah: number): AyahRecord | undefined;
  requireAyah(surah: number, ayah: number): AyahRecord;
  getSurahAyahs(surah: number): readonly AyahRecord[];
  getPageAyahs(page: number): readonly AyahRecord[];
  getJuzAyahs(juz: number): readonly AyahRecord[];
  getHizbAyahs(hizb: number): readonly AyahRecord[];
  getRubAyahs(rub: number): readonly AyahRecord[];
  getGlobalIndex(surah: number, ayah: number): number;
  getAyahAtGlobal(index: number): AyahRecord | undefined;
  getRange(from: AyahRef, to: AyahRef): readonly AyahRecord[];
  getPassage(passage: Passage): readonly AyahRecord[];
  getText(ayah: AyahRecord): string;
  getSurahName(surah: number): string;
  countWords(ayahs: readonly AyahRecord[]): number;
  search(query: string, limit?: number): SearchHit[];
  getNext(ref: AyahRef): AyahRecord | null;
  getPrevious(ref: AyahRef): AyahRecord | null;
  getPassageLabel(passage: Passage): string;
}

export function createQuranIndex(dataset: QuranDataset): QuranIndex {
  if (!dataset?.meta || !Array.isArray(dataset.surahs) || !Array.isArray(dataset.ayahs)) {
    throw new Error('Invalid Quran dataset shape.');
  }
  if (dataset.surahs.length !== 114) {
    throw new Error(`Expected 114 surahs, received ${dataset.surahs.length}.`);
  }
  if (dataset.ayahs.length !== 6236) {
    throw new Error(`Expected 6236 ayahs, received ${dataset.ayahs.length}.`);
  }

  const byKey = new Map<string, AyahRecord>();
  const bySurah = new Map<number, AyahRecord[]>();
  const byPage = new Map<number, AyahRecord[]>();
  const byJuz = new Map<number, AyahRecord[]>();
  const byHizb = new Map<number, AyahRecord[]>();
  const byRub = new Map<number, AyahRecord[]>();
  const globalIndex = new Map<string, number>();
  const surahById = new Map<number, SurahMeta>();
  const normalizedText = new Map<string, string>();

  dataset.surahs.forEach((surah) => surahById.set(surah.id, surah));

  const push = <K>(map: Map<K, AyahRecord[]>, key: K, ayah: AyahRecord) => {
    const bucket = map.get(key);
    if (bucket) bucket.push(ayah);
    else map.set(key, [ayah]);
  };

  const sortedAyahs = dataset.ayahs.slice().sort((a, b) => (a.s === b.s ? a.a - b.a : a.s - b.s));

  sortedAyahs.forEach((ayah, index) => {
    const key = `${ayah.s}:${ayah.a}`;
    const existing = byKey.get(key);
    if (existing) throw new Error(`Duplicate ayah in dataset: ${key}`);
    byKey.set(key, ayah);
    globalIndex.set(key, index);
    push(bySurah, ayah.s, ayah);
    push(byPage, ayah.p, ayah);
    push(byJuz, ayah.j, ayah);
    push(byHizb, ayah.h, ayah);
    push(byRub, ayah.r, ayah);
    normalizedText.set(key, normalizeArabic(ayah.w.join(' ')));
  });

  const totalWords = sortedAyahs.reduce((sum, ayah) => sum + ayah.w.length, 0);

  const requireAyah = (surah: number, ayah: number): AyahRecord => {
    const record = byKey.get(`${surah}:${ayah}`);
    if (!record) throw new Error(`Ayah ${surah}:${ayah} is outside the verified dataset.`);
    return record;
  };

  const requireSurah = (surah: number): SurahMeta => {
    const record = surahById.get(surah);
    if (!record) throw new Error(`Surah ${surah} is outside the verified dataset.`);
    return record;
  };

  const getGlobalIndex = (surah: number, ayah: number): number => {
    const index = globalIndex.get(`${surah}:${ayah}`);
    if (index === undefined) throw new Error(`Ayah ${surah}:${ayah} is outside the dataset.`);
    return index;
  };

  const getAyahAtGlobal = (index: number): AyahRecord | undefined => sortedAyahs[index];

  const getRange = (from: AyahRef, to: AyahRef): readonly AyahRecord[] => {
    const start = getGlobalIndex(from.surah, from.ayah);
    const end = getGlobalIndex(to.surah, to.ayah);
    if (start > end) return [];
    return sortedAyahs.slice(start, end + 1);
  };

  const getPassage = (passage: Passage): readonly AyahRecord[] => {
    requireSurah(passage.surah);
    requireAyah(passage.surah, passage.fromAyah);
    requireAyah(passage.surah, passage.toAyah);
    if (passage.fromAyah > passage.toAyah) return [];
    return (bySurah.get(passage.surah) ?? []).filter(
      (ayah) => ayah.a >= passage.fromAyah && ayah.a <= passage.toAyah,
    );
  };

  const search = (query: string, limit = 40): SearchHit[] => {
    const normalized = normalizeArabic(query);
    if (normalized.length < 2) return [];
    const hits: SearchHit[] = [];
    for (const ayah of sortedAyahs) {
      const key = `${ayah.s}:${ayah.a}`;
      const haystack = normalizedText.get(key) ?? '';
      if (!haystack.includes(normalized)) continue;
      const text = ayah.w.join(' ');
      hits.push({ ayah, text, excerpt: excerptAround(text, query) });
      if (hits.length >= limit) break;
    }
    return hits;
  };

  const getPassageLabel = (passage: Passage): string => {
    const surah = requireSurah(passage.surah);
    if (passage.fromAyah === passage.toAyah) {
      return `${surah.name} · الآية ${passage.fromAyah}`;
    }
    return `${surah.name} · ${passage.fromAyah}–${passage.toAyah}`;
  };

  return {
    meta: dataset.meta,
    surahs: dataset.surahs,
    ayahs: sortedAyahs,
    totalAyahs: sortedAyahs.length,
    totalWords,

    getSurah: (surah) => surahById.get(surah),
    requireSurah,
    getAyah: (surah, ayah) => byKey.get(`${surah}:${ayah}`),
    requireAyah,
    getSurahAyahs: (surah) => bySurah.get(surah) ?? [],
    getPageAyahs: (page) => byPage.get(page) ?? [],
    getJuzAyahs: (juz) => byJuz.get(juz) ?? [],
    getHizbAyahs: (hizb) => byHizb.get(hizb) ?? [],
    getRubAyahs: (rub) => byRub.get(rub) ?? [],
    getGlobalIndex,
    getAyahAtGlobal,
    getRange,
    getPassage,
    getText: (ayah) => ayah.w.join(' '),
    getSurahName: (surah) => surahById.get(surah)?.name ?? '',
    countWords: (ayahs) => ayahs.reduce((sum, ayah) => sum + ayah.w.length, 0),
    search,
    getNext: (ref) => {
      const index = getGlobalIndex(ref.surah, ref.ayah);
      return getAyahAtGlobal(index + 1) ?? null;
    },
    getPrevious: (ref) => {
      const index = getGlobalIndex(ref.surah, ref.ayah);
      return index > 0 ? (getAyahAtGlobal(index - 1) ?? null) : null;
    },
    getPassageLabel,
  };
}

export function passageFromAyahRange(from: AyahRef, to: AyahRef): Passage | null {
  if (from.surah !== to.surah) return null;
  const start = Math.min(from.ayah, to.ayah);
  const end = Math.max(from.ayah, to.ayah);
  return { surah: from.surah, fromAyah: start, toAyah: end };
}

/** Word index (1-based) → the exact display word, for engine alignment. */
export function wordAt(ayah: AyahRecord, wordIndex: number): string | undefined {
  return ayah.w[wordIndex - 1];
}

export function ayahRefOf(ayah: AyahRecord): AyahRef {
  return { surah: ayah.s, ayah: ayah.a };
}

export function keyOf(ayah: AyahRecord): string {
  return ayahKey(ayahRefOf(ayah));
}
