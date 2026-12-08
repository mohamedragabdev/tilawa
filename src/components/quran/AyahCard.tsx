import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  BookmarkCheck,
  Copy,
  GraduationCap,
  Mic,
  NotebookPen,
  Pause,
  Play,
  ScrollText,
  StickyNote,
} from 'lucide-react';
import type { AyahRecord } from '@/domain/quran';
import { useSettingsStore } from '@/application/stores/settings-store';
import { useAudioPlayerStore } from '@/application/stores/audio-player-store';
import { toast } from '@/application/stores/toast-store';
import { cn } from '@/lib/cn';
import { AyahText, type AyahHighlight } from './AyahText';
import { AyahAudioButton } from '@/features/listen/AyahAudioButton';
import { TafsirDialog, TafsirModal } from '@/features/tafsir/TafsirModal';

interface MenuPoint {
  x: number;
  y: number;
}

export function AyahCard({
  ayah,
  surahName,
  bookmarked,
  bookmarkNote,
  onToggleBookmark,
  onEditNote,
  highlight,
  className,
  showActions = true,
}: {
  ayah: AyahRecord;
  surahName: string;
  bookmarked: boolean;
  bookmarkNote?: string | null;
  onToggleBookmark?: (ayah: AyahRecord) => void;
  onEditNote?: (ayah: AyahRecord) => void;
  highlight?: AyahHighlight;
  className?: string;
  showActions?: boolean;
}) {
  const settings = useSettingsStore((state) => state.settings);
  const player = useAudioPlayerStore();
  const [menu, setMenu] = useState<MenuPoint | null>(null);
  const [tafsirOpen, setTafsirOpen] = useState(false);
  const longPressRef = useRef<number | null>(null);

  const active =
    player.track?.mode === 'ayah' && player.track.surah === ayah.s && player.track.ayah === ayah.a;
  const playing = active && player.status === 'playing';

  const openMenu = (point: MenuPoint) => setMenu(point);

  useEffect(() => {
    if (!menu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu]);

  const playAyah = () => {
    if (active) {
      player.toggle();
      return;
    }
    void player.playAyah({
      surah: ayah.s,
      ayah: ayah.a,
      surahName,
      recitationCode: settings.reciterCode,
      reciterName: settings.reciterName,
      quality: settings.audioQuality,
    });
  };

  const copyAyah = async () => {
    const text = `${ayah.w.join(' ')} ﴿${ayah.a}﴾`;
    try {
      await navigator.clipboard.writeText(text);
      toast('نُسخت الآية', 'success');
    } catch {
      toast('تعذّر النسخ من المتصفح', 'error');
    }
  };

  return (
    <article
      id={`ayah-${ayah.s}-${ayah.a}`}
      className={cn(
        'group scroll-mt-24 rounded-card border border-transparent px-3 py-3 transition-colors hover:border-line hover:bg-surface/70',
        active && 'border-brand/40 bg-brand-soft/40',
        className,
      )}
      aria-label={`الآية ${ayah.a} من سورة ${surahName}`}
      aria-current={active ? 'true' : undefined}
      onContextMenu={(event) => {
        event.preventDefault();
        openMenu({ x: event.clientX, y: event.clientY });
      }}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        if (!touch) return;
        longPressRef.current = window.setTimeout(
          () => openMenu({ x: touch.clientX, y: touch.clientY }),
          550,
        );
      }}
      onTouchEnd={() => {
        if (longPressRef.current !== null) window.clearTimeout(longPressRef.current);
        longPressRef.current = null;
      }}
      onTouchMove={() => {
        if (longPressRef.current !== null) window.clearTimeout(longPressRef.current);
        longPressRef.current = null;
      }}
    >
      <AyahText ayah={ayah} {...highlight} />
      {bookmarkNote ? (
        <p className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-gold-soft/60 px-2 py-1.5 text-xs leading-6 text-ink-soft">
          <StickyNote className="mt-1 size-3.5 shrink-0 text-gold" />
          <span>{bookmarkNote}</span>
        </p>
      ) : null}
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
          {bookmarked && onEditNote ? (
            <button
              type="button"
              onClick={() => onEditNote(ayah)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-canvas hover:text-ink"
              aria-label={bookmarkNote ? 'تعديل الملاحظة' : 'إضافة ملاحظة للعلامة'}
            >
              <NotebookPen className="size-3.5" />
              {bookmarkNote ? 'تعديل الملاحظة' : 'ملاحظة'}
            </button>
          ) : null}
          <Link
            to={`/live?surah=${ayah.s}&ayah=${ayah.a}`}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-canvas hover:text-ink"
          >
            <Mic className="size-3.5" />
            تلاوة
          </Link>
          <AyahAudioButton ayah={ayah} surahName={surahName} />
          <TafsirDialog ayah={ayah} surahName={surahName} />
          <Link
            to={`/test?surah=${ayah.s}&from=${ayah.a}&to=${ayah.a}`}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-canvas hover:text-ink"
          >
            <GraduationCap className="size-3.5" />
            تسميع
          </Link>
          {menu ? null : (
            <button
              type="button"
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                openMenu({ x: rect.left, y: rect.bottom + 4 });
              }}
              className="rounded-lg px-2 py-1 text-xs hover:bg-canvas hover:text-ink"
              aria-label="مزيد من الإجراءات"
              aria-haspopup="menu"
            >
              ⋯
            </button>
          )}
        </div>
      ) : null}

      {menu ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            aria-label="إغلاق القائمة"
            onClick={() => setMenu(null)}
          />
          <div
            role="menu"
            aria-label={`إجراءات الآية ${ayah.a}`}
            className="fixed z-50 w-52 overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-lift"
            style={{
              top: Math.min(menu.y, window.innerHeight - 280),
              left: Math.min(menu.x, window.innerWidth - 220),
            }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                playAyah();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-right text-xs text-ink hover:bg-canvas"
            >
              {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              {playing ? 'إيقاف التلاوة' : 'استماع للآية'}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                setTafsirOpen(true);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-right text-xs text-ink hover:bg-canvas"
            >
              <ScrollText className="size-3.5" /> التفسير الميسر
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                onToggleBookmark?.(ayah);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-right text-xs text-ink hover:bg-canvas"
            >
              {bookmarked ? (
                <BookmarkCheck className="size-3.5" />
              ) : (
                <Bookmark className="size-3.5" />
              )}
              {bookmarked ? 'إزالة العلامة' : 'إضافة علامة'}
            </button>
            {bookmarked && onEditNote ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  onEditNote(ayah);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-right text-xs text-ink hover:bg-canvas"
              >
                <NotebookPen className="size-3.5" /> ملاحظة العلامة
              </button>
            ) : null}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                void copyAyah();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-right text-xs text-ink hover:bg-canvas"
            >
              <Copy className="size-3.5" /> نسخ الآية
            </button>
          </div>
        </>
      ) : null}

      <TafsirModal
        ayah={ayah}
        surahName={surahName}
        open={tafsirOpen}
        onClose={() => setTafsirOpen(false)}
      />
    </article>
  );
}
