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
 *
 * Scoring versions
 * ----------------
 * Version 1 counted `wordCount - mistakes` from raw checker events. Version 2
 * added the documented pass rule and unsupported/uncertain counts. Version 3
 * (this file) evaluates a deterministic per-word alignment. When the caller
 * supplies `alignment`, the aligned counts are authoritative and the legacy
 * event-counting path is not used. Historical records keep their own
 * `scoringVersion` and are never re-scored.
 */

export const MEMORIZATION_SCORING_VERSION = 3;

export const MINIMUM_PASS_COVERAGE = 80;

export interface EvaluationMistake {
  errorClass: MistakeClass;
  state: MistakeState;
}

/**
 * A serialisable summary of the per-word alignment. One expected word occupies
 * exactly one bucket, so an incremental event can never be counted twice.
 *
 * Accuracy = correct / (correct + incorrect + missing + extra), in percent.
 * Coverage = (correct + incorrect + missing) / expectedCount, in percent.
 * Uncertain words are neither correct nor an error: they lower coverage so a
 * recitation full of unverifiable words cannot pass on an empty denominator.
 * `reached` is informational (`expected - pending`).
 */
export interface EvaluationAlignment {
  expectedCount: number;
  correct: number;
  incorrect: number;
  missing: number;
  uncertain: number;
  pending: number;
  extra: number;
  unsupported: number;
  reached: number;
  repeated: number;
  accuracy: number;
  coverage: number;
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
  /**
   * Deterministic word alignment. When present it supersedes the legacy
   * event-counting fields above.
   */
  alignment?: EvaluationAlignment;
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
  extra: number;
  mistakeCount: number;
  recognized: boolean;
  threshold: number;
  halfThreshold: number;
  hardFail: boolean;
  passed: boolean;
  explanation: string;
  scoringVersion: number;
}

const clampPercent = (value: number): number =>
  Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;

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

function explanationFor(input: {
  recognized: boolean;
  hardFail: boolean;
  halfThreshold: number;
  coverage: number;
  accuracy: number;
  threshold: number;
}): string {
  if (!input.recognized) return 'لم يتعرّف المحرّك على تلاوة كافية، فلا تُحتسب نتيجة.';
  if (input.hardFail) {
    return `الدقة أقل من نصف حد النجاح (${input.halfThreshold}٪)، فهي رسوب تلقائي.`;
  }
  if (input.coverage < MINIMUM_PASS_COVERAGE) {
    return `التغطية أقل من ${MINIMUM_PASS_COVERAGE}٪؛ يُشترط سماع أغلب كلمات المقطع.`;
  }
  if (input.accuracy < input.threshold) return `الدقة أقل من حد النجاح (${input.threshold}٪).`;
  return 'بلغت الدقة حد النجاح مع تغطية كافية.';
}

export function evaluateMemorizationTest(
  input: MemorizationEvaluationInput,
): MemorizationEvaluation {
  const threshold = Math.max(0, Math.min(100, input.threshold));
  const halfThreshold = Math.round((threshold / 2) * 10) / 10;

  let correct: number;
  let incorrect: number;
  let missing: number;
  let uncertain: number;
  let unsupported: number;
  let extra: number;
  let repeated: number;
  let accuracy: number;
  let coverage: number;

  if (input.alignment) {
    const aligned = input.alignment;
    correct = Math.max(0, aligned.correct);
    incorrect = Math.max(0, aligned.incorrect);
    missing = Math.max(0, aligned.missing);
    uncertain = Math.max(0, aligned.uncertain);
    unsupported = Math.max(0, aligned.unsupported);
    extra = Math.max(0, aligned.extra);
    repeated = Math.max(0, aligned.repeated);
    accuracy = clampPercent(aligned.accuracy);
    coverage = clampPercent(aligned.coverage);
  } else {
    const wordCount = Math.max(0, input.wordCount);
    incorrect = 0;
    missing = 0;
    uncertain = 0;
    unsupported = input.unsupported ?? 0;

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
    correct = Math.max(0, wordCount - mistakeCount);
    accuracy = wordCount > 0 ? Math.round((correct / wordCount) * 1000) / 10 : 0;
    coverage =
      wordCount > 0
        ? Math.round((Math.min(input.wordsRecited, wordCount) / wordCount) * 1000) / 10
        : 0;
    extra = 0;
    repeated = Math.max(0, input.repeated ?? 0);
  }

  const hardFail = accuracy < halfThreshold;
  const passed =
    input.recognized && coverage >= MINIMUM_PASS_COVERAGE && accuracy >= threshold && !hardFail;

  return {
    accuracy,
    coverage,
    correct,
    incorrect,
    missing,
    repeated,
    uncertain,
    unsupported,
    extra,
    mistakeCount: incorrect + missing,
    recognized: input.recognized,
    threshold,
    halfThreshold,
    hardFail,
    passed,
    explanation: explanationFor({
      recognized: input.recognized,
      hardFail,
      halfThreshold,
      coverage,
      accuracy,
      threshold,
    }),
    scoringVersion: MEMORIZATION_SCORING_VERSION,
  };
}
