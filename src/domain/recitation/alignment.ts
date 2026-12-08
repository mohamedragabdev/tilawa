/**
 * Deterministic word alignment between the expected Quran words of a passage
 * and what the Tilawa engine actually heard.
 *
 * Why this exists
 * ---------------
 * `@tilawa/core@2.1.0` reports a `position` event whose `span` covers *every*
 * word of the tracker's current run, and a `checker` event only for one
 * mistaken word. Painting the whole span green (the previous behaviour) marked
 * words the reciter skipped, and an accuracy of `wordCount - mistakes` counted
 * those skipped words as correct. This module never trusts a span: it uses the
 * single `observed[0].word` of each locked position event as the sequence of
 * words the engine actually reached, infers the words skipped between two
 * reached positions, and applies the engine's checker verdicts on top.
 *
 * The rules are deliberately conservative:
 *
 * - `correct` (green) requires a `locked` observation at or above the
 *   configured confidence floor and no confirmed/uncertain verdict on that word.
 * - `word_error` (red) requires a confirmed checker `wrong_word` at that word.
 * - `missing` (red dashed) requires a confirmed `omitted_word` /
 *   `skipped_passage`, or an interior gap between two reached words.
 * - `uncertain` (neutral) is an ambiguous/lost/low-confidence observation or a
 *   checker `uncertain`; it is never reported as a confirmed mistake.
 * - `pending` (no underline) means the attempt never reached the word.
 * - `added_word` increases the accuracy denominator; it never deletes an
 *   expected word.
 *
 * Scoring (documented, version 3):
 * - `coverage = (correct + incorrect + missing) / expected`. Only words the
 *   engine could actually judge count as covered, so mass uncertainty cannot
 *   masquerade as a complete recitation.
 * - `accuracy = correct / (correct + incorrect + missing + extra)`. Pending
 *   words are not errors (they are caught by the coverage gate), while missing,
 *   incorrect and extra words all lower the score. Uncertain words sit in
 *   neither numerator nor denominator: they are never counted correct, and they
 *   lower coverage instead of silently disappearing.
 * - `reached = expected - pending` is informational (words the attempt got to).
 * A word counts once, no matter how many incremental events mention it.
 *
 * The engine does not expose phoneme-level vowel information to the app, so
 * diacritics remain explicitly unsupported and are never inferred from text.
 */

import {
  WORD_FEEDBACK_DESCRIPTIONS,
  wordKey,
  type WordFeedback,
  type WordFeedbackState,
} from '@/domain/pronunciation';

export interface ExpectedWord {
  surah: number;
  ayah: number;
  word: number;
}

export type AlignmentTrackerState = 'acquiring' | 'locked' | 'ambiguous' | 'lost';

export interface AlignmentObservation {
  /** The single most recently reached word (`observed[0].word`). */
  word: ExpectedWord;
  tracker: AlignmentTrackerState;
  confidence: number;
}

export interface AlignmentMistake {
  /** Stable checker event id, used to deduplicate incremental re-emissions. */
  id: string;
  word: ExpectedWord;
  errorClass: string;
  state: 'confirmed' | 'uncertain' | 'resolved';
  confidence: number;
}

export interface RecitationAlignmentInput {
  expected: readonly ExpectedWord[];
  /** Position events in arrival order. Repeats of the same word are allowed. */
  observations: readonly AlignmentObservation[];
  /** Final state per checker id. `suspected` and `resolved` must be excluded upstream. */
  mistakes: readonly AlignmentMistake[];
  /** Minimum confidence for a locked word to be called correct. */
  minConfidence: number;
}

export interface AlignedWord {
  ref: ExpectedWord;
  index: number;
  state: WordFeedbackState;
  reason: string;
  confidence: number | null;
  /** True only when the engine actually verified this state. */
  verified: boolean;
  /** True when a locked observation reached this word. */
  heard: boolean;
}

export interface RecitationAlignment {
  words: AlignedWord[];
  expectedCount: number;
  /** Distinct expected words reached by a locked observation. */
  heard: number;
  /** Expected words the attempt reached (heard, missing or uncertain). */
  reached: number;
  correct: number;
  incorrect: number;
  missing: number;
  uncertain: number;
  pending: number;
  /** Confirmed added words, counted once per checker id. */
  extra: number;
  /** Confirmed pronunciation classes the engine cannot verify. */
  unsupported: number;
  /** Informational backward jumps in the tracker; never a score penalty. */
  repeated: number;
  accuracy: number;
  coverage: number;
  denominator: number;
  minConfidence: number;
  feedback: Map<string, WordFeedback>;
}

const MEMORIZATION_CLASSES = new Set([
  'wrong_word',
  'omitted_word',
  'added_word',
  'skipped_passage',
]);

const PRONUNCIATION_CLASSES = new Set([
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

const RANK: Record<WordFeedbackState, number> = {
  pending: 0,
  correct: 1,
  uncertain: 2,
  missing: 3,
  word_error: 4,
  diacritic_error: 4,
};

const LOW_CONFIDENCE_REASON = 'ثقة المحرّك في هذه الكلمة أقل من الحد، فلا تُعدّ صحيحة مؤكدة.';
const GAP_REASON = 'تجاوز التتبّع هذه الكلمة بين كلمتين مسموعتين.';
const UNSUPPORTED_REASON = 'تصنيف صوتي لا يستطيع محرّك تلاوة الحالي التحقق منه، فلا يُعدّ خطأً مؤكدًا.';

type CellSource = 'observation' | 'gap' | 'checker' | 'mistake';

interface Cell {
  state: WordFeedbackState;
  source: CellSource;
  reason: string;
  /** Confidence of the verdict currently held. */
  confidence: number | null;
  /** Best locked-observation confidence seen for this word. */
  bestConfidence: number | null;
  heard: boolean;
}

function pendingCell(): Cell {
  return {
    state: 'pending',
    source: 'observation',
    reason: WORD_FEEDBACK_DESCRIPTIONS.pending,
    confidence: null,
    bestConfidence: null,
    heard: false,
  };
}

/**
 * Every index written into `cells` comes from the position map built from the
 * expected words, so it is always in range. This helper narrows the type without
 * disabling `noUncheckedIndexedAccess` for the whole module.
 */
function cellAt(cells: readonly Cell[], index: number): Cell {
  const cell = cells[index];
  if (!cell) throw new Error(`alignment: word index ${String(index)} is out of range`);
  return cell;
}

/** Collapses repeated position events into one observation per word, best state wins. */
export function latestObservations(
  observations: readonly AlignmentObservation[],
): Map<string, AlignmentObservation> {
  const result = new Map<string, AlignmentObservation>();
  for (const observation of observations) {
    const key = wordKey(observation.word.surah, observation.word.ayah, observation.word.word);
    const previous = result.get(key);
    if (!previous) {
      result.set(key, observation);
      continue;
    }
    const rank = (tracker: AlignmentTrackerState) =>
      tracker === 'locked' ? 2 : tracker === 'ambiguous' ? 1 : 0;
    if (
      rank(observation.tracker) > rank(previous.tracker) ||
      (rank(observation.tracker) === rank(previous.tracker) &&
        observation.confidence > previous.confidence)
    ) {
      result.set(key, observation);
    }
  }
  return result;
}

/**
 * Counts backward jumps between locked observations. The engine re-aligns
 * backward during misfit holds, so this value is shown as information and is
 * never used as a score penalty.
 */
export function countRepeats(observations: readonly AlignmentObservation[]): number {
  const seen = new Map<string, number>();
  let previous: number | null = null;
  let repeats = 0;
  for (const observation of observations) {
    if (observation.tracker !== 'locked') continue;
    const key = wordKey(observation.word.surah, observation.word.ayah, observation.word.word);
    let order = seen.get(key);
    if (order === undefined) {
      order = seen.size;
      seen.set(key, order);
    }
    if (previous !== null && order < previous) repeats += 1;
    previous = order;
  }
  return repeats;
}

export function alignRecitation(input: RecitationAlignmentInput): RecitationAlignment {
  const minConfidence = Math.max(0, Math.min(1, input.minConfidence));
  const expected = input.expected;
  const position = new Map<string, number>();
  const ayahKeys = new Set<string>();
  const cells = expected.map(() => pendingCell());

  expected.forEach((word, index) => {
    position.set(wordKey(word.surah, word.ayah, word.word), index);
    ayahKeys.add(`${word.surah}:${word.ayah}`);
  });

  let cursor = -1;
  let previousLocked: number | null = null;
  let repeated = 0;
  const heard = new Set<number>();

  const markGap = (to: number) => {
    for (let skipped = Math.max(cursor + 1, 0); skipped < to; skipped += 1) {
      const cell = cellAt(cells, skipped);
      if (cell.source === 'checker' || cell.source === 'mistake') continue;
      if (cell.state === 'correct') continue;
      // An explicit ambiguous/lost observation is not evidence of absence; keep it
      // uncertain rather than converting the engine's own uncertainty into a
      // confirmed-looking gap.
      if (cell.state === 'uncertain') continue;
      cell.state = 'missing';
      cell.source = 'gap';
      cell.reason = GAP_REASON;
      cell.confidence = null;
    }
  };

  for (const observation of input.observations) {
    if (!ayahKeys.has(`${observation.word.surah}:${observation.word.ayah}`)) continue;
    const index = position.get(
      wordKey(observation.word.surah, observation.word.ayah, observation.word.word),
    );
    if (index === undefined) continue;

    if (observation.tracker !== 'locked') {
      if (observation.tracker !== 'ambiguous' && observation.tracker !== 'lost') continue;
      const cell = cellAt(cells, index);
      if (cell.source === 'checker' || cell.source === 'mistake') continue;
      if (cell.state === 'correct') continue;
      if (cell.state === 'missing' && cell.source !== 'gap') continue;
      cell.state = 'uncertain';
      cell.source = 'observation';
      cell.reason = WORD_FEEDBACK_DESCRIPTIONS.uncertain;
      cell.confidence = observation.confidence;
      continue;
    }

    if (index > cursor) markGap(index);
    if (index < cursor && previousLocked !== null && index < previousLocked) repeated += 1;
    cursor = Math.max(cursor, index);
    previousLocked = index;
    heard.add(index);

    const cell = cellAt(cells, index);
    cell.heard = true;
    if (cell.source === 'checker' || cell.source === 'mistake') continue;

    const bestConfidence = Math.max(observation.confidence, cell.bestConfidence ?? 0);
    const verified = bestConfidence >= minConfidence;
    cell.state = verified ? 'correct' : 'uncertain';
    cell.source = 'observation';
    cell.reason = verified ? WORD_FEEDBACK_DESCRIPTIONS.correct : LOW_CONFIDENCE_REASON;
    cell.confidence = observation.confidence;
    cell.bestConfidence = bestConfidence;
  }

  let extra = 0;
  let unsupported = 0;
  const extraIds = new Set<string>();

  for (const mistake of input.mistakes) {
    if (mistake.state === 'resolved') continue;
    const index = position.get(wordKey(mistake.word.surah, mistake.word.ayah, mistake.word.word));

    if (mistake.state === 'uncertain') {
      if (index === undefined) continue;
      const cell = cellAt(cells, index);
      if (RANK[cell.state] >= RANK.missing) continue;
      cell.state = 'uncertain';
      cell.source = 'checker';
      cell.reason = WORD_FEEDBACK_DESCRIPTIONS.uncertain;
      cell.confidence = mistake.confidence;
      continue;
    }

    if (
      !MEMORIZATION_CLASSES.has(mistake.errorClass) &&
      !PRONUNCIATION_CLASSES.has(mistake.errorClass)
    ) {
      continue;
    }

    if (mistake.errorClass === 'added_word') {
      if (extraIds.has(mistake.id)) continue;
      extraIds.add(mistake.id);
      extra += 1;
      continue;
    }

    if (index === undefined) continue;
    const cell = cellAt(cells, index);

    if (PRONUNCIATION_CLASSES.has(mistake.errorClass)) {
      unsupported += 1;
      if (RANK[cell.state] >= RANK.missing) continue;
      cell.state = 'uncertain';
      cell.source = 'mistake';
      cell.reason = UNSUPPORTED_REASON;
      cell.confidence = mistake.confidence;
      continue;
    }

    if (mistake.errorClass === 'wrong_word') {
      cell.state = 'word_error';
      cell.source = 'checker';
      cell.reason = WORD_FEEDBACK_DESCRIPTIONS.word_error;
      cell.confidence = mistake.confidence;
      continue;
    }

    // `omitted_word` and `skipped_passage`. A confirmed wrong-word verdict on
    // the same word is more specific and stays.
    if (cell.state === 'word_error' && cell.source === 'checker') continue;
    cell.state = 'missing';
    cell.source = 'checker';
    cell.reason =
      mistake.errorClass === 'skipped_passage'
        ? 'أكّد المحرّك تجاوز مقطع يشمل هذه الكلمة.'
        : WORD_FEEDBACK_DESCRIPTIONS.missing;
    cell.confidence = mistake.confidence;
  }

  const words: AlignedWord[] = expected.map((ref, index) => {
    const cell = cellAt(cells, index);
    const verified =
      cell.state === 'correct'
        ? (cell.bestConfidence ?? 0) >= minConfidence
        : (cell.state === 'word_error' || cell.state === 'missing') && cell.source === 'checker';
    return {
      ref,
      index,
      state: cell.state,
      reason: cell.reason,
      confidence: cell.confidence,
      verified,
      heard: heard.has(index),
    };
  });

  let correct = 0;
  let incorrect = 0;
  let missing = 0;
  let uncertain = 0;
  let pending = 0;
  for (const word of words) {
    if (word.state === 'correct') correct += 1;
    else if (word.state === 'word_error' || word.state === 'diacritic_error') incorrect += 1;
    else if (word.state === 'missing') missing += 1;
    else if (word.state === 'uncertain') uncertain += 1;
    else pending += 1;
  }

  const expectedCount = expected.length;
  const reached = expectedCount - pending;
  const denominator = correct + incorrect + missing + extra;
  const accuracy = denominator > 0 ? Math.round((correct / denominator) * 1000) / 10 : 0;
  const judged = correct + incorrect + missing;
  const coverage = expectedCount > 0 ? Math.round((judged / expectedCount) * 1000) / 10 : 0;

  const feedback = new Map<string, WordFeedback>();
  for (const word of words) {
    if (word.state === 'pending') continue;
    feedback.set(wordKey(word.ref.surah, word.ref.ayah, word.ref.word), {
      state: word.state,
      reason: word.reason,
      confidence: word.confidence,
      verified: word.verified,
      source: 'engine',
    });
  }

  return {
    words,
    expectedCount,
    heard: heard.size,
    reached,
    correct,
    incorrect,
    missing,
    uncertain,
    pending,
    extra,
    unsupported,
    repeated,
    accuracy,
    coverage,
    denominator,
    minConfidence,
    feedback,
  };
}
