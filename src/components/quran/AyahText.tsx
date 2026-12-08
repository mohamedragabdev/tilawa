import { memo } from 'react';
import type { AyahRecord } from '@/domain/quran';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';

export interface AyahHighlight {
  activeWords?: ReadonlySet<number>;
  expectedWord?: number | null;
  errorWords?: ReadonlySet<number>;
  memorized?: boolean;
}

export interface AyahTextProps extends AyahHighlight {
  ayah: AyahRecord;
  showNumber?: boolean;
  className?: string;
  onWordClick?: (word: number) => void;
}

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
        return (
          <span key={wordNumber}>
            <span
              className={cn(
                'word-span',
                isActive && 'word-span--active',
                isExpected && !isActive && 'word-span--expected',
                isError && 'word-span--error',
                memorized && !isActive && !isExpected && !isError && 'word-span--memorized',
              )}
              data-word={wordNumber}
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
