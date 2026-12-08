import { create } from 'zustand';
import { findAyahTiming, type AyahTimings, type AudioQuality } from '@/domain/audio';
import { getMp3QuranClient, Mp3QuranError } from '@/infrastructure/audio/mp3quran-client';
import { getAudioBlob } from '@/infrastructure/audio/audio-download-service';
import { findAudioDownload } from '@/infrastructure/db/repositories/audio-downloads-repository';
import type { AudioDownloadRecord } from '@/infrastructure/db/records';

export type AudioPlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export interface AudioTrack {
  surah: number;
  ayah: number | null;
  recitationCode: string;
  reciterName: string;
  surahName: string;
  mode: 'ayah' | 'surah';
  source: 'downloaded' | 'stream';
}

export interface PlayAyahInput {
  surah: number;
  ayah: number;
  surahName: string;
  recitationCode: string;
  reciterName: string;
  quality: AudioQuality;
}

export interface PlaySurahInput {
  surah: number;
  surahName: string;
  recitationCode: string;
  reciterName: string;
  quality: AudioQuality;
}

interface AudioPlayerState {
  track: AudioTrack | null;
  status: AudioPlaybackStatus;
  error: string | null;
  positionMs: number;
  durationMs: number;
  playAyah: (input: PlayAyahInput) => Promise<void>;
  playSurah: (input: PlaySurahInput) => Promise<void>;
  toggle: () => void;
  stop: () => void;
  seek: (ms: number) => void;
}

interface Range {
  startMs: number;
  endMs: number;
}

const timingCache = new Map<string, AyahTimings>();
let audio: HTMLAudioElement | null = null;
let objectUrl: string | null = null;
let range: Range | null = null;
let requestToken = 0;
let pendingRange: Range | null = null;

function releaseObjectUrl(): void {
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
}

function relativePositionMs(rawMs: number): number {
  if (!range) return Math.max(0, rawMs);
  return Math.max(0, Math.min(rawMs, range.endMs) - range.startMs);
}

function getAudio(): HTMLAudioElement {
  if (audio) return audio;
  const element = new Audio();
  element.preload = 'auto';
  element.setAttribute('playsinline', 'true');
  element.addEventListener('timeupdate', () => {
    const state = useAudioPlayerStore.getState();
    const rawMs = Math.round(element.currentTime * 1000);
    if (range) {
      if (rawMs >= range.endMs) {
        element.pause();
        useAudioPlayerStore.setState({
          status: 'paused',
          positionMs: range.endMs - range.startMs,
          durationMs: range.endMs - range.startMs,
        });
        return;
      }
      useAudioPlayerStore.setState({
        positionMs: relativePositionMs(rawMs),
        durationMs: range.endMs - range.startMs,
      });
      return;
    }
    useAudioPlayerStore.setState({
      positionMs: rawMs,
      durationMs: Number.isFinite(element.duration)
        ? Math.round(element.duration * 1000)
        : state.durationMs,
    });
  });
  element.addEventListener('ended', () => {
    range = null;
    useAudioPlayerStore.setState((state) => ({
      status: 'paused',
      positionMs: state.durationMs,
    }));
  });
  element.addEventListener('error', () => {
    if (!element.currentSrc) return;
    useAudioPlayerStore.setState({
      status: 'error',
      error: 'تعذّر تشغيل التلاوة. تحقّق من الاتصال أو أعد التحميل.',
    });
  });
  element.addEventListener('playing', () => {
    useAudioPlayerStore.setState({ status: 'playing', error: null });
  });
  element.addEventListener('pause', () => {
    if (useAudioPlayerStore.getState().status === 'playing') {
      useAudioPlayerStore.setState({ status: 'paused' });
    }
  });
  audio = element;
  return element;
}

async function getTimings(recitationCode: string, surah: number): Promise<AyahTimings | null> {
  const key = `${recitationCode}:${surah}`;
  const cached = timingCache.get(key);
  if (cached) return cached;
  try {
    const timings = await getMp3QuranClient().getAyahTimings(recitationCode, surah);
    timingCache.set(key, timings);
    return timings;
  } catch {
    // Timings may be absent; playback must not guess a cut.
    return null;
  }
}

function errorMessage(cause: unknown): string {
  if (cause instanceof Mp3QuranError) {
    if (cause.status === 404) return 'لا يوجد تسجيل لهذه الآية في هذه التلاوة.';
    if (cause.code === 'timing-missing') return cause.message;
  }
  if (cause instanceof Error && cause.message) return cause.message;
  return 'تعذّر تشغيل التلاوة.';
}

async function startTrack(
  track: AudioTrack,
  resolveSource: () => Promise<{ src: string; range: Range | null }>,
): Promise<void> {
  const token = ++requestToken;
  const element = getAudio();
  element.pause();
  element.removeAttribute('src');
  element.load();
  releaseObjectUrl();
  range = null;
  pendingRange = null;

  useAudioPlayerStore.setState({
    track,
    status: 'loading',
    error: null,
    positionMs: 0,
    durationMs: 0,
  });

  let resolved: { src: string; range: Range | null };
  try {
    resolved = await resolveSource();
  } catch (cause) {
    if (token !== requestToken) return;
    useAudioPlayerStore.setState({ status: 'error', error: errorMessage(cause) });
    return;
  }
  if (token !== requestToken) {
    if (resolved.src.startsWith('blob:')) URL.revokeObjectURL(resolved.src);
    return;
  }

  range = resolved.range;
  pendingRange = resolved.range;
  if (range) {
    useAudioPlayerStore.setState({ durationMs: range.endMs - range.startMs });
    element.addEventListener(
      'loadedmetadata',
      () => {
        if (token !== requestToken || !pendingRange) return;
        element.currentTime = pendingRange.startMs / 1000;
        pendingRange = null;
        void element.play().catch(() => {
          if (token !== requestToken) return;
          useAudioPlayerStore.setState({
            status: 'paused',
            error: 'اضغط تشغيل للمتابعة إن أوقف المتصفح التشغيل التلقائي.',
          });
        });
      },
      { once: true },
    );
  }

  element.src = resolved.src;
  if (!range) {
    try {
      await element.play();
    } catch {
      if (token !== requestToken) return;
      useAudioPlayerStore.setState({
        status: 'paused',
        error: 'اضغط تشغيل للمتابعة إن أوقف المتصفح التشغيل التلقائي.',
      });
    }
  }
}

function downloadedBlobUrl(blob: Blob): string {
  releaseObjectUrl();
  objectUrl = URL.createObjectURL(blob);
  return objectUrl;
}

async function resolveSurahFile(
  recitationCode: string,
  surah: number,
  quality: AudioQuality,
): Promise<string> {
  const audioInfo = await getMp3QuranClient().getSurahAudio(recitationCode, surah);
  const file =
    audioInfo.files[quality] ?? audioInfo.files.original ?? Object.values(audioInfo.files)[0];
  if (!file?.url) {
    throw new Mp3QuranError('لا يوجد ملف صوتي منشور لهذه السورة.', { code: 'audio_missing' });
  }
  return file.url;
}

async function resolveAyahRange(
  recitationCode: string,
  surah: number,
  ayah: number,
  stored?: AudioDownloadRecord['timings'],
): Promise<Range> {
  // Prefer timings stored with the download: they keep per-ayah playback working
  // offline, where the timing endpoint is unreachable.
  const storedTimings: AyahTimings | null =
    stored && stored.length > 0 ? { surah, complete: true, ayahs: stored } : null;
  const timing =
    findAyahTiming(storedTimings, ayah) ??
    findAyahTiming(await getTimings(recitationCode, surah), ayah);
  if (!timing || timing.endMs <= timing.startMs) {
    throw new Mp3QuranError(
      'لا توجد توقيتات موثوقة لهذه الآية في هذه التلاوة، ولا نقصّ الصوت بالتخمين. جرّب قارئًا آخر أو حمّل السورة من قائمة التحميلات.',
      { code: 'timing-missing' },
    );
  }
  return { startMs: timing.startMs, endMs: timing.endMs };
}

export const useAudioPlayerStore = create<AudioPlayerState>((set, get) => ({
  track: null,
  status: 'idle',
  error: null,
  positionMs: 0,
  durationMs: 0,

  playAyah: async (input) => {
    // Any on-device copy of this surah wins, even if the preferred quality
    // changed after the download.
    const download = await findAudioDownload(input.recitationCode, input.surah);
    const blob = download ? await getAudioBlob(download.id) : undefined;
    const track: AudioTrack = {
      surah: input.surah,
      ayah: input.ayah,
      recitationCode: input.recitationCode,
      reciterName: input.reciterName,
      surahName: input.surahName,
      mode: 'ayah',
      source: blob ? 'downloaded' : 'stream',
    };

    await startTrack(track, async () => {
      const ayahRange = await resolveAyahRange(
        input.recitationCode,
        input.surah,
        input.ayah,
        download?.timings,
      );
      if (blob) return { src: downloadedBlobUrl(blob), range: ayahRange };
      const url = await resolveSurahFile(input.recitationCode, input.surah, input.quality);
      return { src: url, range: ayahRange };
    });
  },

  playSurah: async (input) => {
    const download = await findAudioDownload(input.recitationCode, input.surah);
    const blob = download ? await getAudioBlob(download.id) : undefined;
    const track: AudioTrack = {
      surah: input.surah,
      ayah: null,
      recitationCode: input.recitationCode,
      reciterName: input.reciterName,
      surahName: input.surahName,
      mode: 'surah',
      source: blob ? 'downloaded' : 'stream',
    };

    await startTrack(track, async () => {
      if (blob) return { src: downloadedBlobUrl(blob), range: null };
      const url = await resolveSurahFile(input.recitationCode, input.surah, input.quality);
      return { src: url, range: null };
    });
  },

  toggle: () => {
    const element = audio;
    if (!element) return;
    if (get().status === 'playing') {
      element.pause();
      return;
    }
    if (!element.currentSrc) return;
    if (range && element.currentTime * 1000 >= range.endMs - 80) {
      element.currentTime = range.startMs / 1000;
    }
    void element.play().catch(() => {
      set({ status: 'error', error: 'تعذّر استئناف التشغيل.' });
    });
  },

  stop: () => {
    requestToken += 1;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    releaseObjectUrl();
    range = null;
    pendingRange = null;
    set({ track: null, status: 'idle', error: null, positionMs: 0, durationMs: 0 });
  },

  seek: (ms) => {
    if (!audio) return;
    const position = Math.max(0, ms);
    const seconds = (range ? range.startMs + position : position) / 1000;
    audio.currentTime = seconds;
    set({ positionMs: range ? Math.min(position, range.endMs - range.startMs) : position });
  },
}));
