import { describe, expect, it } from 'vitest';
import { evaluateMemorizationTest, type EvaluationAlignment } from './evaluation';

const confirmed = (
  errorClass: 'wrong_word' | 'omitted_word' | 'added_word' | 'skipped_passage',
) => ({
  errorClass,
  state: 'confirmed' as const,
});

describe('evaluateMemorizationTest', () => {
  it('preserves the existing pass rule: recognized, coverage ≥ 80, accuracy ≥ threshold', () => {
    const result = evaluateMemorizationTest({
      wordCount: 100,
      wordsRecited: 100,
      recognized: true,
      threshold: 90,
      mistakes: [confirmed('wrong_word'), confirmed('wrong_word')],
    });
    expect(result.accuracy).toBe(98);
    expect(result.passed).toBe(true);
  });

  it('does not pass when recognition is missing, even with a perfect score', () => {
    const result = evaluateMemorizationTest({
      wordCount: 10,
      wordsRecited: 0,
      recognized: false,
      threshold: 90,
      mistakes: [],
    });
    expect(result.accuracy).toBe(100);
    expect(result.passed).toBe(false);
    expect(result.explanation).toContain('لم يتعرّف');
  });

  it('does not pass below the 80% coverage floor', () => {
    const result = evaluateMemorizationTest({
      wordCount: 10,
      wordsRecited: 7,
      recognized: true,
      threshold: 50,
      mistakes: [],
    });
    expect(result.coverage).toBe(70);
    expect(result.passed).toBe(false);
    expect(result.explanation).toContain('التغطية');
  });

  it('adds an explicit hard failure below half the threshold', () => {
    const result = evaluateMemorizationTest({
      wordCount: 100,
      wordsRecited: 100,
      recognized: true,
      threshold: 80,
      mistakes: Array.from({ length: 70 }, () => confirmed('wrong_word')),
    });
    expect(result.accuracy).toBe(30);
    expect(result.halfThreshold).toBe(40);
    expect(result.hardFail).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.explanation).toContain('نصف حد النجاح');
  });

  it('never counts uncertain or suspected mistakes as confirmed errors', () => {
    const result = evaluateMemorizationTest({
      wordCount: 10,
      wordsRecited: 10,
      recognized: true,
      threshold: 90,
      mistakes: [
        { errorClass: 'wrong_word', state: 'uncertain' },
        { errorClass: 'wrong_word', state: 'suspected' },
        { errorClass: 'wrong_word', state: 'resolved' },
      ],
    });
    expect(result.incorrect).toBe(0);
    expect(result.uncertain).toBe(1);
    expect(result.accuracy).toBe(100);
    expect(result.passed).toBe(true);
  });

  it('separates missing words from incorrect words', () => {
    const result = evaluateMemorizationTest({
      wordCount: 10,
      wordsRecited: 10,
      recognized: true,
      threshold: 50,
      mistakes: [confirmed('omitted_word'), confirmed('skipped_passage'), confirmed('wrong_word')],
    });
    expect(result.missing).toBe(2);
    expect(result.incorrect).toBe(1);
    expect(result.accuracy).toBe(70);
  });

  it('records pronunciation classes the engine cannot verify as unsupported', () => {
    const result = evaluateMemorizationTest({
      wordCount: 10,
      wordsRecited: 10,
      recognized: true,
      threshold: 90,
      mistakes: [{ errorClass: 'madd_natural', state: 'confirmed' }],
    });
    expect(result.unsupported).toBe(1);
    expect(result.incorrect).toBe(0);
    expect(result.passed).toBe(true);
  });

  it('reports repeats as information, never as a penalty', () => {
    const result = evaluateMemorizationTest({
      wordCount: 10,
      wordsRecited: 10,
      recognized: true,
      threshold: 90,
      mistakes: [],
      repeated: 4,
    });
    expect(result.repeated).toBe(4);
    expect(result.accuracy).toBe(100);
    expect(result.passed).toBe(true);
  });

  it('clamps words recited above the passage length', () => {
    const result = evaluateMemorizationTest({
      wordCount: 10,
      wordsRecited: 25,
      recognized: true,
      threshold: 90,
      mistakes: [],
    });
    expect(result.coverage).toBe(100);
  });

  describe('deterministic alignment (scoring version 3)', () => {
    const alignment = (overrides: Partial<EvaluationAlignment> = {}): EvaluationAlignment => ({
      expectedCount: 10,
      correct: 10,
      incorrect: 0,
      missing: 0,
      uncertain: 0,
      pending: 0,
      extra: 0,
      unsupported: 0,
      reached: 10,
      repeated: 0,
      accuracy: 100,
      coverage: 100,
      ...overrides,
    });

    it('uses aligned counts instead of the legacy mistake list', () => {
      const result = evaluateMemorizationTest({
        wordCount: 10,
        wordsRecited: 10,
        recognized: true,
        threshold: 90,
        mistakes: [confirmed('wrong_word'), confirmed('wrong_word')],
        alignment: alignment({ correct: 8, incorrect: 2, accuracy: 80, missing: 0 }),
      });
      expect(result.accuracy).toBe(80);
      expect(result.correct).toBe(8);
      expect(result.incorrect).toBe(2);
      expect(result.passed).toBe(false);
      expect(result.scoringVersion).toBe(3);
    });

    it('counts missing words and coverage from the alignment', () => {
      const result = evaluateMemorizationTest({
        wordCount: 10,
        wordsRecited: 10,
        recognized: true,
        threshold: 50,
        mistakes: [],
        alignment: alignment({
          correct: 4,
          missing: 3,
          pending: 3,
          reached: 7,
          accuracy: 57.1,
          coverage: 70,
        }),
      });
      expect(result.missing).toBe(3);
      expect(result.coverage).toBe(70);
      expect(result.passed).toBe(false);
      expect(result.hardFail).toBe(false);
      expect(result.explanation).toContain('التغطية');
    });

    it('penalises extra words through the denominator, not by erasing expected words', () => {
      const result = evaluateMemorizationTest({
        wordCount: 10,
        wordsRecited: 10,
        recognized: true,
        threshold: 80,
        mistakes: [confirmed('added_word')],
        alignment: alignment({ correct: 9, extra: 1, accuracy: 90 }),
      });
      expect(result.extra).toBe(1);
      expect(result.correct).toBe(9);
      expect(result.accuracy).toBe(90);
      expect(result.passed).toBe(true);
    });

    it('never treats uncertain alignment words as correct', () => {
      const result = evaluateMemorizationTest({
        wordCount: 10,
        wordsRecited: 10,
        recognized: true,
        threshold: 80,
        mistakes: [],
        alignment: alignment({ correct: 8, uncertain: 2, accuracy: 100, coverage: 80 }),
      });
      expect(result.correct).toBe(8);
      expect(result.uncertain).toBe(2);
      expect(result.accuracy).toBe(100);
      expect(result.coverage).toBe(80);
    });
  });
});
