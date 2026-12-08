import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, DB_SCHEMA_VERSION } from './db';

/**
 * These tests open databases written by the previous schema versions and check
 * that upgrading to the current version preserves every row and backfills what
 * the new version promises. They are the guard against silent data loss in a
 * local-first app where IndexedDB is the only storage.
 */

const V1_STORES = {
  settings: 'key',
  bookmarks: 'id, surah, ayah, createdAt',
  readingProgress: 'surah, updatedAt',
  readingHistory: 'id, surah, at',
  recitationSessions: 'id, startedAt, mode, surah, trackId',
  memorizationTests: 'id, createdAt, surah, trackId',
  hifzTracks: 'id, status, createdAt',
  memorizedAyahs: 'id, surah, trackId, source',
  plans: 'id, status, startDate, createdAt',
  planTasks: 'id, planId, date, status, [planId+date], [planId+status]',
  revisionCards: 'id, status, dueAt, surah, [status+dueAt]',
  revisionLogs: 'id, cardId, reviewedAt',
};

const V2_STORES = {
  ...V1_STORES,
  dailyActivity: 'date, updatedAt',
};

const NOW = '2026-05-20T09:00:00.000Z';
const DAY = '2026-05-20';

const names: string[] = [];

function uniqueName(): string {
  const name = `tilawa-migration-test-${Math.random().toString(36).slice(2)}`;
  names.push(name);
  return name;
}

afterEach(async () => {
  await Promise.all(names.splice(0).map((name) => Dexie.delete(name)));
});

describe('database migrations', () => {
  it('upgrades a v2 database without losing rows and adds audio metadata', async () => {
    const name = uniqueName();

    const v2 = new Dexie(name);
    v2.version(1).stores(V1_STORES);
    v2.version(2).stores(V2_STORES);
    await v2.open();

    await v2.table('settings').put({
      key: 'settings',
      value: { theme: 'dark', lastSurah: 2 },
      updatedAt: NOW,
    });
    await v2.table('bookmarks').put({
      id: 'bm1',
      surah: 2,
      ayah: 255,
      page: 42,
      note: 'آية الكرسي',
      createdAt: NOW,
    });
    await v2.table('memorizationTests').put({
      id: 'test1',
      surah: 1,
      fromAyah: 1,
      toAyah: 7,
      wordCount: 29,
      wordsRecited: 29,
      accuracy: 100,
      threshold: 90,
      passed: true,
      recognized: true,
      durationMs: 42_000,
      createdAt: NOW,
      trackId: null,
    });
    v2.close();

    const db = createDatabase(name);
    try {
      expect(db.verno).toBe(DB_SCHEMA_VERSION);

      expect(await db.bookmarks.count()).toBe(1);
      const bookmark = await db.bookmarks.get('bm1');
      expect(bookmark).toMatchObject({ surah: 2, ayah: 255, note: 'آية الكرسي' });

      expect(await db.memorizationTests.count()).toBe(1);
      expect((await db.memorizationTests.get('test1'))?.passed).toBe(true);

      const setting = await db.settings.get('settings');
      expect(setting?.value).toMatchObject({ theme: 'dark', lastSurah: 2 });

      // The new table exists and is empty; no audio is invented by a migration.
      expect(await db.audioDownloads.count()).toBe(0);
      await db.audioDownloads.put({
        id: 'dl1',
        recitationCode: 'mahmoud-husary/r1',
        reciterName: 'محمود خليل الحصري',
        surah: 1,
        quality: 'original',
        bytes: 1024,
        sha256: null,
        timings: [{ ayah: 1, startMs: 0, endMs: 1000 }],
        createdAt: NOW,
      });
      expect(await db.audioDownloads.count()).toBe(1);
    } finally {
      db.close();
    }
  });

  it('upgrades a v1 database and backfills daily activity from real rows', async () => {
    const name = uniqueName();

    const v1 = new Dexie(name);
    v1.version(1).stores(V1_STORES);
    await v1.open();

    await v1.table('recitationSessions').put({
      id: 's1',
      startedAt: NOW,
      durationMs: 90_000,
      mode: 'free',
      surah: 1,
    });
    await v1.table('readingHistory').put({ id: 'r1', surah: 2, ayah: 1, at: NOW });
    await v1.table('revisionLogs').put({ id: 'rl1', cardId: 'c1', reviewedAt: NOW });
    await v1.table('memorizationTests').put({
      id: 't1',
      surah: 1,
      fromAyah: 1,
      toAyah: 7,
      createdAt: NOW,
    });
    v1.close();

    const db = createDatabase(name);
    try {
      expect(db.verno).toBe(DB_SCHEMA_VERSION);

      // Nothing from v1 was dropped.
      expect(await db.recitationSessions.count()).toBe(1);
      expect(await db.readingHistory.count()).toBe(1);
      expect(await db.revisionLogs.count()).toBe(1);
      expect(await db.memorizationTests.count()).toBe(1);

      const activity = await db.dailyActivity.get(DAY);
      expect(activity).toMatchObject({
        date: DAY,
        readingPositions: 1,
        recitationSeconds: 90,
        reviewCount: 1,
        sessionCount: 1,
        testCount: 1,
      });
    } finally {
      db.close();
    }
  });
});
