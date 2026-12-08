import { describe, expect, it } from 'vitest';
import { generatePlan } from './generator';
import { weekdayOf } from '@/lib/date';

describe('generatePlan', () => {
  it('covers the whole range exactly once for new tasks', () => {
    const plan = generatePlan({
      startIndex: 0,
      endIndex: 99,
      startDate: '2026-03-01',
      studyDays: [0, 1, 2, 3, 4, 5, 6],
      newPerDay: 10,
    });
    const newTasks = plan.days.flatMap((day) => day.tasks.filter((task) => task.type === 'new'));
    expect(newTasks).toHaveLength(10);
    expect(newTasks[0]?.fromIndex).toBe(0);
    expect(newTasks.at(-1)?.toIndex).toBe(99);
    for (let index = 1; index < newTasks.length; index += 1) {
      expect(newTasks[index]?.fromIndex).toBe((newTasks[index - 1]?.toIndex ?? -1) + 1);
    }
  });

  it('only schedules new portions on the chosen weekdays', () => {
    const plan = generatePlan({
      startIndex: 0,
      endIndex: 29,
      startDate: '2026-03-01',
      studyDays: [1, 3],
      newPerDay: 5,
    });
    for (const day of plan.days) {
      if (day.tasks.some((task) => task.type === 'new')) {
        expect([1, 3]).toContain(weekdayOf(day.date));
      }
    }
  });

  it('adds spaced revision tasks from earlier portions', () => {
    const plan = generatePlan({
      startIndex: 0,
      endIndex: 29,
      startDate: '2026-03-01',
      studyDays: [0, 1, 2, 3, 4, 5, 6],
      newPerDay: 5,
      revisionOffsets: [1, 2],
    });
    const revisionTasks = plan.days.flatMap((day) =>
      day.tasks.filter((task) => task.type === 'revision'),
    );
    expect(revisionTasks.length).toBeGreaterThan(0);
    for (const task of revisionTasks) {
      expect(task.sourceDate).not.toBeNull();
    }
  });

  it('derives newPerDay from the requested duration', () => {
    const plan = generatePlan({
      startIndex: 0,
      endIndex: 29,
      startDate: '2026-03-01',
      studyDays: [0, 1, 2, 3, 4, 5, 6],
      durationDays: 10,
    });
    expect(plan.newPerDay).toBe(3);
    const newTasks = plan.days.flatMap((day) => day.tasks.filter((task) => task.type === 'new'));
    expect(newTasks.map((task) => task.toIndex).at(-1)).toBe(29);
  });

  it('rejects invalid ranges and empty study days', () => {
    expect(() =>
      generatePlan({
        startIndex: 10,
        endIndex: 5,
        startDate: '2026-03-01',
        studyDays: [0],
      }),
    ).toThrow();
    expect(() =>
      generatePlan({
        startIndex: 0,
        endIndex: 5,
        startDate: '2026-03-01',
        studyDays: [],
      }),
    ).toThrow();
    expect(() =>
      generatePlan({
        startIndex: 0,
        endIndex: 5,
        startDate: 'not-a-date',
        studyDays: [0],
      }),
    ).toThrow();
  });
});
