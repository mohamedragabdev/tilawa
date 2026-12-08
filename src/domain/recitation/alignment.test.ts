import { describe, expect, it } from 'vitest';
import {
  alignRecitation,
  countRepeats,
  type AlignmentMistake,
  type AlignmentObservation,
  type ExpectedWord,
} from './alignment';

/** Four words of 1:1 followed by four words of 1:2. */
const EXPECTED: ExpectedWord[] = [
  { surah: 1, ayah: 1, word: 1 },
  { surah: 1, ayah: 1, word: 2 },
  { surah: 1, ayah: 1, word: 3 },
  { surah: 1, ayah: 1, word: 4 },
  { surah: 1, ayah: 2, word: 1 },
  { surah: 1, ayah: 2, word: 2 },
  { surah: 1, ayah: 2, word: 3 },
  { surah: 1, ayah: 2, word: 4 },
];

const locked = (index: number, confidence = 0.9): AlignmentObservation => ({
  word: EXPECTED[index]!,
  tracker: 'locked',
  confidence,
});

const ambiguous = (index: number, confidence = 0.35): AlignmentObservation => ({
  word: EXPECTED[index]!,
  tracker: 'ambiguous',
  confidence,
});

const mistake = (
  index: number,
  errorClass: string,
  state: 'confirmed' | 'uncertain' | 'resolved' = 'confirmed',
  id = `${errorClass}-${index}`,
): AlignmentMistake => ({
  id,
  word: EXPECTED[index]!,
  errorClass,
  state,
  confidence: 0.8,
});

function run(observations: AlignmentObservation[], mistakes: AlignmentMistake[] = []) {
  return alignRecitation({
    expected: EXPECTED,
    observations,
    mistakes,
    minConfidence: 0.6,
  });
}

describe('alignRecitation', () => {
  it('marks every verified word correct exactly once', () => {
    const result = run(EXPECTED.map((_, index) => locked(index)));
    expect(result.words.map((word) => word.state)).toEqual(Array(8).fill('correct'));
    expect(result.correct).toBe(8);
    expect(result.accuracy).toBe(100);
    expect(result.coverage).toBe(100);
    expect(result.pending).toBe(0);
  });

  it('does not inflate correct counts when the same word is reported repeatedly', () => {
    const observations = [locked(0), locked(0), locked(0), locked(1), locked(1), locked(1)];
    const result = run(observations);
    expect(result.correct).toBe(2);
    expect(result.pending).toBe(6);
    expect(result.accuracy).toBe(100);
    expect(result.coverage).toBe(25);
  });

  it('classifies a confirmed substitution as a word error, not a missing word', () => {
    const result = run(
      EXPECTED.map((_, index) => locked(index)),
      [mistake(2, 'wrong_word')],
    );
    expect(result.words[2]?.state).toBe('word_error');
    expect(result.incorrect).toBe(1);
    expect(result.missing).toBe(0);
    expect(result.correct).toBe(7);
    expect(result.accuracy).toBe(87.5);
  });

  it('infers an interior gap as missing when a later word is reached', () => {
    const result = run([locked(0), locked(1), locked(3)]);
    expect(result.words[0]?.state).toBe('correct');
    expect(result.words[1]?.state).toBe('correct');
    expect(result.words[2]?.state).toBe('missing');
    expect(result.words[3]?.state).toBe('correct');
    expect(result.correct).toBe(3);
    expect(result.missing).toBe(1);
    expect(result.accuracy).toBe(75);
    expect(result.coverage).toBe(50);
  });

  it('leaves unheard trailing words pending instead of counting them correct', () => {
    const result = run([locked(0), locked(1)]);
    expect(result.correct).toBe(2);
    expect(result.pending).toBe(6);
    expect(result.accuracy).toBe(100);
    expect(result.coverage).toBe(25);
  });

  it('treats repetitions as informational and never as a penalty', () => {
    const observations = [locked(0), locked(1), locked(2), locked(1), locked(2), locked(3)];
    const result = run(observations);
    expect(result.words.slice(0, 4).every((word) => word.state === 'correct')).toBe(true);
    expect(result.repeated).toBeGreaterThan(0);
    expect(result.accuracy).toBe(100);
    expect(result.coverage).toBe(50);
  });

  it('accounts for an extra word in the denominator without deleting an expected word', () => {
    const result = run(
      EXPECTED.map((_, index) => locked(index)),
      [mistake(0, 'added_word', 'confirmed', 'extra-1')],
    );
    expect(result.extra).toBe(1);
    expect(result.denominator).toBe(9);
    expect(result.correct).toBe(8);
    expect(result.accuracy).toBe(88.9);
  });

  it('deduplicates repeated checker events for the same added word', () => {
    const result = run(
      EXPECTED.map((_, index) => locked(index)),
      [
        mistake(0, 'added_word', 'confirmed', 'extra-1'),
        mistake(0, 'added_word', 'confirmed', 'extra-1'),
      ],
    );
    expect(result.extra).toBe(1);
    expect(result.accuracy).toBe(88.9);
  });

  it('keeps an ambiguous observation uncertain and never correct', () => {
    const result = run([locked(0), ambiguous(1), locked(2), locked(3)]);
    expect(result.words[1]?.state).toBe('uncertain');
    expect(result.correct).toBe(3);
    expect(result.uncertain).toBe(1);
    expect(result.accuracy).toBe(100);
    expect(result.coverage).toBe(37.5);
  });

  it('treats a low-confidence lock as uncertain, not as verified correct', () => {
    const result = run([locked(0, 0.3), locked(1), locked(2), locked(3)]);
    expect(result.words[0]?.state).toBe('uncertain');
    expect(result.words[0]?.verified).toBe(false);
    expect(result.correct).toBe(3);
    expect(result.accuracy).toBe(100);
    expect(result.coverage).toBe(37.5);
  });

  it('marks a confirmed omitted word as missing at its own location', () => {
    const result = run([locked(0), locked(3)], [mistake(2, 'omitted_word')]);
    expect(result.words[1]?.state).toBe('missing');
    expect(result.words[2]?.state).toBe('missing');
    expect(result.missing).toBe(2);
    expect(result.correct).toBe(2);
    expect(result.accuracy).toBe(50);
  });

  it('marks the confirmed skipped-passage location as missing', () => {
    const result = run([locked(0), locked(5)], [mistake(2, 'skipped_passage')]);
    expect(result.words[2]?.state).toBe('missing');
    expect(result.words[1]?.state).toBe('missing');
    expect(result.words[3]?.state).toBe('missing');
    expect(result.words[4]?.state).toBe('missing');
    expect(result.missing).toBe(4);
  });

  it('clears an inferred gap when the reader later goes back and says the word', () => {
    const result = run([locked(0), locked(2), locked(1), locked(3)]);
    expect(result.words.slice(0, 4).map((word) => word.state)).toEqual(Array(4).fill('correct'));
    expect(result.correct).toBe(4);
    expect(result.missing).toBe(0);
    expect(result.accuracy).toBe(100);
    expect(result.coverage).toBe(50);
  });

  it('does not let a resolved or suspected verdict become a confirmed error', () => {
    const result = run(
      EXPECTED.map((_, index) => locked(index)),
      [mistake(1, 'wrong_word', 'resolved')],
    );
    expect(result.words[1]?.state).toBe('correct');
    expect(result.incorrect).toBe(0);
    expect(result.accuracy).toBe(100);
  });

  it('reports a pronunciation class as unsupported and uncertain, never a confirmed error', () => {
    const result = run(
      EXPECTED.map((_, index) => locked(index)),
      [mistake(3, 'madd_natural')],
    );
    expect(result.words[3]?.state).toBe('uncertain');
    expect(result.unsupported).toBe(1);
    expect(result.incorrect).toBe(0);
    expect(result.correct).toBe(7);
    expect(result.accuracy).toBe(100);
    expect(result.coverage).toBe(87.5);
  });

  it('ignores observations outside the expected passage', () => {
    const result = run([
      locked(0),
      locked(1),
      { word: { surah: 2, ayah: 255, word: 1 }, tracker: 'locked', confidence: 0.99 },
      locked(2),
      locked(3),
    ]);
    expect(result.correct).toBe(4);
    expect(result.accuracy).toBe(100);
    expect(result.coverage).toBe(50);
  });

  it('handles out-of-order and repeated observations without inventing missing words', () => {
    const forward = run([locked(0), locked(1), locked(2), locked(3)]);
    const shuffled = run([locked(3), locked(0), locked(2), locked(1)]);
    expect(shuffled.correct).toBe(4);
    expect(shuffled.incorrect).toBe(0);
    expect(shuffled.missing).toBe(0);
    expect(shuffled.pending).toBe(4);
    expect(forward.correct).toBe(4);
  });
});

describe('countRepeats', () => {
  it('counts backward jumps between different words only', () => {
    expect(countRepeats([locked(0), locked(1), locked(2), locked(1), locked(2)])).toBe(1);
    expect(countRepeats([locked(0), locked(0), locked(1), locked(1)])).toBe(0);
  });
});
