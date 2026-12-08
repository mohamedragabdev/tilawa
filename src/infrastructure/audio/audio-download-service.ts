import type { AudioQuality, AyahTiming } from '@/domain/audio';
import { db } from '@/infrastructure/db';
import type { AudioDownloadRecord } from '@/infrastructure/db/records';
import {
  deleteAudioDownload,
  saveAudioDownload,
} from '@/infrastructure/db/repositories/audio-downloads-repository';
import { audioDb, audioDownloadId } from './audio-db';

export type AudioDownloadErrorCode = 'network' | 'aborted' | 'quota' | 'integrity' | 'storage';

export class AudioDownloadError extends Error {
  readonly code: AudioDownloadErrorCode;

  constructor(code: AudioDownloadErrorCode, message: string) {
    super(message);
    this.name = 'AudioDownloadError';
    this.code = code;
  }
}

export interface AudioProgress {
  loaded: number;
  total: number | null;
  fraction: number;
}

export interface DownloadAudioInput {
  recitationCode: string;
  reciterName: string;
  surah: number;
  quality: AudioQuality;
  url: string;
  expectedBytes?: number | null;
  expectedSha256?: string | null;
  /** Published ayah timings, stored so ayah playback stays offline-capable. */
  timings?: readonly AyahTiming[];
  signal?: AbortSignal;
  onProgress?: (progress: AudioProgress) => void;
  fetchImpl?: typeof fetch;
}

function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: string; code?: number };
  return candidate.name === 'QuotaExceededError' || candidate.code === 22;
}

async function digestHex(buffer: ArrayBuffer): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

/** Explicit, user-initiated download. Never runs during boot or in the background. */
export async function downloadAudio(input: DownloadAudioInput): Promise<AudioDownloadRecord> {
  const id = audioDownloadId(input.recitationCode, input.surah, input.quality);
  const existing = await db.audioDownloads.get(id);
  const existingBlob = await audioDb.blobs.get(id);
  if (existing && existingBlob) return existing;

  const fetchImpl = input.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(input.url, input.signal ? { signal: input.signal } : undefined);
  } catch (error) {
    if (input.signal?.aborted) throw new AudioDownloadError('aborted', 'أُلغي التحميل.');
    throw new AudioDownloadError(
      'network',
      error instanceof Error ? error.message : 'تعذّر تنزيل الملف الصوتي.',
    );
  }
  if (!response.ok) {
    throw new AudioDownloadError('network', `تعذّر تنزيل الملف (${response.status}).`);
  }

  const headerTotal = Number(response.headers.get('Content-Length') ?? '');
  const total =
    Number.isFinite(headerTotal) && headerTotal > 0 ? headerTotal : (input.expectedBytes ?? null);
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  const emit = () => {
    input.onProgress?.({
      loaded,
      total,
      fraction: total && total > 0 ? Math.min(1, loaded / total) : 0,
    });
  };

  try {
    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          emit();
        }
        if (input.signal?.aborted) {
          await reader.cancel().catch(() => undefined);
          throw new AudioDownloadError('aborted', 'أُلغي التحميل.');
        }
      }
    } else {
      const buffer = new Uint8Array(await response.arrayBuffer());
      chunks.push(buffer);
      loaded = buffer.byteLength;
      emit();
    }
  } catch (error) {
    if (error instanceof AudioDownloadError) throw error;
    if (input.signal?.aborted) throw new AudioDownloadError('aborted', 'أُلغي التحميل.');
    throw new AudioDownloadError('network', 'انقطع التحميل قبل اكتماله.');
  }

  if (total && loaded !== total) {
    throw new AudioDownloadError('integrity', `حجم الملف غير مكتمل (${loaded} من ${total} بايت).`);
  }

  const blob = new Blob(chunks as BlobPart[], { type: 'audio/mpeg' });
  if (input.expectedSha256 && crypto?.subtle) {
    const actual = await digestHex(await blob.arrayBuffer());
    if (actual && actual !== input.expectedSha256.toLowerCase()) {
      throw new AudioDownloadError('integrity', 'بصمة الملف لا تطابق المصدر.');
    }
  }

  const record: AudioDownloadRecord = {
    id,
    recitationCode: input.recitationCode,
    reciterName: input.reciterName,
    surah: input.surah,
    quality: input.quality,
    bytes: blob.size,
    sha256: input.expectedSha256 ?? null,
    timings: (input.timings ?? []).map((timing) => ({ ...timing })),
    createdAt: new Date().toISOString(),
  };

  try {
    await audioDb.blobs.put({
      id,
      blob,
      bytes: blob.size,
      createdAt: record.createdAt,
    });
    await saveAudioDownload(record);
  } catch (error) {
    await audioDb.blobs.delete(id).catch(() => undefined);
    if (isQuotaError(error)) {
      throw new AudioDownloadError(
        'quota',
        'مساحة التخزين غير كافية. احذف تحميلات قديمة ثم أعد المحاولة.',
      );
    }
    throw new AudioDownloadError('storage', 'تعذّر حفظ الملف الصوتي على الجهاز.');
  }

  return record;
}

export async function removeAudioDownload(id: string): Promise<void> {
  await audioDb.blobs.delete(id);
  await deleteAudioDownload(id);
}

export async function getAudioBlob(id: string): Promise<Blob | undefined> {
  return (await audioDb.blobs.get(id))?.blob;
}

export async function hasAudioBlob(id: string): Promise<boolean> {
  return (await audioDb.blobs.get(id)) !== undefined;
}

export interface StorageEstimate {
  usage: number | null;
  quota: number | null;
  supported: boolean;
}

export async function estimateAudioStorage(): Promise<StorageEstimate> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { usage: null, quota: null, supported: false };
  }
  try {
    const estimate = await navigator.storage.estimate();
    return {
      usage: estimate.usage ?? null,
      quota: estimate.quota ?? null,
      supported: true,
    };
  } catch {
    return { usage: null, quota: null, supported: false };
  }
}

export async function clearAllAudio(): Promise<void> {
  await audioDb.blobs.clear();
  await db.audioDownloads.clear();
}
