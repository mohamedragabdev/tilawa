import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, ChevronLeft, Copy, Loader2, ScrollText, WifiOff } from 'lucide-react';
import type { AyahRecord } from '@/domain/quran';
import type { TafsirEntry } from '@/domain/tafsir';
import { TafsirUnavailableError } from '@/domain/tafsir';
import { useQuran } from '@/app/providers/quran-context';
import { toast } from '@/application/stores/toast-store';
import { Modal } from '@/components/ui/overlay';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/primitives';
import { getTafsirRepository } from '@/infrastructure/tafsir/quranenc-repository';
import { AyahAudioButton } from '@/features/listen/AyahAudioButton';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';

const repository = getTafsirRepository();

export function TafsirPanel(props: {
  ayah: AyahRecord;
  className?: string;
  onNavigate?: (ayah: AyahRecord) => void;
}) {
  // Keyed so a different verse always starts from a clean loading state instead
  // of clearing state synchronously inside an effect.
  return <TafsirPanelBody key={`${props.ayah.s}:${props.ayah.a}`} {...props} />;
}

function TafsirPanelBody({
  ayah,
  className,
  onNavigate,
}: {
  ayah: AyahRecord;
  className?: string;
  onNavigate?: (ayah: AyahRecord) => void;
}) {
  const qi = useQuran();
  const [entry, setEntry] = useState<TafsirEntry | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  const surahName = qi.getSurahName(ayah.s);

  useEffect(() => {
    let active = true;
    repository
      .get(ayah.s, ayah.a)
      .then((result) => {
        if (!active) return;
        setEntry(result);
        setStatus('ready');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const unavailable =
          cause instanceof TafsirUnavailableError
            ? { code: cause.code, message: cause.message }
            : { code: 'invalid-response', message: 'تعذّر تحميل التفسير.' };
        setError(unavailable);
        setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [ayah.s, ayah.a]);

  const copy = useCallback(async () => {
    if (!entry) return;
    const text = `${surahName} — الآية ${ayah.a}\n${entry.text}\n\n${entry.attribution}`;
    try {
      await navigator.clipboard.writeText(text);
      toast('نُسخ التفسير', 'success');
    } catch {
      toast('تعذّر النسخ من المتصفح', 'error');
    }
  }, [ayah.a, entry, surahName]);

  const previous = qi.getPrevious({ surah: ayah.s, ayah: ayah.a });
  const next = qi.getNext({ surah: ayah.s, ayah: ayah.a });

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="brand">سورة {surahName}</Badge>
        <Badge tone="neutral">الآية {toArabicDigits(ayah.a)}</Badge>
        <Badge tone="gold">{entry?.fromCache ? 'من الكاش' : 'من المصدر'}</Badge>
        <span className="ms-auto">
          <AyahAudioButton ayah={ayah} surahName={surahName} />
        </span>
      </div>

      <div className="rounded-xl border border-line bg-canvas p-4">
        <p className="quran-text text-[1.2rem] leading-10" dir="rtl" lang="ar">
          {ayah.w.join(' ')}
        </p>
      </div>

      {status === 'loading' ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" /> جارٍ جلب التفسير…
        </div>
      ) : status === 'error' && error ? (
        <div className="rounded-xl bg-gold-soft p-4 text-sm leading-7 text-ink-soft" role="alert">
          <p className="flex items-center gap-2 font-medium text-gold">
            {error.code === 'offline' ? <WifiOff className="size-4" /> : null}
            التفسير غير متاح الآن
          </p>
          <p className="mt-1 text-xs leading-6 text-muted">{error.message}</p>
        </div>
      ) : entry ? (
        <div>
          <p className="whitespace-pre-line text-[1.05rem] leading-9 text-ink" dir="rtl" lang="ar">
            {entry.text}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[0.7rem] text-muted">
            <span className="leading-5">{entry.attribution}</span>
            <span className="flex items-center gap-2">
              <span className="tabular-nums">الإصدار {entry.version}</span>
              <a
                href={entry.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-brand hover:underline"
              >
                المصدر
              </a>
            </span>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {previous ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onNavigate?.(previous)}
              aria-label="التفسير السابق"
            >
              <ChevronRight className="size-4" /> السابق
            </Button>
          ) : null}
          {next ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onNavigate?.(next)}
              aria-label="التفسير التالي"
            >
              التالي <ChevronLeft className="size-4" />
            </Button>
          ) : null}
        </div>
        <Button variant="ghost" size="sm" onClick={() => void copy()} disabled={!entry}>
          <Copy className="size-4" /> نسخ
        </Button>
      </div>
    </div>
  );
}

/** Controlled tafsir sheet, reusable from any trigger (button or context menu). */
export function TafsirModal({
  ayah,
  surahName,
  open,
  onClose,
}: {
  ayah: AyahRecord;
  surahName: string;
  open: boolean;
  onClose: () => void;
}) {
  const sourceKey = `${ayah.s}:${ayah.a}`;
  const [selection, setSelection] = useState<{ sourceKey: string; current: AyahRecord } | null>(
    null,
  );
  // Derive instead of syncing via effect: a new ayah prop wins until the user
  // navigates inside the dialog.
  const current = selection?.sourceKey === sourceKey ? selection.current : ayah;

  // Navigating inside the sheet must not leak into the next open; reset when
  // the sheet is dismissed so reopening always starts on the trigger's ayah.
  const handleClose = () => {
    setSelection(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="التفسير الميسر"
      description={`${surahName} · الآية ${toArabicDigits(current.a)}`}
      size="lg"
    >
      <TafsirPanel
        ayah={current}
        onNavigate={(next) => setSelection({ sourceKey, current: next })}
      />
    </Modal>
  );
}

/** Standalone trigger used inside ayah action bars. */
export function TafsirDialog({ ayah, surahName }: { ayah: AyahRecord; surahName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-canvas hover:text-ink"
        aria-label={`تفسير الآية ${ayah.a} من سورة ${surahName}`}
      >
        <ScrollText className="size-3.5" />
        تفسير
      </button>
      <TafsirModal ayah={ayah} surahName={surahName} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
