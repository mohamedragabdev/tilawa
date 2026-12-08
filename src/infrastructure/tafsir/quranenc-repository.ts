import { z } from 'zod';
import {
  TAFSIR_EDITIONS,
  TafsirUnavailableError,
  type TafsirEdition,
  type TafsirEntry,
  type TafsirRepository,
} from '@/domain/tafsir';

export const QURANENC_BASE = 'https://quranenc.com/api/v1/translation/aya';
export const TAFSIR_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CACHE_PREFIX = 'tilawa:tafsir:';

const responseSchema = z.object({
  result: z.object({
    id: z.union([z.string(), z.number()]),
    sura: z.union([z.string(), z.number()]),
    aya: z.union([z.string(), z.number()]),
    arabic_text: z.string(),
    translation: z.string(),
  }),
});

export interface QuranEncTafsirOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  storage?: Storage | null;
}

function cacheKey(edition: TafsirEdition, surah: number, ayah: number): string {
  return `${CACHE_PREFIX}${edition}:${surah}:${ayah}`;
}

function getStorage(explicit?: Storage | null): Storage | null {
  if (explicit !== undefined) return explicit;
  if (typeof localStorage === 'undefined') return null;
  return localStorage;
}

export class QuranEncTafsirRepository implements TafsirRepository {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly storage: Storage | null;
  private readonly memory = new Map<string, { entry: TafsirEntry; at: number }>();
  /** Deduplicates concurrent requests for the same verse (e.g. StrictMode). */
  private readonly inflight = new Map<string, Promise<TafsirEntry>>();

  constructor(options: QuranEncTafsirOptions = {}) {
    this.baseUrl = options.baseUrl ?? QURANENC_BASE;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => Date.now());
    this.storage = getStorage(options.storage);
  }

  private readCached(edition: TafsirEdition, surah: number, ayah: number): TafsirEntry | null {
    const key = cacheKey(edition, surah, ayah);
    const inMemory = this.memory.get(key);
    if (inMemory) {
      if (this.now() - inMemory.at <= TAFSIR_CACHE_TTL_MS) return inMemory.entry;
      this.memory.delete(key);
    }
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { at?: unknown; entry?: unknown };
      if (typeof parsed.at !== 'number' || this.now() - parsed.at > TAFSIR_CACHE_TTL_MS) {
        this.storage.removeItem(key);
        return null;
      }
      const entry = parsed.entry as TafsirEntry | undefined;
      if (!entry || entry.surah !== surah || entry.ayah !== ayah || !entry.text) return null;
      this.memory.set(key, { entry, at: parsed.at });
      return entry;
    } catch {
      return null;
    }
  }

  private writeCached(entry: TafsirEntry): void {
    const key = cacheKey(entry.edition, entry.surah, entry.ayah);
    this.memory.set(key, { entry, at: this.now() });
    if (!this.storage) return;
    try {
      this.storage.setItem(key, JSON.stringify({ at: this.now(), entry }));
    } catch {
      // Quota or private mode: memory caching still works for this session.
    }
  }

  peek(surah: number, ayah: number): TafsirEntry | null {
    return this.readCached('arabic_moyassar', surah, ayah);
  }

  async get(surah: number, ayah: number): Promise<TafsirEntry> {
    const cached = this.readCached('arabic_moyassar', surah, ayah);
    if (cached) return { ...cached, fromCache: true };

    const key = cacheKey('arabic_moyassar', surah, ayah);
    const pending = this.inflight.get(key);
    if (pending) return pending;

    const request = this.fetchVerse(surah, ayah).finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, request);
    return request;
  }

  private async fetchVerse(surah: number, ayah: number): Promise<TafsirEntry> {
    const edition = TAFSIR_EDITIONS.arabic_moyassar;
    const url = `${this.baseUrl}/arabic_moyassar/${surah}/${ayah}`;
    // Detached call: browsers reject `fetch` when invoked with a foreign receiver.
    const fetchImpl = this.fetchImpl;
    let response: Response;
    try {
      response = await fetchImpl(url, { headers: { Accept: 'application/json' } });
    } catch {
      throw new TafsirUnavailableError(
        'offline',
        'التفسير غير متاح دون اتصال، ولم تُخزَّن نسخة لهذه الآية بعد.',
      );
    }

    if (response.status === 404) {
      throw new TafsirUnavailableError('not-found', 'لا يوجد تفسير منشور لهذه الآية.');
    }
    if (!response.ok) {
      throw new TafsirUnavailableError(
        'invalid-response',
        `تعذّر جلب التفسير من المصدر (${response.status}).`,
      );
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new TafsirUnavailableError('invalid-response', 'استجابة التفسير ليست JSON صالحًا.');
    }
    const parsed = responseSchema.safeParse(json);
    if (!parsed.success) {
      throw new TafsirUnavailableError('invalid-response', 'استجابة التفسير غير متوقعة.');
    }
    const result = parsed.data.result;
    if (Number(result.sura) !== surah || Number(result.aya) !== ayah) {
      // The source returned a different verse: never show it against this ayah.
      throw new TafsirUnavailableError(
        'invalid-response',
        'التفسير المُعاد لا يطابق الآية المطلوبة.',
      );
    }
    if (!result.translation.trim()) {
      throw new TafsirUnavailableError('not-found', 'التفسير المُعاد فارغ.');
    }

    const entry: TafsirEntry = {
      surah,
      ayah,
      text: result.translation,
      edition: 'arabic_moyassar',
      sourceName: edition.publisher,
      sourceUrl: url,
      attribution: edition.attribution,
      version: edition.version,
      fetchedAt: new Date(this.now()).toISOString(),
      fromCache: false,
    };
    this.writeCached(entry);
    return entry;
  }

  clear(): Promise<void> {
    this.memory.clear();
    if (!this.storage) return Promise.resolve();
    const keys: string[] = [];
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (key?.startsWith(CACHE_PREFIX)) keys.push(key);
    }
    for (const key of keys) this.storage.removeItem(key);
    return Promise.resolve();
  }
}

let shared: TafsirRepository | null = null;

export function getTafsirRepository(): TafsirRepository {
  if (!shared) shared = new QuranEncTafsirRepository();
  return shared;
}
