import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/infrastructure/db';
import { audioDb, audioDownloadId } from './audio-db';
import {
  downloadAudio,
  removeAudioDownload,
  type DownloadAudioInput,
} from './audio-download-service';

beforeEach(async () => {
  await audioDb.blobs.clear();
  await db.audioDownloads.clear();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await audioDb.blobs.clear();
  await db.audioDownloads.clear();
});

function bytesResponse(
  bytes: Uint8Array,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(init.headers ?? { 'Content-Length': String(bytes.byteLength) }),
    body: null,
    arrayBuffer: () => Promise.resolve(bytes.slice().buffer),
  } as unknown as Response;
}

function input(overrides: Partial<DownloadAudioInput> = {}): DownloadAudioInput {
  return {
    recitationCode: 'mahmoud-husary/r1',
    reciterName: 'محمود خليل الحصري',
    surah: 1,
    quality: 'original',
    url: 'https://cdn.example/001.mp3',
    fetchImpl: (() => bytesResponse(new Uint8Array([1, 2, 3, 4]))) as unknown as typeof fetch,
    ...overrides,
  };
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await webcrypto.subtle.digest('SHA-256', bytes.slice().buffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

describe('downloadAudio', () => {
  it('stores audio and metadata, reports progress, and keeps published timings', async () => {
    const progress: number[] = [];
    const record = await downloadAudio(
      input({
        timings: [
          { ayah: 1, startMs: 0, endMs: 1000 },
          { ayah: 2, startMs: 1000, endMs: 2500 },
        ],
        onProgress: (event) => progress.push(event.loaded),
      }),
    );

    expect(record).toMatchObject({
      id: audioDownloadId('mahmoud-husary/r1', 1, 'original'),
      bytes: 4,
      quality: 'original',
    });
    expect(record.timings).toEqual([
      { ayah: 1, startMs: 0, endMs: 1000 },
      { ayah: 2, startMs: 1000, endMs: 2500 },
    ]);
    expect(progress).toContain(4);
    // fake-indexeddb does not structured-clone jsdom Blobs, so assert the stored
    // record rather than the Blob payload; the browser path is exercised in E2E.
    expect(await audioDb.blobs.count()).toBe(1);
    expect(await db.audioDownloads.get(record.id)).toMatchObject({ surah: 1 });
  });

  it('returns an already downloaded file without touching the network', async () => {
    let calls = 0;
    const fetchImpl = (() => {
      calls += 1;
      return bytesResponse(new Uint8Array([9, 9]));
    }) as unknown as typeof fetch;

    const first = await downloadAudio(input({ fetchImpl }));
    const second = await downloadAudio(input({ fetchImpl }));

    expect(calls).toBe(1);
    expect(second.id).toBe(first.id);
  });

  it('maps HTTP failures to a network error with the status', async () => {
    await expect(
      downloadAudio(
        input({
          fetchImpl: (() =>
            bytesResponse(new Uint8Array(), { status: 404 })) as unknown as typeof fetch,
        }),
      ),
    ).rejects.toMatchObject({ code: 'network' });
  });

  it('maps an aborted signal to an aborted error', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      downloadAudio(
        input({
          signal: controller.signal,
          fetchImpl: ((): Response => {
            throw new DOMException('The operation was aborted.', 'AbortError');
          }) as unknown as typeof fetch,
        }),
      ),
    ).rejects.toMatchObject({ code: 'aborted' });
  });

  it('rejects a truncated file instead of storing a broken recording', async () => {
    await expect(
      downloadAudio(
        input({
          fetchImpl: (() =>
            bytesResponse(new Uint8Array([1, 2]), {
              headers: { 'Content-Length': '10' },
            })) as unknown as typeof fetch,
        }),
      ),
    ).rejects.toMatchObject({ code: 'integrity' });
    expect(await audioDb.blobs.count()).toBe(0);
    expect(await db.audioDownloads.count()).toBe(0);
  });

  it('rejects a checksum mismatch before saving', async () => {
    await expect(downloadAudio(input({ expectedSha256: 'deadbeef' }))).rejects.toMatchObject({
      code: 'integrity',
    });
    expect(await audioDb.blobs.count()).toBe(0);
  });

  it('accepts a matching checksum', async () => {
    const bytes = new Uint8Array([5, 6, 7]);
    const expected = await sha256Hex(bytes);
    const record = await downloadAudio(
      input({
        expectedSha256: expected,
        fetchImpl: (() => bytesResponse(bytes)) as unknown as typeof fetch,
      }),
    );
    expect(record.sha256).toBe(expected);
    expect(await audioDb.blobs.count()).toBe(1);
  });

  it('reports quota exhaustion and leaves no metadata behind', async () => {
    const quota = Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
    vi.spyOn(audioDb.blobs, 'put').mockRejectedValueOnce(quota);

    await expect(downloadAudio(input())).rejects.toMatchObject({ code: 'quota' });
    expect(await db.audioDownloads.count()).toBe(0);
  });

  it('removes both the blob and its metadata', async () => {
    const record = await downloadAudio(input());
    expect(await audioDb.blobs.get(record.id)).toBeDefined();

    await removeAudioDownload(record.id);

    expect(await audioDb.blobs.get(record.id)).toBeUndefined();
    expect(await db.audioDownloads.get(record.id)).toBeUndefined();
  });
});
