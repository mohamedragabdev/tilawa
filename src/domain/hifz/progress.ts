import { addDaysToKey, daysBetweenKeys, parseDateKey, todayKey, weekdayOf } from '@/lib/date';
export interface MemorizedLike {
  surah: number;
  ayah: number;
}

export interface TrackShape {
  surah: number;
  fromAyah: number;
  toAyah: number;
  targetDate: string | null;
  studyDays: readonly number[];
}

export function memorizeKey(surah: number, ayah: number): string {
  return `${surah}:${ayah}`;
}

export function trackAyahs(track: TrackShape): number[] {
  const ayahs: number[] = [];
  for (let ayah = track.fromAyah; ayah <= track.toAyah; ayah += 1) ayahs.push(ayah);
  return ayahs;
}

export function countTrackMemorized(
  track: TrackShape,
  memorized: readonly MemorizedLike[],
): number {
  const set = new Set(memorized.map((item) => memorizeKey(item.surah, item.ayah)));
  return trackAyahs(track).filter((ayah) => set.has(memorizeKey(track.surah, ayah))).length;
}

export function trackProgress(
  track: TrackShape,
  memorized: readonly MemorizedLike[],
): { memorized: number; total: number; percent: number; remaining: number } {
  const total = track.toAyah - track.fromAyah + 1;
  const done = countTrackMemorized(track, memorized);
  return {
    memorized: done,
    total,
    remaining: Math.max(0, total - done),
    percent: total > 0 ? Math.round((done / total) * 100) : 0,
  };
}

export function nextUnmemorizedAyah(
  track: TrackShape,
  memorized: readonly MemorizedLike[],
): number | null {
  const set = new Set(memorized.map((item) => memorizeKey(item.surah, item.ayah)));
  for (let ayah = track.fromAyah; ayah <= track.toAyah; ayah += 1) {
    if (!set.has(memorizeKey(track.surah, ayah))) return ayah;
  }
  return null;
}

/** Study dates from today (or `fromDate`) through the target date, inclusive. */
export function studyDatesUntil(
  targetDate: string,
  studyDays: readonly number[],
  fromDate = todayKey(),
  maxDays = 3650,
): string[] {
  const dates: string[] = [];
  const span = daysBetweenKeys(fromDate, targetDate);
  if (span < 0) return dates;
  let cursor = fromDate;
  for (let day = 0; day <= Math.min(span, maxDays); day += 1) {
    if (studyDays.includes(weekdayOf(cursor))) dates.push(cursor);
    cursor = addDaysToKey(cursor, 1);
  }
  return dates;
}

/**
 * Suggested daily new ayahs to finish the remaining portion by the target date.
 * Returns 0 when the target has passed or there is nothing left.
 */
export function suggestDailyAyahs(input: {
  remaining: number;
  targetDate: string | null;
  studyDays: readonly number[];
  today?: string;
}): number {
  if (input.remaining <= 0) return 0;
  if (!input.targetDate) return Math.max(1, Math.ceil(input.remaining / 30));
  const today = input.today ?? todayKey();
  const span = daysBetweenKeys(today, input.targetDate);
  if (span < 0) return input.remaining;
  let available = 0;
  let cursor = today;
  for (let day = 0; day <= Math.min(span, 3650); day += 1) {
    if (input.studyDays.includes(weekdayOf(cursor))) available += 1;
    cursor = addDaysToKey(cursor, 1);
  }
  if (available === 0) return input.remaining;
  return Math.max(1, Math.ceil(input.remaining / available));
}

export function isTrackComplete(track: TrackShape, memorized: readonly MemorizedLike[]): boolean {
  return countTrackMemorized(track, memorized) >= track.toAyah - track.fromAyah + 1;
}

export function targetDateDistance(targetDate: string | null, today = todayKey()): number | null {
  if (!targetDate) return null;
  return daysBetweenKeys(today, targetDate);
}

export function formatTargetDate(targetDate: string | null): string {
  if (!targetDate) return 'بدون تاريخ محدد';
  return new Intl.DateTimeFormat('ar', { dateStyle: 'medium' }).format(parseDateKey(targetDate));
}
