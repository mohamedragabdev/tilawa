import { describe, expect, it } from 'vitest';
import {
  TILAWA_ENGINE_ANALYZER,
  wordKey,
  type EngineMistakeSignal,
  type EngineObservation,
} from './index';

function analyze(
  observations: EngineObservation[],
  mistakes: EngineMistakeSignal[],
  minConfidence = 0.75,
) {
  return TILAWA_ENGINE_ANALYZER.analyze({ observations, mistakes, minConfidence });
}

const locked = (overrides: Partial<EngineObservation> = {}): EngineObservation => ({
  surah: 1,
  ayah: 1,
  word: 1,
  confidence: 0.95,
  tracker: 'locked',
  ...overrides,
});

const signal = (overrides: Partial<EngineMistakeSignal> = {}): EngineMistakeSignal => ({
  surah: 1,
  ayah: 1,
  word: 1,
  errorClass: 'wrong_word',
  state: 'confirmed',
  confidence: 0.9,
  ...overrides,
});

describe('TILAWA_ENGINE_ANALYZER', () => {
  it('declares that diacritics are not supported', () => {
    expect(TILAWA_ENGINE_ANALYZER.capabilities.supportsDiacriticErrors).toBe(false);
  });

  it('marks a locked word above the confidence floor as verified correct', () => {
    const result = analyze([locked()], []);
    expect(result.get(wordKey(1, 1, 1))).toMatchObject({
      state: 'correct',
      verified: true,
      confidence: 0.95,
    });
  });

  it('never marks a word correct below the confidence floor', () => {
    const result = analyze([locked({ confidence: 0.4 })], []);
    expect(result.has(wordKey(1, 1, 1))).toBe(false);
  });

  it('maps engine ambiguity to unverified uncertainty, never to an error', () => {
    const result = analyze([locked({ tracker: 'ambiguous', confidence: 0.9 })], []);
    expect(result.get(wordKey(1, 1, 1))).toMatchObject({
      state: 'uncertain',
      verified: false,
    });
  });

  it('maps confirmed wrong and omitted words to verified word/missing states', () => {
    const result = analyze(
      [],
      [
        signal({ word: 2, errorClass: 'wrong_word' }),
        signal({ word: 3, errorClass: 'omitted_word' }),
        signal({ word: 4, errorClass: 'skipped_passage' }),
      ],
    );
    expect(result.get(wordKey(1, 1, 2))?.state).toBe('word_error');
    expect(result.get(wordKey(1, 1, 3))?.state).toBe('missing');
    expect(result.get(wordKey(1, 1, 4))?.state).toBe('missing');
  });

  it('ignores suspected and resolved signals', () => {
    const result = analyze(
      [],
      [signal({ state: 'suspected' }), signal({ word: 2, state: 'resolved' })],
    );
    expect(result.size).toBe(0);
  });

  it('does not turn a pronunciation signal into a confirmed error', () => {
    const result = analyze([], [signal({ errorClass: 'missing_shadda' })]);
    expect(result.get(wordKey(1, 1, 1))).toMatchObject({
      state: 'uncertain',
      verified: false,
    });
  });

  it('lets uncertainty replace a green but never a confirmed mistake', () => {
    const observations = [locked()];
    const uncertain = signal({ state: 'uncertain', confidence: 0.5 });

    // Green + uncertain signal → uncertain.
    expect(analyze(observations, [uncertain]).get(wordKey(1, 1, 1))?.state).toBe('uncertain');

    // Confirmed error + uncertain signal → the confirmed error survives.
    const result = analyze(observations, [signal(), uncertain]);
    expect(result.get(wordKey(1, 1, 1))).toMatchObject({
      state: 'word_error',
      verified: true,
    });
  });

  it('lets a confirmed mistake override an optimistic green', () => {
    const result = analyze([locked()], [signal()]);
    expect(result.get(wordKey(1, 1, 1))).toMatchObject({
      state: 'word_error',
      verified: true,
      source: 'engine',
    });
  });
});
