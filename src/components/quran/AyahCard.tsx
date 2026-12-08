import { Link } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Mic, GraduationCap } from 'lucide-react';
import type { AyahRecord } from '@/domain/quran';
import { cn } from '@/lib/cn';
import { AyahText, type AyahHighlight } from './AyahText';

export function AyahCard({
  ayah,
  surahName,
  bookmarked,
  onToggleBookmark,
  highlight,
  className,
  showActions = true,
}: {
  ayah: AyahRecord;
  surahName: string;
  bookmarked: boolean;
  onToggleBookmark?: (ayah: AyahRecord) => void;
  highlight?: AyahHighlight;
  className?: string;
  showActions?: boolean;
}) {
  return (
    <article
      id={`ayah-${ayah.s}-${ayah.a}`}
      className={cn(
        'group scroll-mt-24 rounded-card border border-transparent px-3 py-3 transition-colors hover:border-line hover:bg-surface/70',
        className,
      )}
      aria-label={`الآية ${ayah.a} من سورة ${surahName}`}
    >
      <AyahText ayah={ayah} {...highlight} />
      {showActions ? (
        <div className="mt-2 flex flex-wrap items-center gap-1 text-muted opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <span className="text-[0.68rem] text-muted">
            {surahName} · الآية {ayah.a}
          </span>
          <span className="mx-1 text-line-strong">·</span>
          <button
            type="button"
            onClick={() => onToggleBookmark?.(ayah)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-canvas hover:text-ink"
            aria-pressed={bookmarked}
            aria-label={bookmarked ? 'إزالة العلامة' : 'إضافة علامة'}
          >
            {bookmarked ? (
              <BookmarkCheck className="size-3.5 text-gold" />
            ) : (
              <Bookmark className="size-3.5" />
            )}
            {bookmarked ? 'محفوظة' : 'علامة'}
          </button>
          <Link
            to={`/live?surah=${ayah.s}&ayah=${ayah.a}`}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-canvas hover:text-ink"
          >
            <Mic className="size-3.5" />
            تلاوة
          </Link>
          <Link
            to={`/test?surah=${ayah.s}&from=${ayah.a}&to=${ayah.a}`}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-canvas hover:text-ink"
          >
            <GraduationCap className="size-3.5" />
            تسميع
          </Link>
        </div>
      ) : null}
    </article>
  );
}
