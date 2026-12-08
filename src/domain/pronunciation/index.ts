/**
 * Word-level pronunciation feedback.
 *
 * The engine is the only source of truth. Nothing here invents a green or a
 * yellow: a word is `correct` only when the tracker reported it `locked` with
 * enough confidence and no later confirmed/uncertain signal, and `uncertain`
 * only when the engine itself reported uncertainty.
 *
 * `diacritic_error` exists because the UI and the persistence model must be able
 * to represent a future analyzer. The current Tilawa engine (2.1.0) does not
 * grade diacritics or tajweed, so `TILAWA_ENGINE_ANALYZER` declares that
 * capability false and never emits it.
 */

export type WordFeedbackState =
  'correct' | 'word_error' | 'diacritic_error' | 'missing' | 'uncertain' | 'pending';

export interface WordFeedback {
  state: WordFeedbackState;
  /** Short Arabic explanation shown next to the word and to screen readers. */
  reason: string;
  confidence: number | null;
  /** True only for a state the active analyzer can actually verify. */
  verified: boolean;
  source: 'engine' | 'analyzer';
}

export interface PronunciationCapabilities {
  provider: string;
  supportsWordErrors: boolean;
  supportsDiacriticErrors: boolean;
  supportsUncertainty: boolean;
}

export interface EngineObservation {
  surah: number;
  ayah: number;
  word: number;
  confidence: number;
  tracker: 'acquiring' | 'locked' | 'ambiguous' | 'lost';
}

export interface EngineMistakeSignal {
  surah: number;
  ayah: number;
  word: number;
  errorClass: string;
  state: 'suspected' | 'confirmed' | 'resolved' | 'uncertain';
  confidence: number;
}

export interface PronunciationAnalyzeInput {
  observations: readonly EngineObservation[];
  mistakes: readonly EngineMistakeSignal[];
  /** A word heard with less confidence than this is never marked correct. */
  minConfidence: number;
}

export interface PronunciationAnalyzer {
  readonly capabilities: PronunciationCapabilities;
  analyze(input: PronunciationAnalyzeInput): Map<string, WordFeedback>;
}

export function wordKey(surah: number, ayah: number, word: number): string {
  return `${surah}:${ayah}:${word}`;
}

const MEMORIZATION_ERRORS = new Set([
  'wrong_word',
  'added_word',
  'omitted_word',
  'skipped_passage',
]);
const PRONUNCIATION_ERRORS = new Set([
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

export const WORD_FEEDBACK_LABELS: Record<WordFeedbackState, string> = {
  correct: 'صحيحة',
  word_error: 'خطأ في الكلمة',
  diacritic_error: 'خطأ تشكيل',
  missing: 'كلمة مفقودة',
  uncertain: 'غير مؤكدة',
  pending: 'لم تُسمع بعد',
};

export const WORD_FEEDBACK_DESCRIPTIONS: Record<WordFeedbackState, string> = {
  correct: 'سُمعت الكلمة وطابقت الموضع المتوقع بثقة كافية.',
  word_error: 'أشار المحرّك إلى خطأ مؤكد في هذه الكلمة.',
  diacritic_error: 'أشار محلّل التشكيل إلى خطأ في الحركات. غير مدعوم في المحرّك الحالي.',
  missing: 'لم تُسمع الكلمة أو تُجاوز موضعها.',
  uncertain: 'الإشارة الصوتية غير واضحة، ولا تُحتسب خطأً مؤكدًا.',
  pending: 'لم يصدر عن المحرّك حكم لهذه الكلمة بعد.',
};

function fromMistake(signal: EngineMistakeSignal): WordFeedback | null {
  if (signal.state === 'suspected' || signal.state === 'resolved') return null;
  if (signal.state === 'uncertain') {
    return {
      state: 'uncertain',
      reason: WORD_FEEDBACK_DESCRIPTIONS.uncertain,
      confidence: signal.confidence,
      verified: false,
      source: 'engine',
    };
  }
  if (MEMORIZATION_ERRORS.has(signal.errorClass)) {
    const missing = signal.errorClass === 'omitted_word' || signal.errorClass === 'skipped_passage';
    return {
      state: missing ? 'missing' : 'word_error',
      reason: WORD_FEEDBACK_DESCRIPTIONS[missing ? 'missing' : 'word_error'],
      confidence: signal.confidence,
      verified: true,
      source: 'engine',
    };
  }
  if (PRONUNCIATION_ERRORS.has(signal.errorClass)) {
    // The 2.1.0 engine does not emit these, but a future analyzer may. Until an
    // analyzer declares the capability, the signal remains explicitly uncertain.
    return {
      state: 'uncertain',
      reason: 'تصنيف صوتي غير مدعوم في المحرّك الحالي، فلا يُعدّ خطأً مؤكدًا.',
      confidence: signal.confidence,
      verified: false,
      source: 'engine',
    };
  }
  return null;
}

export const TILAWA_ENGINE_ANALYZER: PronunciationAnalyzer = {
  capabilities: {
    provider: '@tilawa/core 2.1.0',
    supportsWordErrors: true,
    supportsDiacriticErrors: false,
    supportsUncertainty: true,
  },
  analyze({ observations, mistakes, minConfidence }) {
    const result = new Map<string, WordFeedback>();

    for (const observation of observations) {
      const key = wordKey(observation.surah, observation.ayah, observation.word);
      if (observation.tracker === 'locked' && observation.confidence >= minConfidence) {
        result.set(key, {
          state: 'correct',
          reason: WORD_FEEDBACK_DESCRIPTIONS.correct,
          confidence: observation.confidence,
          verified: true,
          source: 'engine',
        });
      } else if (observation.tracker === 'ambiguous' || observation.tracker === 'lost') {
        result.set(key, {
          state: 'uncertain',
          reason: WORD_FEEDBACK_DESCRIPTIONS.uncertain,
          confidence: observation.confidence,
          verified: false,
          source: 'engine',
        });
      }
    }

    for (const mistake of mistakes) {
      const feedback = fromMistake(mistake);
      if (!feedback) continue;
      const key = wordKey(mistake.surah, mistake.ayah, mistake.word);
      const previous = result.get(key);

      if (!previous) {
        result.set(key, feedback);
        continue;
      }
      if (feedback.state === 'uncertain') {
        // Uncertainty may replace an optimistic green (or another uncertain
        // reading), but it must never downgrade a confirmed verdict.
        if (previous.state === 'correct' || previous.state === 'uncertain') {
          result.set(key, feedback);
        }
        continue;
      }
      // A confirmed word/missing verdict always wins.
      result.set(key, feedback);
    }

    return result;
  },
};
