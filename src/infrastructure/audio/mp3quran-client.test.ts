import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Mp3QuranClient, Mp3QuranError, MP3QURAN_BASE } from './mp3quran-client';

function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
) {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(init.headers ?? {}),
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

type Call = { url: string; init: RequestInit | undefined };

function clientWith(
  handler: (url: string) => Response | Promise<Response>,
  options: { maxClipRetries?: number; sleep?: () => Promise<void> } = {},
) {
  const calls: Call[] = [];
  const client = new Mp3QuranClient({
    fetchImpl: ((url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return handler(String(url));
    }) as unknown as typeof fetch,
    sleep: options.sleep ?? (() => Promise.resolve()),
    maxClipRetries: options.maxClipRetries ?? 2,
    clipRetryMs: 1,
  });
  return { client, calls };
}

const reciters = {
  data: [
    {
      id: 1,
      code: 'mahmoud-husary',
      name: 'محمود خليل الحصري',
      name_latin: 'Mahmoud Khalil Al-Husary',
      country: 'EG',
      recitation_count: 5,
      photo_url: null,
    },
  ],
};

const recitations = {
  data: [
    {
      id: 10,
      code: 'mahmoud-husary/r1',
      reciter: { id: 1, code: 'mahmoud-husary', name: 'محمود خليل الحصري' },
      riwayahs: [{ code: 'hafs_an_asim', qiraah: 'hafs', name: 'حفص عن عاصم' }],
      qiraahs: ['hafs'],
      style: 'murattal',
      has_ayah_timings: true,
      coverage: { complete: true, surahs: [1, 2, 3] },
      title: null,
      audio: { base: 'https://cdn.example/', files: { original: '001.mp3' } },
    },
  ],
};

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Mp3QuranClient', () => {
  it('lists and maps the real reciter catalogue with Arabic names', async () => {
    const { client, calls } = clientWith(() => jsonResponse(reciters));

    const list = await client.listReciters();

    expect(calls[0]?.url).toBe(`${MP3QURAN_BASE}/reciters?all=true&locale=ar`);
    expect(list).toEqual([
      {
        id: 1,
        code: 'mahmoud-husary',
        name: 'محمود خليل الحصري',
        nameLatin: 'Mahmoud Khalil Al-Husary',
        country: 'EG',
        recitationCount: 5,
        photoUrl: null,
      },
    ]);
  });

  it('adds the search query and keeps the Arabic locale', async () => {
    const { client, calls } = clientWith(() => jsonResponse(reciters));
    await client.listReciters('الحصري');
    expect(calls[0]?.url).toContain('q=%D8%A7%D9%84%D8%AD%D8%B5%D8%B1%D9%8A');
    expect(calls[0]?.url).toContain('locale=ar');
  });

  it('maps recitations with riwayah, style, coverage, and timings flag', async () => {
    const { client } = clientWith(() => jsonResponse(recitations));

    const [recitation] = await client.listRecitations('mahmoud-husary');

    expect(recitation).toMatchObject({
      id: 10,
      code: 'mahmoud-husary/r1',
      reciterName: 'محمود خليل الحصري',
      riwayahCodes: ['hafs_an_asim'],
      style: 'murattal',
      hasAyahTimings: true,
      complete: true,
      surahs: [1, 2, 3],
    });
  });

  it('throws a network error when the provider is unreachable', async () => {
    const { client } = clientWith(() => {
      throw new TypeError('fetch failed');
    });

    await expect(client.listReciters()).rejects.toMatchObject({
      name: 'Mp3QuranError',
      code: 'network',
      status: null,
    });
  });

  it('surfaces the provider error code and HTTP status', async () => {
    const { client } = clientWith(() =>
      jsonResponse({ error: { code: 'rate_limited' } }, { status: 429 }),
    );

    await expect(client.listReciters()).rejects.toMatchObject({
      code: 'rate_limited',
      status: 429,
    });
  });

  it('rejects an unexpected payload instead of rendering it', async () => {
    const { client } = clientWith(() => jsonResponse({ data: [{ broken: true }] }));
    await expect(client.listReciters()).rejects.toMatchObject({ code: 'invalid-response' });
  });

  it('parses published ayah timings and drops incomplete tuples', async () => {
    const { client, calls } = clientWith(() =>
      jsonResponse({
        data: {
          surah: 1,
          complete: true,
          ayahs: [
            [1, 0, 1000],
            [2, 1000, 2000],
            [3, 2000],
          ],
        },
      }),
    );

    const timings = await client.getAyahTimings('mahmoud-husary/r1', 1);

    expect(calls[0]?.url).toBe(
      `${MP3QURAN_BASE}/recitations/mahmoud-husary/r1/surahs/1/ayah-timings`,
    );
    expect(timings).toEqual({
      surah: 1,
      complete: true,
      ayahs: [
        { ayah: 1, startMs: 0, endMs: 1000 },
        { ayah: 2, startMs: 1000, endMs: 2000 },
      ],
    });
  });

  it('maps surah audio files with quality metadata', async () => {
    const { client } = clientWith(() =>
      jsonResponse({
        data: {
          surah: 1,
          duration_ms: 57_000,
          files: {
            original: { url: 'https://cdn/001.mp3', bytes: 1234, sha256: 'abc' },
            mp3_64: { url: 'https://cdn/001-64.mp3', bytes: 456 },
          },
        },
      }),
    );

    const audio = await client.getSurahAudio('mahmoud-husary/r1', 1);

    expect(audio.durationMs).toBe(57_000);
    expect(audio.files.original).toMatchObject({ url: 'https://cdn/001.mp3', bytes: 1234 });
    expect(audio.files.mp3_64?.url).toBe('https://cdn/001-64.mp3');
  });

  it('caches metadata in memory and across instances until the TTL expires', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    let calls = 0;
    const handler = () => {
      calls += 1;
      return jsonResponse(reciters);
    };

    const first = clientWith(handler);
    await first.client.listReciters();
    await first.client.listReciters();
    expect(calls).toBe(1);

    // A fresh instance reads the persisted metadata instead of refetching.
    const second = clientWith(handler);
    await second.client.listReciters();
    expect(calls).toBe(1);

    // Past the 6h TTL the stale entry is ignored and the source is asked again.
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000 + 6 * 60 * 60 * 1000 + 1);
    const third = clientWith(handler);
    await third.client.listReciters();
    expect(calls).toBe(2);
  });

  it('resolves a queued clip redirect without inventing audio', async () => {
    const { client, calls } = clientWith(() =>
      jsonResponse({}, { status: 302, headers: { Location: 'https://cdn.example/clip.mp3' } }),
    );

    const url = await client.resolveClipUrl('mahmoud-husary/r1', 1, 2);

    expect(url).toBe('https://cdn.example/clip.mp3');
    expect(calls[0]?.url).toContain('/surahs/1/clip?ayah=2');
  });

  it('gives up after the configured clip retries instead of guessing a timestamp', async () => {
    let calls = 0;
    const { client } = clientWith(
      () => {
        calls += 1;
        return jsonResponse(
          { data: { status: 'queued' } },
          { status: 202, headers: { 'Retry-After': '1' } },
        );
      },
      { maxClipRetries: 2 },
    );

    await expect(client.resolveClipUrl('mahmoud-husary/r1', 1, 2)).rejects.toMatchObject({
      code: 'clip-timeout',
    });
    expect(calls).toBe(3);
  });

  it('reports a missing recording as audio_missing', async () => {
    const { client } = clientWith(() => jsonResponse({}, { status: 404 }));
    await expect(client.resolveClipUrl('mahmoud-husary/r1', 1, 2)).rejects.toMatchObject({
      code: 'audio_missing',
      status: 404,
    });
  });

  it('uses the clip URL directly when the server returns the body', async () => {
    const { client } = clientWith(() => jsonResponse({}, { status: 200 }));
    const url = await client.resolveClipUrl('mahmoud-husary/r1', 1, 2);
    expect(url).toContain('/surahs/1/clip?ayah=2');
  });

  it('invokes the fetch implementation without a foreign receiver', async () => {
    const client = new Mp3QuranClient({
      fetchImpl: function (this: unknown) {
        // Browsers throw "Illegal invocation" when `fetch` is called as a method
        // of an arbitrary object; the client must call it detached.
        expect(this).toBeUndefined();
        return Promise.resolve(jsonResponse(reciters));
      } as unknown as typeof fetch,
      sleep: () => Promise.resolve(),
    });

    await client.listReciters();
  });

  it('is an Mp3QuranError instance with a readable name', async () => {
    const { client } = clientWith(() => {
      throw new TypeError('offline');
    });
    await expect(client.listReciters()).rejects.toBeInstanceOf(Mp3QuranError);
  });
});
