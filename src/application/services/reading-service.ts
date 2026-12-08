import type { AyahRef } from '@/domain/types';
import type { QuranIndex } from '@/domain/quran';
import {
  recordReadingPosition,
  type ReadingSource,
} from '@/infrastructure/db/repositories/reading-repository';

/**
 * Records an explicit reading position and resolves its mushaf page from the
 * verified dataset (never from the URL).
 */
export async function markReadingPosition(
  qi: QuranIndex,
  ref: AyahRef,
  source: ReadingSource,
): Promise<{ page: number }> {
  const ayah = qi.requireAyah(ref.surah, ref.ayah);
  await recordReadingPosition({
    surah: ref.surah,
    ayah: ref.ayah,
    page: ayah.p,
    source,
  });
  return { page: ayah.p };
}
