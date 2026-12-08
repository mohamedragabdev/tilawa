import { memo } from 'react';
import type { AyahRecord } from '@/domain/quran';
import { toArabicDigits } from '@/domain/quran/arabic';
import {
  WORD_FEEDBACK_LABELS,
  type WordFeedback,
  type WordFeedbackState,
} from '@/domain/pronunciation';
import { cn } from '@/lib/cn';

export interface AyahHighlight {
  activeWords?: ReadonlySet<number>;
  expectedWord?: number | null;
  errorWords?: ReadonlySet<number>;
  memorized?: boolean;
  /**
   * Word feedback keyed `surah:ayah:word`. Only states produced by the active
   * analyzer are rendered; a missing entry stays unstyled.
   */
  feedback?: ReadonlyMap<string, WordFeedback>;
}

export interface AyahTextProps extends AyahHighlight {
  ayah: AyahRecord;
  showNumber?: boolean;
  className?: string;
  onWordClick?: (word: number) => void;
}

const FEEDBACK_CLASS: Record<WordFeedbackState, string> = {
  correct: 'word-span--fb-correct',
  word_error: 'word-span--fb-word-error',
  diacritic_error: 'word-span--fb-diacritic-error',
  missing: 'word-span--fb-missing',
  uncertain: 'word-span--fb-uncertain',
  pending: 'word-span--fb-pending',
};

/**
 * Renders the verified word array exactly as stored, so a word highlighted by
 * the speech engine (which uses the same reference) always maps 1:1.
 */
export const AyahText = memo(function AyahText({
  ayah,
  activeWords,
  expectedWord,
  errorWords,
  memorized,
  feedback,
  showNumber = true,
  className,
  onWordClick,
}: AyahTextProps) {
  return (
    <span className={cn('quran-text block', className)} dir="rtl" lang="ar">
      {ayah.w.map((word, index) => {
        const wordNumber = index + 1;
        const isActive = activeWords?.has(wordNumber) ?? false;
        const isExpected = expectedWord === wordNumber;
        const isError = errorWords?.has(wordNumber) ?? false;
        const entry = feedback?.get(`${ayah.s}:${ayah.a}:${wordNumber}`);
        const feedbackClass = entry ? FEEDBACK_CLASS[entry.state] : undefined;
        return (
          <span key={wordNumber}>
            <span
              className={cn(
                'word-span',
                isActive && 'word-span--active',
                isExpected && !isActive && 'word-span--expected',
                isError && 'word-span--error',
                memorized && !isActive && !isExpected && !isError && 'word-span--memorized',
                feedbackClass,
              )}
              data-word={wordNumber}
              data-feedback={entry?.state}
              title={entry ? `${WORD_FEEDBACK_LABELS[entry.state]} — ${entry.reason}` : undefined}
              aria-label={
                entry ? `${word}، ${WORD_FEEDBACK_LABELS[entry.state]}، ${entry.reason}` : undefined
              }
              onClick={onWordClick ? () => onWordClick(wordNumber) : undefined}
              role={onWordClick ? 'button' : undefined}
              tabIndex={onWordClick ? 0 : undefined}
            >
              {word}
            </span>{' '}
          </span>
        );
      })}
      {showNumber ? (
        <span className="ayah-marker" aria-label={`الآية ${ayah.a}`}>
          {toArabicDigits(ayah.a)}
        </span>
      ) : null}
    </span>
  );
});
