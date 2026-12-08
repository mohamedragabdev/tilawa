import { describe, expect, it } from 'vitest';
import {
  computeAccuracy,
  countMistakes,
  emptyMistakeCounts,
  gradeTest,
  mistakesByAyah,
  totalMistakes,
  type MistakeLike,
} from './mistakes';
import type { MistakeClass, MistakeState } from '@/domain/types';

function mistake(
  errorClass: MistakeClass,
  state: MistakeState,
  extra: Partial<MistakeLike> = {},
): MistakeLike {
  return {
    id: `${errorClass}-${state}-${Math.random()}`,
    errorClass,
    state,
    surah: 1,
    ayah: 1,
    word: 1,
    confidence: 0.9,
    ...extra,
  };
}

describe('countMistakes', () => {
  it('counts only confirmed and resolved memorization mistakes', () => {
    const counts = countMistakes([
      mistake('wrong_word', 'confirmed'),
      mistake('wrong_word', 'resolved'),
      mistake('omitted_word', 'suspected'),
      mistake('omitted_word', 'uncertain'),
      mistake('added_word', 'confirmed'),
      mistake('skipped_passage', 'confirmed'),
    ]);
    expect(counts).toEqual({
      wrong_word: 2,
      omitted_word: 0,
      added_word: 1,
      skipped_passage: 1,
    });
    expect(totalMistakes(counts)).toBe(4);
  });

  it('ignores pronunciation classes that are not memorization classes', () => {
    const counts = countMistakes([
      mistake('missing_shadda', 'confirmed'),
      mistake('madd_natural', 'confirmed'),
      mistake('wrong_word', 'confirmed'),
    ]);
    expect(totalMistakes(counts)).toBe(1);
  });

  it('starts from an independent zeroed counter', () => {
    const first = emptyMistakeCounts();
    const second = emptyMistakeCounts();
    first.wrong_word += 1;
    expect(second.wrong_word).toBe(0);
  });
});

describe('computeAccuracy', () => {
  it('treats each confirmed mistake as one missed word', () => {
    expect(computeAccuracy(100, 0)).toBe(100);
    expect(computeAccuracy(100, 5)).toBe(95);
    expect(computeAccuracy(100, 100)).toBe(0);
  });

  it('never returns a negative score', () => {
    expect(computeAccuracy(10, 25)).toBe(0);
    expect(computeAccuracy(0, 5)).toBe(0);
  });

  it('rounds to one decimal place', () => {
    expect(computeAccuracy(3, 1)).toBe(66.7);
    expect(computeAccuracy(7, 2)).toBe(71.4);
  });
});

describe('gradeTest', () => {
  const mistakes = [
    mistake('wrong_word', 'confirmed'),
    mistake('wrong_word', 'confirmed'),
    mistake('wrong_word', 'suspected'),
  ];

  it('passes at or above the threshold', () => {
    const result = gradeTest({ wordCount: 10, mistakes, threshold: 80 });
    expect(result.accuracy).toBe(80);
    expect(result.passed).toBe(true);
    expect(result.mistakeCount).toBe(2);
  });

  it('fails below the threshold', () => {
    const result = gradeTest({ wordCount: 10, mistakes, threshold: 90 });
    expect(result.accuracy).toBe(80);
    expect(result.passed).toBe(false);
  });
});

describe('mistakesByAyah', () => {
  it('aggregates confirmed mistakes and sorts by frequency', () => {
    const rows = mistakesByAyah([
      mistake('wrong_word', 'confirmed', { ayah: 2 }),
      mistake('wrong_word', 'confirmed', { ayah: 2 }),
      mistake('omitted_word', 'confirmed', { ayah: 3 }),
      mistake('wrong_word', 'suspected', { ayah: 4 }),
    ]);
    expect(rows).toEqual([
      { surah: 1, ayah: 2, count: 2 },
      { surah: 1, ayah: 3, count: 1 },
    ]);
  });

  it('respects the limit', () => {
    const input = Array.from({ length: 20 }, (_, index) =>
      mistake('wrong_word', 'confirmed', { ayah: index + 1 }),
    );
    expect(mistakesByAyah(input, 5)).toHaveLength(5);
  });
});
