import { Loader2, Pause, Play } from 'lucide-react';
import type { AyahRecord } from '@/domain/quran';
import { useSettingsStore } from '@/application/stores/settings-store';
import { useAudioPlayerStore } from '@/application/stores/audio-player-store';

/**
 * Per-ayah playback. Downloaded recitations and live streams both use the
 * provider's published ayah timings inside the surah file; if a timing window is
 * missing we refuse to play instead of guessing a cut.
 */
export function AyahAudioButton({ ayah, surahName }: { ayah: AyahRecord; surahName: string }) {
  const settings = useSettingsStore((state) => state.settings);
  const player = useAudioPlayerStore();
  const active =
    player.track?.mode === 'ayah' && player.track.surah === ayah.s && player.track.ayah === ayah.a;
  const loading = active && player.status === 'loading';
  const playing = active && player.status === 'playing';

  const onClick = () => {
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

  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-canvas hover:text-ink"
      aria-label={playing ? 'إيقاف تلاوة الآية' : `تشغيل تلاوة الآية ${ayah.a}`}
      aria-pressed={playing}
      title={active && player.error ? player.error : 'تشغيل الآية'}
    >
      {loading ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : playing ? (
        <Pause className="size-3.5 text-brand" />
      ) : (
        <Play className="size-3.5" />
      )}
      {playing ? 'إيقاف' : 'استماع'}
    </button>
  );
}
