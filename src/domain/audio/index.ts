export type AudioQuality = 'original' | 'mp3_64' | 'opus_48';

export const AUDIO_QUALITY_LABELS: Record<AudioQuality, string> = {
  original: 'الأصلية',
  mp3_64: 'MP3 ٦٤',
  opus_48: 'Opus ٤٨',
};

export interface ReciterSummary {
  id: number;
  code: string;
  name: string;
  nameLatin: string;
  country: string | null;
  recitationCount: number;
  photoUrl: string | null;
}

export interface RecitationSummary {
  id: number;
  code: string;
  reciterCode: string;
  reciterName: string;
  riwayahCodes: string[];
  qiraahCodes: string[];
  style: string;
  hasAyahTimings: boolean;
  complete: boolean;
  surahs: number[];
  title: string | null;
}

export interface AudioFileInfo {
  url: string;
  bytes: number | null;
  sha256: string | null;
  bitrateKbps: number | null;
}

export interface RecitationSurahAudio {
  surah: number;
  durationMs: number | null;
  timings: string[];
  files: Partial<Record<AudioQuality, AudioFileInfo>>;
}

export interface RecitationDetails extends RecitationSummary {
  audioBase: string | null;
  filePatterns: Partial<Record<AudioQuality, string>>;
}

export interface AyahTiming {
  ayah: number;
  startMs: number;
  endMs: number;
}

export interface AyahTimings {
  surah: number;
  complete: boolean;
  ayahs: AyahTiming[];
}

export interface AyahPlaybackRange {
  startMs: number;
  endMs: number;
  /** `timings` means a verified timing window; `clip` means server-cut audio. */
  kind: 'timings' | 'clip';
}

export function buildClipUrl(
  baseUrl: string,
  recitationCode: string,
  surah: number,
  ayah: number,
): string {
  const encoded = recitationCode
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${baseUrl.replace(/\/$/, '')}/recitations/${encoded}/surahs/${surah}/clip?ayah=${ayah}`;
}

export function findAyahTiming(timings: AyahTimings | null, ayah: number): AyahTiming | undefined {
  return timings?.ayahs.find((entry) => entry.ayah === ayah);
}

/** Timing releases can be wrong by up to 50 ms; never extend a window. */
export const TIMING_TOLERANCE_MS = 50;
