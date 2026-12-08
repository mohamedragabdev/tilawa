import { describe, expect, it } from 'vitest';
import {
  QURANENC_BASE,
  QuranEncTafsirRepository,
  TAFSIR_CACHE_TTL_MS,
} from './quranenc-repository';

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

function responseFor(body: unknown, init: { status?: number } = {}): Response {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as unknown as Response;
}

function verse(surah: number, ayah: number, translation = 'تفسير الآية') {
  return {
    result: {
      id: 1,
      sura: surah,
      aya: ayah,
      arabic_text: 'نص الآية',
      translation,
    },
  };
}

describe('QuranEncTafsirRepository', () => {
  it('fetches the requested verse from QuranEnc and keeps attribution and version', async () => {
    const requests: string[] = [];
    const repo = new QuranEncTafsirRepository({
      storage: new MemoryStorage(),
      fetchImpl: ((url: string) => {
        requests.push(String(url));
        return responseFor(verse(2, 255, 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ'));
      }) as unknown as typeof fetch,
    });

    const entry = await repo.get(2, 255);

    expect(requests).toEqual([`${QURANENC_BASE}/arabic_moyassar/2/255`]);
    expect(entry).toMatchObject({
      surah: 2,
      ayah: 255,
      text: 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ',
      edition: 'arabic_moyassar',
      version: '1.0.1',
      fromCache: false,
    });
    expect(entry.attribution).toContain('QuranEnc');
    expect(entry.sourceName).toContain('مجمع الملك فهد');
    expect(entry.sourceUrl).toBe(`${QURANENC_BASE}/arabic_moyassar/2/255`);
  });

  it('refuses a response whose verse does not match the request', async () => {
    const repo = new QuranEncTafsirRepository({
      storage: new MemoryStorage(),
      fetchImpl: (() => responseFor(verse(2, 256))) as unknown as typeof fetch,
    });

    await expect(repo.get(2, 255)).rejects.toMatchObject({ code: 'invalid-response' });
  });

  it('reports an empty translation as not found instead of showing blank content', async () => {
    const repo = new QuranEncTafsirRepository({
      storage: new MemoryStorage(),
      fetchImpl: (() => responseFor(verse(1, 1, '   '))) as unknown as typeof fetch,
    });

    await expect(repo.get(1, 1)).rejects.toMatchObject({ code: 'not-found' });
  });

  it('maps HTTP 404 and unexpected payloads to explicit errors', async () => {
    const notFound = new QuranEncTafsirRepository({
      storage: new MemoryStorage(),
      fetchImpl: (() => responseFor({}, { status: 404 })) as unknown as typeof fetch,
    });
    await expect(notFound.get(1, 1)).rejects.toMatchObject({ code: 'not-found' });

    const invalid = new QuranEncTafsirRepository({
      storage: new MemoryStorage(),
      fetchImpl: (() => responseFor({ result: null })) as unknown as typeof fetch,
    });
    await expect(invalid.get(1, 1)).rejects.toMatchObject({ code: 'invalid-response' });
  });

  it('reports offline when the network throws and nothing is cached', async () => {
    const repo = new QuranEncTafsirRepository({
      storage: new MemoryStorage(),
      fetchImpl: ((): Response => {
        throw new TypeError('offline');
      }) as unknown as typeof fetch,
    });

    await expect(repo.get(1, 1)).rejects.toMatchObject({ code: 'offline' });
    expect(repo.peek(1, 1)).toBeNull();
  });

  it('caches a fetched verse and does not request it twice', async () => {
    let calls = 0;
    const repo = new QuranEncTafsirRepository({
      storage: new MemoryStorage(),
      fetchImpl: (() => {
        calls += 1;
        return responseFor(verse(1, 1));
      }) as unknown as typeof fetch,
    });

    const first = await repo.get(1, 1);
    const second = await repo.get(1, 1);

    expect(calls).toBe(1);
    expect(first.fromCache).toBe(false);
    expect(second).toMatchObject({ fromCache: true, text: first.text });
  });

  it('expires cached tafsir after the TTL and refetches', async () => {
    let now = 1_700_000_000_000;
    let calls = 0;
    const storage = new MemoryStorage();
    const repo = new QuranEncTafsirRepository({
      storage,
      now: () => now,
      fetchImpl: (() => {
        calls += 1;
        return responseFor(verse(1, 1, `نسخة ${calls}`));
      }) as unknown as typeof fetch,
    });

    await repo.get(1, 1);
    now += TAFSIR_CACHE_TTL_MS - 1;
    expect((await repo.get(1, 1)).fromCache).toBe(true);
    expect(calls).toBe(1);

    now += 2;
    const refreshed = await repo.get(1, 1);
    expect(calls).toBe(2);
    expect(refreshed.fromCache).toBe(false);
    expect(refreshed.text).toBe('نسخة 2');
  });

  it('shares cached tafsir through storage between repository instances', async () => {
    const storage = new MemoryStorage();
    let calls = 0;
    const fetchImpl = (() => {
      calls += 1;
      return responseFor(verse(3, 7));
    }) as unknown as typeof fetch;

    const first = new QuranEncTafsirRepository({ storage, fetchImpl });
    await first.get(3, 7);

    const second = new QuranEncTafsirRepository({ storage, fetchImpl });
    const cached = await second.get(3, 7);

    expect(calls).toBe(1);
    expect(cached.fromCache).toBe(true);
    expect(second.peek(3, 7)?.surah).toBe(3);
  });

  it('invokes the fetch implementation without a foreign receiver', async () => {
    const repo = new QuranEncTafsirRepository({
      storage: new MemoryStorage(),
      fetchImpl: function (this: unknown) {
        // Browsers throw "Illegal invocation" when `fetch` is called as a method
        // of an arbitrary object; the repository must call it detached.
        expect(this).toBeUndefined();
        return Promise.resolve(responseFor(verse(1, 1)));
      } as unknown as typeof fetch,
    });

    await repo.get(1, 1);
  });

  it('clears both memory and persisted cache', async () => {
    const storage = new MemoryStorage();
    const repo = new QuranEncTafsirRepository({
      storage,
      fetchImpl: (() => responseFor(verse(1, 1))) as unknown as typeof fetch,
    });

    await repo.get(1, 1);
    await repo.clear();

    expect(repo.peek(1, 1)).toBeNull();
    expect(storage.length).toBe(0);
  });
});
