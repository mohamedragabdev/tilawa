import { afterEach, describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT_VERSION,
  parseBackup,
  restoreBackup,
  serializeBackup,
  type BackupFile,
} from './backup-service';
import { createDatabase } from '@/infrastructure/db';
import { DB_SCHEMA_VERSION, type TilawaDatabase } from '@/infrastructure/db/db';
import type { BackupTableName } from '@/infrastructure/db/records';

const NOW = '2026-05-20T09:00:00.000Z';

function emptyData(): Record<string, unknown[]> {
  return Object.fromEntries(
    [
      'settings',
      'bookmarks',
      'readingProgress',
      'readingHistory',
      'recitationSessions',
      'memorizationTests',
      'hifzTracks',
      'memorizedAyahs',
      'plans',
      'planTasks',
      'revisionCards',
      'revisionLogs',
      'dailyActivity',
    ].map((name) => [name, []]),
  );
}

function fixture(): BackupFile {
  const data = emptyData();
  data.settings = [
    { key: 'settings', value: { theme: 'dark' }, updatedAt: NOW },
    { key: 'broken', value: null },
  ];
  data.bookmarks = [
    { id: 'bm1', surah: 2, ayah: 255, page: 42, note: null, createdAt: NOW },
    { id: 'bm2', surah: 2, ayah: 256, note: null, createdAt: NOW },
  ];
  data.readingProgress = [{ surah: 2, ayah: 255, page: 42, updatedAt: NOW }];
  data.dailyActivity = [
    {
      date: '2026-05-20',
      readingPositions: 3,
      recitationSeconds: 120,
      reviewCount: 1,
      sessionCount: 1,
      testCount: 0,
      studyCount: 0,
      updatedAt: NOW,
    },
  ];
  return {
    app: 'tilawa',
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: NOW,
    schemaVersion: DB_SCHEMA_VERSION,
    data,
  };
}

let scratch: TilawaDatabase | null = null;
const SCRATCH_NAME = `tilawa-backup-test-${Math.random().toString(36).slice(2)}`;

function database(): TilawaDatabase {
  scratch ??= createDatabase(SCRATCH_NAME);
  return scratch;
}

afterEach(async () => {
  if (scratch) {
    scratch.close();
    await scratch.delete();
    scratch = null;
  }
});

describe('parseBackup', () => {
  it('accepts a well-formed envelope', () => {
    const parsed = parseBackup(serializeBackup(fixture()));
    expect(parsed.app).toBe('tilawa');
    expect(parsed.formatVersion).toBe(BACKUP_FORMAT_VERSION);
    expect(parsed.schemaVersion).toBe(DB_SCHEMA_VERSION);
  });

  it('rejects malformed JSON, foreign files, and newer formats', () => {
    expect(() => parseBackup('{not json')).toThrow(/JSON/);
    expect(() => parseBackup(JSON.stringify({ app: 'other' }))).toThrow(/غير معروف/);
    expect(() =>
      parseBackup(JSON.stringify({ ...fixture(), formatVersion: BACKUP_FORMAT_VERSION + 1 })),
    ).toThrow(/أحدث/);
    expect(() =>
      parseBackup(JSON.stringify({ ...fixture(), exportedAt: 'not-a-date' })),
    ).not.toThrow();
  });
});

describe('restoreBackup', () => {
  it('imports valid rows and skips invalid ones with reasons', async () => {
    const result = await restoreBackup(fixture(), 'merge', database());
    expect(result.counts.bookmarks).toBe(1);
    expect(result.counts.settings).toBe(1);
    expect(result.counts.readingProgress).toBe(1);
    expect(result.counts.dailyActivity).toBe(1);
    expect(result.skipped).toHaveLength(2);
    expect(result.skipped.map((skip) => skip.table)).toEqual(['settings', 'bookmarks']);
    expect(result.skipped[1]?.index).toBe(1);

    const db = database();
    expect(await db.bookmarks.count()).toBe(1);
    expect(await db.readingProgress.get(2)).toMatchObject({ ayah: 255 });
    expect(await db.dailyActivity.get('2026-05-20')).toMatchObject({ readingPositions: 3 });
  });

  it('merges over existing rows that share a primary key', async () => {
    const db = database();
    await db.bookmarks.put({
      id: 'bm1',
      surah: 1,
      ayah: 1,
      page: 1,
      note: 'قديم',
      createdAt: NOW,
    });
    await db.bookmarks.put({
      id: 'local',
      surah: 3,
      ayah: 1,
      page: 50,
      note: null,
      createdAt: NOW,
    });

    const result = await restoreBackup(fixture(), 'merge', db);
    expect(result.counts.bookmarks).toBe(1);
    expect(await db.bookmarks.count()).toBe(2);
    expect(await db.bookmarks.get('bm1')).toMatchObject({ note: null, page: 42 });
  });

  it('replaces all rows in replace mode', async () => {
    const db = database();
    await db.bookmarks.put({
      id: 'local',
      surah: 3,
      ayah: 1,
      page: 50,
      note: null,
      createdAt: NOW,
    });
    await restoreBackup(fixture(), 'replace', db);
    expect(await db.bookmarks.count()).toBe(1);
    expect(await db.bookmarks.get('local')).toBeUndefined();
  });

  it('returns zero counts for a backup with empty tables', async () => {
    const file = { ...fixture(), data: emptyData() };
    const result = await restoreBackup(file, 'merge', database());
    expect(Object.values(result.counts).every((value) => value === 0)).toBe(true);
    expect(result.skipped).toEqual([]);
  });

  it('handles missing table arrays as empty', async () => {
    const file = { ...fixture(), data: {} };
    const result = await restoreBackup(file, 'merge', database());
    expect(Object.keys(result.counts)).toHaveLength(13);
    expect(result.counts.bookmarks).toBe(0);
    expect(result.skipped).toEqual([]);
  });
});

describe('round-trip', () => {
  it('serializes every table name', () => {
    const parsed = parseBackup(serializeBackup(fixture()));
    const names = Object.keys(parsed.data) as BackupTableName[];
    expect(names).toHaveLength(13);
    expect(names).toContain('dailyActivity');
  });
});
