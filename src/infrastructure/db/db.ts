import Dexie, { type Table } from 'dexie';
import { toDateKey } from '@/lib/date';
import type {
  AudioDownloadRecord,
  BookmarkRecord,
  DailyActivityRecord,
  HifzTrackRecord,
  MemorizationTestRecord,
  MemorizedAyahRecord,
  PlanRecord,
  PlanTaskRecord,
  ReadingHistoryRecord,
  ReadingProgressRecord,
  RecitationSessionRecord,
  RevisionCardRecord,
  RevisionLogRecord,
  SettingRecord,
} from './records';

export const DB_NAME = 'tilawa';
export const DB_SCHEMA_VERSION = 3;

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

const V3_STORES = {
  ...V2_STORES,
  // Audio metadata only. The audio blobs live in a separate IndexedDB database
  // (`tilawa-audio`) so exports, migrations and table scans never load megabytes
  // of audio. This table is deliberately excluded from BACKUP_TABLES.
  audioDownloads: 'id, recitationCode, surah, createdAt',
};

export class TilawaDatabase extends Dexie {
  settings!: Table<SettingRecord, string>;
  bookmarks!: Table<BookmarkRecord, string>;
  readingProgress!: Table<ReadingProgressRecord, number>;
  readingHistory!: Table<ReadingHistoryRecord, string>;
  recitationSessions!: Table<RecitationSessionRecord, string>;
  memorizationTests!: Table<MemorizationTestRecord, string>;
  hifzTracks!: Table<HifzTrackRecord, string>;
  memorizedAyahs!: Table<MemorizedAyahRecord, string>;
  plans!: Table<PlanRecord, string>;
  planTasks!: Table<PlanTaskRecord, string>;
  revisionCards!: Table<RevisionCardRecord, string>;
  revisionLogs!: Table<RevisionLogRecord, string>;
  dailyActivity!: Table<DailyActivityRecord, string>;
  audioDownloads!: Table<AudioDownloadRecord, string>;

  constructor(name = DB_NAME) {
    super(name);

    // v1 — initial local-first schema.
    this.version(1).stores(V1_STORES);

    // v2 — activity calendar for streak and analytics. Existing sessions,
    // reading positions, reviews and tests are backfilled so no history is lost.
    this.version(2)
      .stores(V2_STORES)
      .upgrade(async (transaction) => {
        const activity = new Map<string, DailyActivityRecord>();
        const bump = (iso: string, patch: Partial<DailyActivityRecord>) => {
          const date = toDateKey(new Date(iso));
          const current =
            activity.get(date) ??
            ({
              date,
              readingPositions: 0,
              recitationSeconds: 0,
              reviewCount: 0,
              sessionCount: 0,
              testCount: 0,
              studyCount: 0,
              updatedAt: new Date().toISOString(),
            } satisfies DailyActivityRecord);
          current.readingPositions += patch.readingPositions ?? 0;
          current.recitationSeconds += patch.recitationSeconds ?? 0;
          current.reviewCount += patch.reviewCount ?? 0;
          current.sessionCount += patch.sessionCount ?? 0;
          current.testCount += patch.testCount ?? 0;
          current.studyCount += patch.studyCount ?? 0;
          activity.set(date, current);
        };

        const sessions = await transaction
          .table<RecitationSessionRecord>('recitationSessions')
          .toArray();
        for (const session of sessions) {
          bump(session.startedAt, {
            sessionCount: 1,
            recitationSeconds: Math.round(session.durationMs / 1000),
          });
        }
        const reading = await transaction.table<ReadingHistoryRecord>('readingHistory').toArray();
        for (const entry of reading) bump(entry.at, { readingPositions: 1 });
        const reviews = await transaction.table<RevisionLogRecord>('revisionLogs').toArray();
        for (const review of reviews) bump(review.reviewedAt, { reviewCount: 1 });
        const tests = await transaction
          .table<MemorizationTestRecord>('memorizationTests')
          .toArray();
        for (const test of tests) bump(test.createdAt, { testCount: 1 });

        if (activity.size > 0) {
          await transaction
            .table<DailyActivityRecord>('dailyActivity')
            .bulkPut(Array.from(activity.values()));
        }
      });

    // v3 — audio download metadata. The record payloads gain optional fields
    // (see memorizationTestSchema) but no existing index changes, so old rows
    // remain valid without a data rewrite.
    this.version(3).stores(V3_STORES);

    this.on('populate', () => {
      // A fresh install has no rows; defaults live in the settings domain.
    });
  }
}

export const db = new TilawaDatabase();

export function createDatabase(name: string): TilawaDatabase {
  return new TilawaDatabase(name);
}
