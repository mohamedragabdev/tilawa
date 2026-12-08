import { z } from 'zod';
import type {
  AudioFileInfo,
  AudioQuality,
  AyahTiming,
  AyahTimings,
  RecitationDetails,
  RecitationSummary,
  RecitationSurahAudio,
  ReciterSummary,
} from '@/domain/audio';

export const MP3QURAN_BASE = 'https://api.mp3quran.net/v4';
const METADATA_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_PREFIX = 'tilawa:mp3quran:';

export class Mp3QuranError extends Error {
  readonly status: number | null;
  readonly code: string;

  constructor(message: string, options: { status?: number | null; code?: string } = {}) {
    super(message);
    this.name = 'Mp3QuranError';
    this.status = options.status ?? null;
    this.code = options.code ?? 'network';
  }
}

const reciterSchema = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  name_latin: z.string().optional().default(''),
  country: z.string().nullish(),
  recitation_count: z.number().optional().default(0),
  photo_url: z.string().nullish(),
});

const riwayahRefSchema = z.object({
  code: z.string(),
  qiraah: z.string().optional().default(''),
  name: z.string().optional().default(''),
});

const recitationSchema = z.object({
  id: z.number(),
  code: z.string().nullable(),
  reciter: z.object({ id: z.number(), code: z.string(), name: z.string() }),
  riwayahs: z.array(riwayahRefSchema).optional().default([]),
  qiraahs: z.array(z.string()).optional().default([]),
  style: z.string().optional().default('murattal'),
  has_ayah_timings: z.boolean().optional().default(false),
  coverage: z
    .object({
      complete: z.boolean().optional().default(false),
      surahs: z.array(z.number()).optional().default([]),
    })
    .optional()
    .default({ complete: false, surahs: [] }),
  title: z.string().nullish(),
  audio: z
    .object({
      base: z.string().nullish(),
      files: z.record(z.string(), z.string()).optional().default({}),
    })
    .optional(),
});

const audioFileSchema = z.object({
  url: z.string(),
  bytes: z.number().nullish(),
  sha256: z.string().nullish(),
  bitrate_kbps: z.number().nullish(),
});

const surahAudioSchema = z.object({
  surah: z.number(),
  duration_ms: z.number().nullish(),
  timings: z.array(z.string()).optional().default([]),
  files: z.record(z.string(), audioFileSchema).optional().default({}),
});

const ayahTimingsSchema = z.object({
  surah: z.number(),
  complete: z.boolean().optional().default(false),
  ayahs: z.array(z.array(z.number())).optional().default([]),
});

const envelope = <T extends z.ZodTypeAny>(schema: T) =>
  z.object({ data: schema, meta: z.unknown().optional() });

function toReciter(raw: z.infer<typeof reciterSchema>): ReciterSummary {
  return {
    id: raw.id,
    code: raw.code,
    name: raw.name,
    nameLatin: raw.name_latin,
    country: raw.country ?? null,
    recitationCount: raw.recitation_count,
    photoUrl: raw.photo_url ?? null,
  };
}

function toRecitation(raw: z.infer<typeof recitationSchema>): RecitationDetails {
  return {
    id: raw.id,
    code: raw.code ?? '',
    reciterCode: raw.reciter.code,
    reciterName: raw.reciter.name,
    riwayahCodes: raw.riwayahs.map((entry) => entry.code),
    qiraahCodes: raw.qiraahs,
    style: raw.style,
    hasAyahTimings: raw.has_ayah_timings,
    complete: raw.coverage.complete,
    surahs: raw.coverage.surahs,
    title: raw.title ?? null,
    audioBase: raw.audio?.base ?? null,
    filePatterns: raw.audio?.files ?? {},
  };
}

function toFile(raw: z.infer<typeof audioFileSchema> | undefined): AudioFileInfo | undefined {
  if (!raw) return undefined;
  return {
    url: raw.url,
    bytes: raw.bytes ?? null,
    sha256: raw.sha256 ?? null,
    bitrateKbps: raw.bitrate_kbps ?? null,
  };
}

function cacheKey(path: string): string {
  return `${CACHE_PREFIX}${path}`;
}

function readCache<T>(path: string, schema: z.ZodType<T>): T | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(cacheKey(path));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; value: unknown };
    if (!parsed || Date.now() - parsed.at > METADATA_TTL_MS) return null;
    const value = schema.safeParse(parsed.value);
    return value.success ? value.data : null;
  } catch {
    return null;
  }
}

function writeCache(path: string, value: unknown): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(cacheKey(path), JSON.stringify({ at: Date.now(), value }));
  } catch {
    // Quota or private mode: metadata caching is best-effort.
  }
}

export interface Mp3QuranClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  /** Poll interval for the server-side clip queue. */
  clipRetryMs?: number;
  maxClipRetries?: number;
  sleep?: (ms: number) => Promise<void>;
}

function encodeCode(code: string): string {
  return code
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export class Mp3QuranClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly clipRetryMs: number;
  private readonly maxClipRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly memory = new Map<string, unknown>();

  constructor(options: Mp3QuranClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? MP3QURAN_BASE;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.clipRetryMs = options.clipRetryMs ?? 1200;
    this.maxClipRetries = options.maxClipRetries ?? 5;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  private async request<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const key = cacheKey(path);
    if (this.memory.has(key)) return this.memory.get(key) as T;
    const cached = readCache(path, schema);
    if (cached) {
      this.memory.set(key, cached);
      return cached;
    }

    // Call fetch detached from `this`: browsers reject `fetch` when its
    // receiver is not the global object ("Illegal invocation").
    const fetchImpl = this.fetchImpl;
    let response: Response;
    try {
      response = await fetchImpl(`${this.baseUrl}${path}`, {
        headers: { Accept: 'application/json' },
      });
    } catch (error) {
      throw new Mp3QuranError(
        error instanceof Error ? error.message : 'تعذّر الاتصال بمصدر التلاوات',
      );
    }
    if (!response.ok) {
      let code = 'http';
      try {
        const body = (await response.json()) as { error?: { code?: string } };
        code = body.error?.code ?? code;
      } catch {
        // Keep the HTTP fallback.
      }
      throw new Mp3QuranError(`MP3Quran ${response.status}`, { status: response.status, code });
    }

    const json = (await response.json()) as unknown;
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new Mp3QuranError('استجابة MP3Quran غير متوقعة', { code: 'invalid-response' });
    }
    this.memory.set(key, parsed.data);
    writeCache(path, parsed.data);
    return parsed.data;
  }

  async listReciters(query = ''): Promise<ReciterSummary[]> {
    const params = new URLSearchParams({ all: 'true', locale: 'ar' });
    if (query.trim()) params.set('q', query.trim());
    const data = await this.request(
      `/reciters?${params.toString()}`,
      envelope(z.array(reciterSchema)),
    );
    return data.data.map(toReciter);
  }

  async listRecitations(reciterCode: string): Promise<RecitationSummary[]> {
    const params = new URLSearchParams({ reciter: reciterCode, all: 'true' });
    const data = await this.request(
      `/recitations?${params.toString()}`,
      envelope(z.array(recitationSchema)),
    );
    return data.data.map((entry) => toRecitation(entry));
  }

  async getRecitation(code: string): Promise<RecitationDetails> {
    const data = await this.request(`/recitations/${encodeCode(code)}`, envelope(recitationSchema));
    return toRecitation(data.data);
  }

  async getSurahAudio(code: string, surah: number): Promise<RecitationSurahAudio> {
    const data = await this.request(
      `/recitations/${encodeCode(code)}/surahs/${surah}`,
      envelope(surahAudioSchema),
    );
    const files: Partial<Record<AudioQuality, AudioFileInfo>> = {};
    for (const quality of ['original', 'mp3_64', 'opus_48'] as const) {
      const file = toFile(data.data.files[quality]);
      if (file) files[quality] = file;
    }
    return {
      surah: data.data.surah,
      durationMs: data.data.duration_ms ?? null,
      timings: data.data.timings,
      files,
    };
  }

  async getAyahTimings(code: string, surah: number): Promise<AyahTimings> {
    const data = await this.request(
      `/recitations/${encodeCode(code)}/surahs/${surah}/ayah-timings`,
      envelope(ayahTimingsSchema),
    );
    const ayahs: AyahTiming[] = data.data.ayahs
      .filter((entry) => entry.length >= 3)
      .map(([ayah, startMs, endMs]) => ({
        ayah: Number(ayah),
        startMs: Number(startMs),
        endMs: Number(endMs),
      }));
    return { surah: data.data.surah, complete: data.data.complete, ayahs };
  }

  /** Resolves the API's server-side ayah cut. The queue may answer 202. */
  async resolveClipUrl(code: string, surah: number, ayah: number): Promise<string> {
    const url = `${this.baseUrl}/recitations/${encodeCode(code)}/surahs/${surah}/clip?ayah=${ayah}`;
    for (let attempt = 0; attempt <= this.maxClipRetries; attempt += 1) {
      const fetchImpl = this.fetchImpl;
      let response: Response;
      try {
        response = await fetchImpl(url, {
          redirect: 'manual',
          headers: { Accept: 'audio/mpeg, application/json' },
        });
      } catch (error) {
        throw new Mp3QuranError(
          error instanceof Error ? error.message : 'تعذّر الاتصال بخادم المقاطع',
        );
      }
      if (response.status === 302 || response.status === 301 || response.status === 307) {
        const location = response.headers.get('Location');
        if (location) {
          try {
            return new URL(location, this.baseUrl).toString();
          } catch {
            return location;
          }
        }
      }
      if (response.status === 202) {
        const retryAfter = Number(response.headers.get('Retry-After'));
        const wait =
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : this.clipRetryMs;
        if (attempt < this.maxClipRetries) {
          await this.sleep(Math.min(wait, 5000));
          continue;
        }
        throw new Mp3QuranError('انتهت محاولات تجهيز المقطع', {
          status: 202,
          code: 'clip-timeout',
        });
      }
      if (response.status === 503) {
        const retryAfter = Number(response.headers.get('Retry-After'));
        if (attempt < this.maxClipRetries) {
          await this.sleep(
            Math.min(
              Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000,
              5000,
            ),
          );
          continue;
        }
      }
      if (response.status === 404) {
        throw new Mp3QuranError('لا يوجد تسجيل لهذه الآية', {
          status: 404,
          code: 'audio_missing',
        });
      }
      if (response.status === 200) {
        // Some deployments answer with the clip body directly.
        return url;
      }
      throw new Mp3QuranError(`تعذّر تجهيز المقطع (${response.status})`, {
        status: response.status,
        code: 'clip-failed',
      });
    }
    throw new Mp3QuranError('انتهت محاولات تجهيز المقطع', { code: 'clip-timeout' });
  }
}

let sharedClient: Mp3QuranClient | null = null;

export function getMp3QuranClient(): Mp3QuranClient {
  if (!sharedClient) sharedClient = new Mp3QuranClient();
  return sharedClient;
}
