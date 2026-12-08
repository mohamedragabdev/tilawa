import { db } from '../db';
import type { DailyActivityRecord } from '../records';

export async function bumpActivity(
  date: string,
  patch: Partial<Omit<DailyActivityRecord, 'date' | 'updatedAt'>>,
): Promise<void> {
  await db.transaction('rw', db.dailyActivity, async () => {
    const current = await db.dailyActivity.get(date);
    const next: DailyActivityRecord = {
      date,
      readingPositions: (current?.readingPositions ?? 0) + (patch.readingPositions ?? 0),
      recitationSeconds: (current?.recitationSeconds ?? 0) + (patch.recitationSeconds ?? 0),
      reviewCount: (current?.reviewCount ?? 0) + (patch.reviewCount ?? 0),
      sessionCount: (current?.sessionCount ?? 0) + (patch.sessionCount ?? 0),
      testCount: (current?.testCount ?? 0) + (patch.testCount ?? 0),
      studyCount: (current?.studyCount ?? 0) + (patch.studyCount ?? 0),
      updatedAt: new Date().toISOString(),
    };
    await db.dailyActivity.put(next);
  });
}

export async function listActivity(limit = 400): Promise<DailyActivityRecord[]> {
  return db.dailyActivity.orderBy('date').reverse().limit(limit).toArray();
}

export async function getActivity(date: string): Promise<DailyActivityRecord | undefined> {
  return db.dailyActivity.get(date);
}
