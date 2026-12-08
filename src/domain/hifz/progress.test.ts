import { describe, expect, it } from 'vitest';
import { addDaysToKey, todayKey, weekdayOf } from '@/lib/date';
import {
  countTrackMemorized,
  isTrackComplete,
  memorizeKey,
  nextUnmemorizedAyah,
  studyDatesUntil,
  suggestDailyAyahs,
  targetDateDistance,
  trackAyahs,
  trackProgress,
  type TrackShape,
} from './progress';

const track: TrackShape = {
  surah: 67,
  fromAyah: 1,
  toAyah: 10,
  targetDate: null,
  studyDays: [0, 1, 2, 3, 4],
};

const memorized = [
  { surah: 67, ayah: 1 },
  { surah: 67, ayah: 2 },
  { surah: 67, ayah: 4 },
  { surah: 1, ayah: 1 },
];

describe('track helpers', () => {
  it('builds an inclusive ayah list', () => {
    expect(trackAyahs(track)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('uses surah:ayah keys and ignores other surahs', () => {
    expect(memorizeKey(67, 3)).toBe('67:3');
    expect(countTrackMemorized(track, memorized)).toBe(3);
  });

  it('reports progress with remaining ayahs', () => {
    expect(trackProgress(track, memorized)).toEqual({
      memorized: 3,
      total: 10,
      remaining: 7,
      percent: 30,
    });
  });

  it('finds the first unmemorized ayah in order', () => {
    expect(nextUnmemorizedAyah(track, memorized)).toBe(3);
    const all = Array.from({ length: 10 }, (_, index) => ({ surah: 67, ayah: index + 1 }));
    expect(nextUnmemorizedAyah(track, all)).toBeNull();
    expect(isTrackComplete(track, all)).toBe(true);
  });
});

describe('studyDatesUntil', () => {
  it('returns only the chosen weekdays inside the window', () => {
    const from = '2026-03-01';
    const dates = studyDatesUntil('2026-03-15', [1, 3], from);
    expect(dates.length).toBeGreaterThan(0);
    for (const date of dates) expect([1, 3]).toContain(weekdayOf(date));
    expect(dates[0]! >= from).toBe(true);
    expect(dates.at(-1)! <= '2026-03-15').toBe(true);
  });

  it('returns nothing when the target is in the past', () => {
    expect(studyDatesUntil(addDaysToKey(todayKey(), -3), [0], todayKey())).toEqual([]);
  });
});

describe('suggestDailyAyahs', () => {
  it('spreads the remainder over a default 30 days when no target is set', () => {
    expect(suggestDailyAyahs({ remaining: 30, targetDate: null, studyDays: [0] })).toBe(1);
    expect(suggestDailyAyahs({ remaining: 90, targetDate: null, studyDays: [0] })).toBe(3);
  });

  it('uses the actual number of study days until the target', () => {
    const today = '2026-03-01';
    const target = addDaysToKey(today, 20);
    const suggestion = suggestDailyAyahs({
      remaining: 40,
      targetDate: target,
      studyDays: [0, 1, 2, 3, 4, 5, 6],
      today,
    });
    expect(suggestion).toBe(2);
  });

  it('never returns zero unless there is nothing left', () => {
    expect(suggestDailyAyahs({ remaining: 0, targetDate: null, studyDays: [0] })).toBe(0);
    expect(
      suggestDailyAyahs({ remaining: 5, targetDate: addDaysToKey(todayKey(), 2), studyDays: [] }),
    ).toBe(5);
  });
});

describe('targetDateDistance', () => {
  it('measures signed days between today and the target', () => {
    const today = '2026-03-01';
    expect(targetDateDistance(addDaysToKey(today, 7), today)).toBe(7);
    expect(targetDateDistance(addDaysToKey(today, -2), today)).toBe(-2);
    expect(targetDateDistance(null, today)).toBeNull();
  });
});
