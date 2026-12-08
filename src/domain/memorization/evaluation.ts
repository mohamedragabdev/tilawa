import type { MistakeClass, MistakeState } from '@/domain/types';

/**
 * Detailed memorization evaluation.
 *
 * The existing pass rule is preserved: a test only passes when the engine
 * actually recognized recitation, coverage is at least 80%, and accuracy reaches
 * the configured threshold. The explicit half-threshold rule makes the lower
 * bound visible: at a threshold of 80%, anything below 40% is a hard failure.
 * Because passing requires the full threshold, that lower bound is already
 * implied; documenting it avoids the silent assumption.
 */

export const MINIMUM_PASS_COVERAGE = 80;

export interface EvaluationMistake {
  errorClass: MistakeClass;
  state: MistakeState;
}

export interface MemorizationEvaluationInput {
  wordCount: number;
  wordsRecited: number;
  recognized: boolean;
  threshold: number;
  mistakes: readonly EvaluationMistake[];
  /** Repeats observed by the engine, kept as information rather than a penalty. */
  repeated?: number;
  /** Pronunciation classes the active engine cannot verify. */
  unsupported?: number;
}

export interface MemorizationEvaluation {
  accuracy: number;
  coverage: number;
  correct: number;
  incorrect: number;
  missing: number;
  repeated: number;
  uncertain: number;
  unsupported: number;
  mistakeCount: number;
  recognized: boolean;
  threshold: number;
  halfThreshold: number;
  hardFail: boolean;
  passed: boolean;
  explanation: string;
}

const PRONUNCIATION_CLASSES = new Set<MistakeClass>([
  'short_vowel',
  'consonant_h_ha',
  'consonant_ain_hamza',
  'consonant_sad_sin',
  'consonant_dad_dal',
  'consonant_ta_ta',
  'consonant_qaf_kaf',
  'consonant_dhal_zay',
  'consonant_tha_sin',
  'missing_shadda',
  'madd_natural',
]);

export function evaluateMemorizationTest(
  input: MemorizationEvaluationInput,
): MemorizationEvaluation {
  const wordCount = Math.max(0, input.wordCount);
  const threshold = Math.max(0, Math.min(100, input.threshold));
  const halfThreshold = Math.round((threshold / 2) * 10) / 10;

  let incorrect = 0;
  let missing = 0;
  let uncertain = 0;
  let unsupported = input.unsupported ?? 0;

  for (const mistake of input.mistakes) {
    if (mistake.state === 'suspected' || mistake.state === 'resolved') continue;
    if (mistake.state === 'uncertain') {
      uncertain += 1;
      continue;
    }
    if (PRONUNCIATION_CLASSES.has(mistake.errorClass)) {
      // A confirmed pronunciation class the engine cannot verify is recorded as
      // unsupported, never as a confirmed mistake.
      unsupported += 1;
      continue;
    }
    if (mistake.errorClass === 'omitted_word' || mistake.errorClass === 'skipped_passage') {
      missing += 1;
    } else {
      incorrect += 1;
    }
  }

  const mistakeCount = incorrect + missing;
  const correct = Math.max(0, wordCount - mistakeCount);
  const accuracy = wordCount > 0 ? Math.round((correct / wordCount) * 1000) / 10 : 0;
  const coverage =
    wordCount > 0
      ? Math.round((Math.min(input.wordsRecited, wordCount) / wordCount) * 1000) / 10
      : 0;
  const hardFail = accuracy < halfThreshold;
  const passed =
    input.recognized && coverage >= MINIMUM_PASS_COVERAGE && accuracy >= threshold && !hardFail;

  const reason = !input.recognized
    ? 'لم يتعرّف المحرّك على تلاوة كافية، فلا تُحتسب نتيجة.'
    : hardFail
      ? `الدقة أقل من نصف حد النجاح (${halfThreshold}٪)، فهي رسوب تلقائي.`
      : coverage < MINIMUM_PASS_COVERAGE
        ? `التغطية أقل من ${MINIMUM_PASS_COVERAGE}٪؛ يُشترط سماع أغلب كلمات المقطع.`
        : accuracy < threshold
          ? `الدقة أقل من حد النجاح (${threshold}٪).`
          : 'بلغت الدقة حد النجاح مع تغطية كافية.';

  return {
    accuracy,
    coverage,
    correct,
    incorrect,
    missing,
    repeated: Math.max(0, input.repeated ?? 0),
    uncertain,
    unsupported,
    mistakeCount,
    recognized: input.recognized,
    threshold,
    halfThreshold,
    hardFail,
    passed,
    explanation: reason,
  };
}
