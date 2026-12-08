import { createQuranIndex, type QuranDataset, type QuranIndex } from '@/domain/quran';

export const QURAN_DATA_URL = `${import.meta.env.BASE_URL}data/quran.json`;

let cached: Promise<QuranIndex> | null = null;

function validate(dataset: QuranDataset): void {
  if (!dataset?.meta) throw new Error('ملف بيانات المصحف غير صالح.');
  if (dataset.meta.narration !== 'hafs') throw new Error('الرواية المدعومة هي حفص عن عاصم.');
  if (dataset.surahs.length !== 114) throw new Error('عدد السور في البيانات غير صحيح.');
  if (dataset.ayahs.length !== 6236) throw new Error('عدد آيات البيانات غير صحيح.');
  if (dataset.meta.wordCount !== 77433) throw new Error('عدد كلمات البيانات غير صحيح.');
}

export function createQuranIndexFromDataset(dataset: QuranDataset): QuranIndex {
  validate(dataset);
  return createQuranIndex(dataset);
}

/** Loads and indexes the verified dataset once per page load. */
export function loadQuran(): Promise<QuranIndex> {
  cached ??= fetch(QURAN_DATA_URL, { cache: 'force-cache' })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`تعذّر تحميل بيانات المصحف (HTTP ${response.status}).`);
      }
      const dataset = (await response.json()) as QuranDataset;
      return createQuranIndexFromDataset(dataset);
    })
    .catch((error: unknown) => {
      cached = null;
      throw error;
    });
  return cached;
}

/** Test helper / recovery path. */
export function resetQuranCache(): void {
  cached = null;
}
