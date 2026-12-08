import { addDaysToKey, todayKey } from '@/lib/date';
import type { MistakeCounter } from '@/domain/mistakes';
import { emptyMistakeCounts } from '@/domain/mistakes';

export interface SessionLike {
  startedAt: string;
  durationMs: number;
  ayahsRecited: ReadonlyArray<{ surah: number; ayah: number }>;
  mistakeCounts: MistakeCounter;
}

export interface TestLike {
  accuracy: number;
  createdAt: string;
}

export interface ActivityLike {
  date: string;
  readingPositions: number;
  recitationSeconds: number;
  reviewCount: number;
  sessionCount: number;
  testCount: number;
  studyCount: number;
}

export interface ReviewLike {
  reviewedAt: string;
}

export interface ActivityPoint {
  date: string;
  readingPositions: number;
  recitationSeconds: number;
  sessionCount: number;
  reviewCount: number;
  testCount: number;
  studyCount: number;
}

export interface AnalyticsSummary {
  activeDays: number;
  currentStreak: number;
  sessionCount: number;
  testCount: number;
  reviewCount: number;
  recitationSeconds: number;
  uniqueAyahsRecited: number;
  averageAccuracy: number | null;
  mistakes: MistakeCounter;
  series: ActivityPoint[];
}

export const STREAK_MINIMUM_ACTIVITY = 1;

function activityTotal(activity: ActivityLike): number {
  return (
    activity.readingPositions +
    activity.recitationSeconds +
    activity.reviewCount +
    activity.sessionCount +
    activity.testCount +
    activity.studyCount
  );
}

export function buildActivitySeries(
  activity: readonly ActivityLike[],
  days = 14,
  now = new Date(),
): ActivityPoint[] {
  const byDate = new Map(activity.map((item) => [item.date, item]));
  const today = todayKey(now);
  const points: ActivityPoint[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDaysToKey(today, -offset);
    const item = byDate.get(date);
    points.push({
      date,
      readingPositions: item?.readingPositions ?? 0,
      recitationSeconds: item?.recitationSeconds ?? 0,
      sessionCount: item?.sessionCount ?? 0,
      reviewCount: item?.reviewCount ?? 0,
      testCount: item?.testCount ?? 0,
      studyCount: item?.studyCount ?? 0,
    });
  }
  return points;
}

export function computeStreak(activity: readonly ActivityLike[], now = new Date()): number {
  const activeDates = new Set(
    activity
      .filter((item) => activityTotal(item) >= STREAK_MINIMUM_ACTIVITY)
      .map((item) => item.date),
  );
  if (activeDates.size === 0) return 0;

  const today = todayKey(now);
  let cursor = activeDates.has(today) ? today : addDaysToKey(today, -1);
  if (!activeDates.has(cursor)) return 0;

  let streak = 0;
  while (activeDates.has(cursor)) {
    streak += 1;
    cursor = addDaysToKey(cursor, -1);
  }
  return streak;
}

export function summarizeAnalytics(input: {
  sessions: readonly SessionLike[];
  tests: readonly TestLike[];
  reviews: readonly ReviewLike[];
  activity: readonly ActivityLike[];
  now?: Date;
  seriesDays?: number;
}): AnalyticsSummary {
  const now = input.now ?? new Date();
  const mistakes = emptyMistakeCounts();
  const uniqueAyahs = new Set<string>();
  let recitationSeconds = 0;

  for (const session of input.sessions) {
    recitationSeconds += Math.round(session.durationMs / 1000);
    for (const ayah of session.ayahsRecited) uniqueAyahs.add(`${ayah.surah}:${ayah.ayah}`);
    mistakes.wrong_word += session.mistakeCounts.wrong_word;
    mistakes.omitted_word += session.mistakeCounts.omitted_word;
    mistakes.added_word += session.mistakeCounts.added_word;
    mistakes.skipped_passage += session.mistakeCounts.skipped_passage;
  }

  const averageAccuracy =
    input.tests.length === 0
      ? null
      : Math.round(
          (input.tests.reduce((sum, test) => sum + test.accuracy, 0) / input.tests.length) * 10,
        ) / 10;

  return {
    activeDays: input.activity.filter((item) => activityTotal(item) > 0).length,
    currentStreak: computeStreak(input.activity, now),
    sessionCount: input.sessions.length,
    testCount: input.tests.length,
    reviewCount: input.reviews.length,
    recitationSeconds,
    uniqueAyahsRecited: uniqueAyahs.size,
    averageAccuracy,
    mistakes,
    series: buildActivitySeries(input.activity, input.seriesDays ?? 14, now),
  };
}

export function memorizedBySurah(
  memorized: readonly { surah: number; ayah: number }[],
  surahs: readonly { id: number; name: string; ayahs: number }[],
  limit = 8,
): Array<{ surah: number; name: string; memorized: number; total: number; percent: number }> {
  const counts = new Map<number, number>();
  for (const ayah of memorized) {
    counts.set(ayah.surah, (counts.get(ayah.surah) ?? 0) + 1);
  }
  return surahs
    .map((surah) => {
      const count = Math.min(counts.get(surah.id) ?? 0, surah.ayahs);
      return {
        surah: surah.id,
        name: surah.name,
        memorized: count,
        total: surah.ayahs,
        percent: surah.ayahs > 0 ? Math.round((count / surah.ayahs) * 100) : 0,
      };
    })
    .filter((entry) => entry.memorized > 0)
    .sort((a, b) => b.percent - a.percent || a.surah - b.surah)
    .slice(0, limit);
}
