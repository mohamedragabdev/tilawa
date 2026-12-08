import type { MemorizationClass, MistakeClass, MistakeState } from '@/domain/types';

export const MEMORIZATION_CLASSES: readonly MemorizationClass[] = [
  'wrong_word',
  'omitted_word',
  'added_word',
  'skipped_passage',
];

export interface MistakeLike {
  id: string;
  errorClass: MistakeClass;
  state: MistakeState;
  surah: number;
  ayah: number;
  word: number;
  confidence: number;
}

export interface MistakeCounter {
  wrong_word: number;
  omitted_word: number;
  added_word: number;
  skipped_passage: number;
}

export function emptyMistakeCounts(): MistakeCounter {
  return { wrong_word: 0, omitted_word: 0, added_word: 0, skipped_passage: 0 };
}

export function countMistakes(mistakes: readonly MistakeLike[]): MistakeCounter {
  const counts = emptyMistakeCounts();
  for (const mistake of mistakes) {
    if (mistake.state === 'suspected' || mistake.state === 'uncertain') continue;
    if (mistake.errorClass in counts) {
      counts[mistake.errorClass as MemorizationClass] += 1;
    }
  }
  return counts;
}

export function totalMistakes(counts: MistakeCounter): number {
  return counts.wrong_word + counts.omitted_word + counts.added_word + counts.skipped_passage;
}

/**
 * Accuracy = correct expected words ÷ expected words, where every confirmed
 * mistake (including a skipped passage) is treated as one missed word. The
 * formula is intentionally simple and is shown to the user next to the score.
 */
export function computeAccuracy(wordCount: number, mistakeCount: number): number {
  if (wordCount <= 0) return 0;
  const correct = Math.max(0, wordCount - Math.max(0, mistakeCount));
  return Math.round((correct / wordCount) * 1000) / 10;
}

export function gradeTest(input: {
  wordCount: number;
  mistakes: readonly MistakeLike[];
  threshold: number;
}): { accuracy: number; passed: boolean; mistakeCount: number } {
  const mistakeCount = totalMistakes(countMistakes(input.mistakes));
  const accuracy = computeAccuracy(input.wordCount, mistakeCount);
  return {
    accuracy,
    passed: accuracy >= input.threshold,
    mistakeCount,
  };
}

/** Aggregate confirmed mistakes by ayah — used for the "weak passages" panel. */
export function mistakesByAyah(
  mistakes: readonly MistakeLike[],
  limit = 10,
): Array<{ surah: number; ayah: number; count: number }> {
  const map = new Map<string, { surah: number; ayah: number; count: number }>();
  for (const mistake of mistakes) {
    if (mistake.state === 'suspected' || mistake.state === 'uncertain') continue;
    const key = `${mistake.surah}:${mistake.ayah}`;
    const entry = map.get(key);
    if (entry) entry.count += 1;
    else map.set(key, { surah: mistake.surah, ayah: mistake.ayah, count: 1 });
  }
  return Array.from(map.values())
    .sort((a, b) => b.count - a.count || a.surah - b.surah || a.ayah - b.ayah)
    .slice(0, limit);
}
