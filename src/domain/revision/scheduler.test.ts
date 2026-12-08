import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EASE,
  describeInterval,
  isDue,
  scheduleReview,
  type SchedulerSnapshot,
} from './scheduler';

const base: SchedulerSnapshot = {
  ease: DEFAULT_EASE,
  intervalDays: 0,
  repetitions: 0,
  lapses: 0,
};

const NOW = new Date(2026, 2, 1, 10, 0, 0);

describe('scheduleReview', () => {
  it('schedules “again” ten minutes out, resets the streak, and lowers ease', () => {
    const result = scheduleReview({ ...base, repetitions: 4, intervalDays: 10 }, 'again', NOW);
    expect(result.repetitions).toBe(0);
    expect(result.intervalDays).toBe(0);
    expect(result.lapses).toBe(1);
    expect(result.ease).toBeCloseTo(2.3);
    expect(new Date(result.dueAt).getTime() - NOW.getTime()).toBe(10 * 60_000);
  });

  it('follows the 1 → 3 day ramp for “good”, then multiplies by ease', () => {
    const first = scheduleReview(base, 'good', NOW);
    expect(first.repetitions).toBe(1);
    expect(first.intervalDays).toBe(1);

    const second = scheduleReview(first, 'good', NOW);
    expect(second.repetitions).toBe(2);
    expect(second.intervalDays).toBe(3);

    const third = scheduleReview(second, 'good', NOW);
    expect(third.repetitions).toBe(3);
    expect(third.intervalDays).toBe(Math.round(3 * DEFAULT_EASE));
    expect(third.ease).toBeCloseTo(DEFAULT_EASE);
  });

  it('grows faster for “easy” and raises ease', () => {
    const result = scheduleReview(base, 'easy', NOW);
    expect(result.intervalDays).toBe(4);
    expect(result.ease).toBeCloseTo(2.65);
  });

  it('grows slowly for “hard” and lowers ease', () => {
    const result = scheduleReview({ ...base, repetitions: 2, intervalDays: 10 }, 'hard', NOW);
    expect(result.intervalDays).toBe(12);
    expect(result.ease).toBeCloseTo(2.35);
  });

  it('keeps ease inside its bounds', () => {
    let snapshot: SchedulerSnapshot = { ...base, ease: 1.3 };
    for (let index = 0; index < 5; index += 1) {
      snapshot = scheduleReview(snapshot, 'again', NOW);
    }
    expect(snapshot.ease).toBeGreaterThanOrEqual(1.3);

    let high: SchedulerSnapshot = { ...base, ease: 2.8 };
    for (let index = 0; index < 5; index += 1) {
      high = scheduleReview(high, 'easy', NOW);
    }
    expect(high.ease).toBeLessThanOrEqual(2.8);
  });

  it('reports due status against the clock', () => {
    expect(isDue(new Date(NOW.getTime() - 1000).toISOString(), NOW)).toBe(true);
    expect(isDue(new Date(NOW.getTime() + 60_000).toISOString(), NOW)).toBe(false);
  });

  it('labels intervals in Arabic', () => {
    expect(describeInterval(0)).toBe('اليوم');
    expect(describeInterval(1)).toBe('غدًا');
    expect(describeInterval(10)).toBe('10 يوم');
    expect(describeInterval(60)).toBe('2 شهر');
  });
});
