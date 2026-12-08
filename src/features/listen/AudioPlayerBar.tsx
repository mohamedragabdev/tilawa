import { Pause, Play, Square, Volume2, Loader2 } from 'lucide-react';
import { useAudioPlayerStore } from '@/application/stores/audio-player-store';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';

function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${toArabicDigits(minutes)}:${String(seconds).padStart(2, '0')}`;
}

/** Global mini-player. Renders only while a track exists, above the bottom navigation. */
export function AudioPlayerBar() {
  const track = useAudioPlayerStore((state) => state.track);
  const status = useAudioPlayerStore((state) => state.status);
  const error = useAudioPlayerStore((state) => state.error);
  const positionMs = useAudioPlayerStore((state) => state.positionMs);
  const durationMs = useAudioPlayerStore((state) => state.durationMs);
  const toggle = useAudioPlayerStore((state) => state.toggle);
  const stop = useAudioPlayerStore((state) => state.stop);
  const seek = useAudioPlayerStore((state) => state.seek);

  if (!track) return null;

  const label =
    track.mode === 'ayah'
      ? `${track.surahName} · الآية ${toArabicDigits(track.ayah ?? 1)}`
      : `سورة ${track.surahName}`;
  const fraction = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

  return (
    <div
      className="fixed inset-x-0 bottom-16 z-40 border-t border-line bg-surface/95 px-3 py-2 shadow-lift backdrop-blur safe-bottom sm:bottom-0"
      role="region"
      aria-label="مشغّل التلاوة"
    >
      <div className="mx-auto flex max-w-5xl items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-ink">
          <Volume2 className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-medium text-ink">{label}</p>
            <span className="shrink-0 text-[0.65rem] tabular-nums text-muted">
              {clock(positionMs)} / {clock(durationMs)}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={Math.max(1, durationMs)}
              value={Math.min(positionMs, Math.max(1, durationMs))}
              onChange={(event) => seek(Number(event.target.value))}
              aria-label="موضع التشغيل"
              className="h-1 flex-1 accent-[var(--c-brand)]"
            />
            <span className="w-20 shrink-0 truncate text-[0.6rem] text-muted">
              {track.reciterName}
            </span>
          </div>
          {error ? (
            <p className="mt-0.5 truncate text-[0.6rem] text-danger" role="alert">
              {error}
            </p>
          ) : durationMs > 0 ? (
            <div className="mt-0.5 h-0.5 w-full bg-line" aria-hidden>
              <div
                className={cn(
                  'h-full bg-brand transition-[width]',
                  status === 'loading' && 'animate-pulse',
                )}
                style={{ width: `${fraction}%` }}
              />
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={toggle}
          disabled={status === 'loading'}
          aria-label={status === 'playing' ? 'إيقاف مؤقت' : 'تشغيل'}
          className="grid size-9 place-items-center rounded-full bg-brand text-white disabled:opacity-60"
        >
          {status === 'loading' ? (
            <Loader2 className="size-4 animate-spin" />
          ) : status === 'playing' ? (
            <Pause className="size-4" />
          ) : (
            <Play className="size-4" />
          )}
        </button>
        <button
          type="button"
          onClick={stop}
          aria-label="إيقاف المشغّل"
          className="grid size-9 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
        >
          <Square className="size-4" />
        </button>
      </div>
    </div>
  );
}
