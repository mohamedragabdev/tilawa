import { newId } from '@/lib/id';
import { todayKey } from '@/lib/date';
import { db } from '../db';
import type { ReadingHistoryRecord, ReadingProgressRecord } from '../records';
import { bumpActivity } from './activity-repository';

export type ReadingSource = ReadingHistoryRecord['source'];

export async function getReadingProgress(): Promise<ReadingProgressRecord[]> {
  const records = await db.readingProgress.toArray();
  return records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getLastReading(): Promise<ReadingProgressRecord | null> {
  const records = await getReadingProgress();
  return records[0] ?? null;
}

export async function getSurahProgress(surah: number): Promise<ReadingProgressRecord | undefined> {
  return db.readingProgress.get(surah);
}

/**
 * Records an explicit reading position. Called when the reader opens a surah or
 * when the user sets the "continue from here" marker — never on passive scroll.
 */
export async function recordReadingPosition(input: {
  surah: number;
  ayah: number;
  page: number;
  source: ReadingSource;
}): Promise<void> {
  const at = new Date().toISOString();
  const progress: ReadingProgressRecord = {
    surah: input.surah,
    ayah: input.ayah,
    page: input.page,
    updatedAt: at,
  };
  await db.readingProgress.put(progress);
  const history: ReadingHistoryRecord = {
    id: newId(),
    surah: input.surah,
    ayah: input.ayah,
    page: input.page,
    source: input.source,
    at,
  };
  await db.readingHistory.put(history);
  await bumpActivity(todayKey(), { readingPositions: 1 });
}

export async function listReadingHistory(limit = 60): Promise<ReadingHistoryRecord[]> {
  return db.readingHistory.orderBy('at').reverse().limit(limit).toArray();
}

export async function clearReadingHistory(): Promise<void> {
  await db.readingHistory.clear();
}
