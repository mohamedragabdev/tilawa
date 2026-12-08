import { describe, expect, it } from 'vitest';
import { addDaysToKey, todayKey } from '@/lib/date';
import {
  buildActivitySeries,
  computeStreak,
  memorizedBySurah,
  summarizeAnalytics,
} from './summary';
import type { ActivityLike } from './summary';
import { emptyMistakeCounts } from '@/domain/mistakes';

const NOW = new Date(2026, 4, 20, 12, 0, 0);
const TODAY = todayKey(NOW);

function activity(date: string, patch: Partial<ActivityLike> = {}): ActivityLike {
  return {
    date,
    readingPositions: 0,
    recitationSeconds: 0,
    reviewCount: 0,
    sessionCount: 0,
    testCount: 0,
    studyCount: 0,
    ...patch,
  };
}

describe('buildActivitySeries', () => {
  it('returns a dense window ending today, oldest first', () => {
    const series = buildActivitySeries(
      [
        activity(TODAY, { readingPositions: 3 }),
        activity(addDaysToKey(TODAY, -2), { testCount: 1 }),
      ],
      5,
      NOW,
    );
    expect(series).toHaveLength(5);
    expect(series.at(-1)?.date).toBe(TODAY);
    expect(series[0]?.date).toBe(addDaysToKey(TODAY, -4));
    expect(series.at(-1)?.readingPositions).toBe(3);
    expect(series[2]?.testCount).toBe(1);
    expect(series[1]?.testCount).toBe(0);
  });

  it('fills gaps with zeroes instead of dropping days', () => {
    const series = buildActivitySeries([], 14, NOW);
    expect(series).toHaveLength(14);
    expect(
      series.every(
        (point) =>
          point.readingPositions === 0 &&
          point.recitationSeconds === 0 &&
          point.reviewCount === 0 &&
          point.sessionCount === 0 &&
          point.testCount === 0,
      ),
    ).toBe(true);
  });
});

describe('computeStreak', () => {
  it('counts consecutive active days ending today', () => {
    const rows = [0, 1, 2, 3].map((offset) =>
      activity(addDaysToKey(TODAY, -offset), { readingPositions: 1 }),
    );
    expect(computeStreak(rows, NOW)).toBe(4);
  });

  it('allows the streak to end yesterday', () => {
    const rows = [1, 2, 3].map((offset) =>
      activity(addDaysToKey(TODAY, -offset), { reviewCount: 1 }),
    );
    expect(computeStreak(rows, NOW)).toBe(3);
  });

  it('breaks on a gap and ignores fully empty rows', () => {
    const rows = [
      activity(TODAY, { studyCount: 1 }),
      activity(addDaysToKey(TODAY, -1)),
      activity(addDaysToKey(TODAY, -2), { studyCount: 1 }),
    ];
    expect(computeStreak(rows, NOW)).toBe(1);
  });
});

describe('summarizeAnalytics', () => {
  it('aggregates sessions, unique ayahs, reviews, and average accuracy', () => {
    const summary = summarizeAnalytics({
      now: NOW,
      sessions: [
        {
          startedAt: '2026-05-19T10:00:00.000Z',
          durationMs: 120_000,
          ayahsRecited: [
            { surah: 1, ayah: 1 },
            { surah: 1, ayah: 2 },
          ],
          mistakeCounts: { ...emptyMistakeCounts(), wrong_word: 2 },
        },
        {
          startedAt: '2026-05-20T10:00:00.000Z',
          durationMs: 60_000,
          ayahsRecited: [{ surah: 1, ayah: 2 }],
          mistakeCounts: { ...emptyMistakeCounts(), omitted_word: 1 },
        },
      ],
      tests: [
        { accuracy: 90, createdAt: '2026-05-19T10:00:00.000Z' },
        { accuracy: 80, createdAt: '2026-05-20T10:00:00.000Z' },
      ],
      reviews: [{ reviewedAt: '2026-05-20T10:00:00.000Z' }],
      activity: [
        activity(TODAY, { readingPositions: 2, testCount: 1 }),
        activity(addDaysToKey(TODAY, -1), { reviewCount: 1 }),
      ],
    });

    expect(summary.sessionCount).toBe(2);
    expect(summary.recitationSeconds).toBe(180);
    expect(summary.uniqueAyahsRecited).toBe(2);
    expect(summary.averageAccuracy).toBe(85);
    expect(summary.reviewCount).toBe(1);
    expect(summary.mistakes.wrong_word).toBe(2);
    expect(summary.mistakes.omitted_word).toBe(1);
    expect(summary.activeDays).toBe(2);
    expect(summary.currentStreak).toBe(2);
    expect(summary.series).toHaveLength(14);
  });

  it('reports no accuracy when there are no tests', () => {
    const summary = summarizeAnalytics({
      now: NOW,
      sessions: [],
      tests: [],
      reviews: [],
      activity: [],
    });
    expect(summary.averageAccuracy).toBeNull();
    expect(summary.currentStreak).toBe(0);
  });
});

describe('memorizedBySurah', () => {
  const surahs = [
    { id: 1, name: 'الفاتحة', ayahs: 7 },
    { id: 2, name: 'البقرة', ayahs: 286 },
    { id: 112, name: 'الإخلاص', ayahs: 4 },
  ];

  it('groups by surah, clamps to the surah length, and sorts by percent', () => {
    const rows = memorizedBySurah(
      [
        { surah: 112, ayah: 1 },
        { surah: 112, ayah: 2 },
        { surah: 1, ayah: 1 },
        { surah: 2, ayah: 1 },
        { surah: 2, ayah: 2 },
      ],
      surahs,
    );
    expect(rows[0]).toMatchObject({ surah: 112, memorized: 2, total: 4, percent: 50 });
    expect(rows[1]).toMatchObject({ surah: 1, memorized: 1, total: 7, percent: 14 });
    expect(rows[2]).toMatchObject({ surah: 2, memorized: 2, total: 286, percent: 1 });
  });

  it('drops surahs with nothing memorized', () => {
    expect(memorizedBySurah([], surahs)).toEqual([]);
  });
});
