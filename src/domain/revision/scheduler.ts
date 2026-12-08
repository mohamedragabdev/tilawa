import { addDaysToKey, parseDateKey, todayKey } from '@/lib/date';

export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy';

export interface SchedulerSnapshot {
  ease: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
}

export interface ScheduledReview extends SchedulerSnapshot {
  dueAt: string;
}

export const MIN_EASE = 1.3;
export const MAX_EASE = 2.8;
export const DEFAULT_EASE = 2.5;

const clampEase = (ease: number) => Math.min(MAX_EASE, Math.max(MIN_EASE, ease));

/**
 * A deterministic SM-2-inspired scheduler with four grades.
 *
 * - `again` resets the streak, lowers ease and makes the card due in 10 minutes.
 * - `hard` grows the interval slowly and lowers ease slightly.
 * - `good` follows the classic SM-2 multiplier after the first two reviews.
 * - `easy` grows faster and raises ease.
 *
 * Intervals of a day or more are due at the start of the target local day.
 * This function is pure: pass `now` for tests and replays.
 */
export function scheduleReview(
  snapshot: SchedulerSnapshot,
  grade: ReviewGrade,
  now = new Date(),
): ScheduledReview {
  let { ease, intervalDays, repetitions, lapses } = snapshot;
  ease = clampEase(ease);

  const dueInMinutes = (minutes: number) =>
    new Date(now.getTime() + minutes * 60_000).toISOString();
  const dueInDays = (days: number) => {
    const target = addDaysToKey(todayKey(now), days);
    const date = parseDateKey(target);
    date.setHours(0, 0, 0, 0);
    return date.toISOString();
  };

  if (grade === 'again') {
    lapses += 1;
    repetitions = 0;
    ease = clampEase(ease - 0.2);
    intervalDays = 0;
    return { ease, intervalDays, repetitions, lapses, dueAt: dueInMinutes(10) };
  }

  const previousRepetitions = repetitions;
  repetitions += 1;

  if (grade === 'hard') {
    ease = clampEase(ease - 0.15);
    intervalDays = intervalDays < 1 ? 1 : Math.max(1, Math.round(intervalDays * 1.2));
  } else if (grade === 'good') {
    if (previousRepetitions === 0) intervalDays = 1;
    else if (previousRepetitions === 1) intervalDays = 3;
    else intervalDays = Math.max(1, Math.round(intervalDays * ease));
  } else {
    ease = clampEase(ease + 0.15);
    if (previousRepetitions === 0) intervalDays = 4;
    else if (previousRepetitions === 1) intervalDays = 7;
    else intervalDays = Math.max(1, Math.round(intervalDays * ease * 1.3));
  }

  return { ease, intervalDays, repetitions, lapses, dueAt: dueInDays(intervalDays) };
}

export function isDue(dueAt: string, now = new Date()): boolean {
  return new Date(dueAt).getTime() <= now.getTime();
}

/** Human-readable interval label used in the revision queue. */
export function describeInterval(intervalDays: number): string {
  if (intervalDays <= 0) return 'اليوم';
  if (intervalDays === 1) return 'غدًا';
  if (intervalDays < 30) return `${intervalDays} يوم`;
  const months = Math.round(intervalDays / 30);
  return `${months} شهر`;
}
