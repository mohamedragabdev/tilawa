import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bookmark, ChevronLeft, ChevronRight, Loader2, RefreshCw } from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { Button } from '@/components/ui/Button';
import { toArabicDigits } from '@/domain/quran/arabic';
import {
  getMushafPage,
  type MushafLineEntry,
  type MushafPageLayout,
} from '@/infrastructure/quran/mushaf-layout';
import { listBookmarks } from '@/infrastructure/db/repositories/bookmarks-repository';
import { cn } from '@/lib/cn';

const PAGE_COUNT = 604;
const DIRECTION_KEY = 'tilawa:mushaf-direction';

type TurnDirection = 'next' | 'prev';

function readDirection(): TurnDirection | null {
  try {
    const value = sessionStorage.getItem(DIRECTION_KEY);
    sessionStorage.removeItem(DIRECTION_KEY);
    return value === 'next' || value === 'prev' ? value : null;
  } catch {
    return null;
  }
}

function storeDirection(direction: TurnDirection): void {
  try {
    sessionStorage.setItem(DIRECTION_KEY, direction);
  } catch {
    // Non-essential: the page still navigates without animation state.
  }
}

export function MushafPageView({ page }: { page: number }) {
  const qi = useQuran();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [layout, setLayout] = useState<MushafPageLayout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [direction, setDirection] = useState<TurnDirection | null>(() => readDirection());
  const touchStart = useRef<number | null>(null);
  const linesRef = useRef<HTMLDivElement | null>(null);
  const bookmarks = useLiveQuery(() => listBookmarks(), []);
  const bookmarkedKeys = useMemo(
    () => new Set((bookmarks ?? []).map((bookmark) => `${bookmark.surah}:${bookmark.ayah}`)),
    [bookmarks],
  );

  useEffect(() => {
    let active = true;
    getMushafPage(page)
      .then((result) => {
        if (active) setLayout(result);
      })
      .catch(() => {
        if (active) setError('تعذّر تحميل تخطيط صفحة المصحف.');
      });
    return () => {
      active = false;
    };
  }, [page]);

  const go = useCallback(
    (target: number) => {
      if (target < 1 || target > PAGE_COUNT) return;
      storeDirection(target > page ? 'next' : 'prev');
      setDirection(target > page ? 'next' : 'prev');
      void navigate(`/read/mushaf/${target}`);
    },
    [navigate, page],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === 'ArrowLeft') go(page + 1);
      if (event.key === 'ArrowRight') go(page - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, page]);

  const meta = useMemo(() => {
    if (!layout) return null;
    const surahs = new Set<number>();
    for (const run of layout.lines.flat()) surahs.add(run[0]);
    for (const special of Object.values(layout.specials)) surahs.add(special.surah);
    const first = layout.lines.flat()[0];
    const ayah = first ? qi.getAyah(first[0], first[1]) : null;
    return {
      juz: ayah?.j ?? 1,
      hizb: ayah?.h ?? 1,
      surahs: Array.from(surahs),
    };
  }, [layout, qi]);

  /**
   * The verified break data puts a partial page's blank rows first (pages 1, 2
   * and 187): the content would sit at the bottom with a huge empty top. A
   * printed mushaf starts the content at the top and leaves the blanks at the
   * bottom, so leading blank rows are rotated to the end for rendering only.
   * The data itself is untouched.
   */
  const rows = useMemo(() => {
    if (!layout) return [];
    const all = layout.lines.map((line, index) => ({
      index,
      line,
      special: layout.specials[index + 1],
    }));
    const firstContent = all.findIndex((row) => row.line.length > 0 || row.special);
    if (firstContent <= 0) return all;
    return [...all.slice(firstContent), ...all.slice(0, firstContent)];
  }, [layout]);

  const targetAyah = Number.parseInt(searchParams.get('ayah') ?? '', 10);
  useEffect(() => {
    if (!layout || !Number.isFinite(targetAyah) || targetAyah <= 0) return;
    const match = layout.lines.flat().find((run) => run[1] === targetAyah);
    if (!match) return;
    const element = document.getElementById(`mushaf-ayah-${match[0]}-${match[1]}`);
    if (element) {
      window.setTimeout(() => element.scrollIntoView({ block: 'center' }), 80);
    }
  }, [layout, targetAyah]);

  /**
   * A printed mushaf justifies nearly every line, but the final line of a surah
   * is centred. The break data does not label those lines, so they are detected
   * from the rendered width: a line whose words cover less than ~62% of the
   * column would otherwise be stretched into visibly wrong gaps. This only
   * changes spacing, never the font size or the line breaks.
   */
  useEffect(() => {
    if (!layout) return;
    let frame = 0;
    const fit = () => {
      const container = linesRef.current;
      if (!container) return;
      for (const line of Array.from(container.querySelectorAll('.mushaf-line--words'))) {
        if (!(line instanceof HTMLElement)) continue;
        const available = line.clientWidth;
        if (available <= 0) continue;
        // The fragments lay out no box (`display: contents`), so measure the
        // rendered flex items — words, rosettes, bookmark icons — plus the
        // minimum word gaps between them.
        const items = line.querySelectorAll('.mushaf-word, .ayah-marker, .mushaf-bookmark');
        let natural = 0;
        items.forEach((item) => {
          natural += item.getBoundingClientRect().width;
        });
        if (items.length > 1) {
          const gap = Number.parseFloat(getComputedStyle(line).columnGap) || 0;
          natural += gap * (items.length - 1);
        }
        line.classList.toggle(
          'mushaf-line--centered',
          natural > 0 && natural / available < 0.62,
        );
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };
    schedule();
    window.addEventListener('resize', schedule);
    void document.fonts.ready.then(schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
    };
  }, [layout, page]);

  /**
   * Flattens the verified run list into ayah fragments. The fragments lay out
   * no box (`display: contents` in CSS), so each word and its ayah rosette
   * become direct flex items of the line and justification spreads evenly
   * across every word gap. The line break comes from `mushaf-layout.json`,
   * never from CSS wrapping.
   */
  const renderLineFragments = (line: MushafLineEntry[]): ReactNode[] => {
    const nodes: ReactNode[] = [];
    for (const run of line) {
      const [surah, ayahNumber, fromWord, toWord] = run;
      const ayah = qi.getAyah(surah, ayahNumber);
      if (!ayah) continue;
      const words = ayah.w.slice(fromWord - 1, toWord);
      const bookmarked = bookmarkedKeys.has(`${surah}:${ayahNumber}`);
      const endsAyah = toWord === ayah.w.length;
      nodes.push(
        <span
          key={`${surah}:${ayahNumber}:${fromWord}`}
          className={cn('mushaf-fragment', bookmarked && 'mushaf-fragment--bookmarked')}
          id={fromWord === 1 ? `mushaf-ayah-${surah}-${ayahNumber}` : undefined}
          data-ayah={`${surah}:${ayahNumber}`}
          data-bookmarked={bookmarked ? 'true' : undefined}
        >
          {words.map((word, index) => (
            <span
              key={index}
              className={cn('mushaf-word', bookmarked && 'mushaf-word--bookmarked')}
            >
              {word}
            </span>
          ))}
          {endsAyah && bookmarked ? (
            <Bookmark
              className="mushaf-bookmark"
              aria-label="آية محفوظة في العلامات"
              role="img"
            />
          ) : null}
          {endsAyah ? (
            <span className="ayah-marker" aria-label={`الآية ${ayahNumber}`}>
              {toArabicDigits(ayahNumber)}
            </span>
          ) : null}
        </span>,
      );
    }
    return nodes;
  };

  if (error) {
    return (
      <div className="rounded-card border border-danger/30 bg-danger-soft p-6 text-center">
        <p className="text-sm text-danger">{error}</p>
        <Button className="mt-3" onClick={() => setError(null)}>
          <RefreshCw className="size-4" /> إعادة المحاولة
        </Button>
      </div>
    );
  }

  if (!layout) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="size-5 animate-spin" /> جارٍ تجهيز صفحة المصحف…
      </div>
    );
  }

  const basmalah = qi.getAyah(1, 1)?.w.join(' ') ?? '';
  const pageAyahKeys = new Set(layout.lines.flat().map((run) => `${run[0]}:${run[1]}`));
  const pageBookmarkCount = Array.from(bookmarkedKeys).filter((key) =>
    pageAyahKeys.has(key),
  ).length;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => go(page - 1)}
          disabled={page <= 1}
          aria-label="الصفحة السابقة"
        >
          <ChevronRight className="size-4" /> السابقة
        </Button>
        <p className="flex items-center gap-2 text-xs text-muted" aria-live="polite">
          <span>
            صفحة {toArabicDigits(page)} من {toArabicDigits(PAGE_COUNT)}
            {meta ? ` · الجزء ${toArabicDigits(meta.juz)}` : ''}
          </span>
          {pageBookmarkCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-gold">
              <Bookmark className="size-3" /> {toArabicDigits(pageBookmarkCount)}
            </span>
          ) : null}
        </p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => go(page + 1)}
          disabled={page >= PAGE_COUNT}
          aria-label="الصفحة التالية"
        >
          التالية <ChevronLeft className="size-4" />
        </Button>
      </div>

      <div
        className={cn(
          'mushaf-frame relative select-none',
          direction && `mushaf-turn mushaf-turn--${direction}`,
        )}
        dir="rtl"
        onTouchStart={(event) => {
          touchStart.current = event.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(event) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (start === null) return;
          const end = event.changedTouches[0]?.clientX ?? start;
          const delta = end - start;
          if (Math.abs(delta) < 60) return;
          if (delta < 0) go(page + 1);
          else go(page - 1);
        }}
      >
        <div className="mushaf-page">
          <div className="mushaf-page__frame">
            <div className="mushaf-page__header">
              <span>الجزء {toArabicDigits(meta?.juz ?? 1)}</span>
              <span className="mushaf-page__surahs">
                {(meta?.surahs ?? []).map((id) => qi.getSurahName(id)).join(' · ')}
              </span>
              <span>الحزب {toArabicDigits(meta?.hizb ?? 1)}</span>
            </div>

            <div ref={linesRef} className="mushaf-lines quran-text quran-text--mushaf">
              {rows.map((row) => {
                const special = row.special;
                const line = row.line;
                if (special?.kind === 'surah') {
                  const name = qi.getSurahName(special.surah);
                  return (
                    <div
                      key={row.index}
                      className="mushaf-line mushaf-line--special"
                      role="separator"
                      aria-label={`سورة ${name}`}
                    >
                      <span className="mushaf-surah-band">
                        <span className="mushaf-surah-band__ornament" aria-hidden>
                          ۞
                        </span>
                        <span className="mushaf-surah-band__text">سورة {name}</span>
                        <span className="mushaf-surah-band__ornament" aria-hidden>
                          ۞
                        </span>
                      </span>
                    </div>
                  );
                }
                if (special?.kind === 'basmalah') {
                  return (
                    <div key={row.index} className="mushaf-line mushaf-line--special">
                      <span className="mushaf-basmalah" aria-label="البسملة">
                        {basmalah}
                      </span>
                    </div>
                  );
                }
                if (line.length === 0) {
                  return <div key={row.index} className="mushaf-line mushaf-line--empty" aria-hidden />;
                }
                return (
                  <div key={row.index} className="mushaf-line mushaf-line--words">
                    {renderLineFragments(line)}
                  </div>
                );
              })}
            </div>

            <div className="mushaf-page__footer">
              <span className="mushaf-page__ornament" aria-hidden>
                ۞
              </span>
              <span className="mushaf-page__number">{toArabicDigits(page)}</span>
              <span className="mushaf-page__ornament" aria-hidden>
                ۞
              </span>
            </div>
          </div>
        </div>
      </div>

      <p className="mt-3 text-center text-[0.65rem] leading-5 text-muted">
        تخطيط ١٥ سطرًا للصفحة مشتق من بيانات Quran.com (mushaf=4). نص القرآن من مجموعة تلاوة المرجعية
        وخط عثماني بخط أميري قرآن. استخدم أسهم لوحة المفاتيح أو اسحب الصفحة للتقليب.
      </p>
    </div>
  );
}
