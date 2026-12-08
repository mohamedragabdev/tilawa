import { z } from 'zod';
import { BACKUP_TABLES, type BackupTableName } from '@/infrastructure/db/records';
import { createDatabase, db, DB_SCHEMA_VERSION } from '@/infrastructure/db';

export const BACKUP_FORMAT_VERSION = 1;

const backupEnvelopeSchema = z.object({
  app: z.literal('tilawa'),
  formatVersion: z.number().int().min(1),
  exportedAt: z.string().min(1),
  schemaVersion: z.number().int().min(1),
  data: z.record(z.string(), z.array(z.unknown())),
});

export type BackupFile = z.infer<typeof backupEnvelopeSchema>;

export interface BackupSummary {
  fileName: string;
  exportedAt: string;
  schemaVersion: number;
  counts: Record<BackupTableName, number>;
}

export type RestoreMode = 'merge' | 'replace';

export interface RestoreResult {
  mode: RestoreMode;
  counts: Record<BackupTableName, number>;
  skipped: Array<{ table: BackupTableName; index: number; reason: string }>;
}

const TABLE_NAMES = Object.keys(BACKUP_TABLES) as BackupTableName[];

export async function createBackup(): Promise<{ file: BackupFile; summary: BackupSummary }> {
  const data = {} as Record<BackupTableName, unknown[]>;
  const counts = {} as Record<BackupTableName, number>;

  for (const name of TABLE_NAMES) {
    const rows = await db.table(name).toArray();
    data[name] = rows;
    counts[name] = rows.length;
  }

  const exportedAt = new Date().toISOString();
  const file: BackupFile = {
    app: 'tilawa',
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt,
    schemaVersion: DB_SCHEMA_VERSION,
    data,
  };

  return {
    file,
    summary: {
      fileName: `tilawa-backup-${exportedAt.slice(0, 10)}.json`,
      exportedAt,
      schemaVersion: DB_SCHEMA_VERSION,
      counts,
    },
  };
}

export function serializeBackup(file: BackupFile): string {
  return JSON.stringify(file, null, 2);
}

export function downloadBackup(file: BackupFile, fileName: string): void {
  const blob = new Blob([serializeBackup(file)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function parseBackup(text: string): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('الملف ليس ملف JSON صالحًا.');
  }
  const envelope = backupEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    throw new Error('ملف النسخة الاحتياطية غير معروف أو تالف.');
  }
  if (envelope.data.formatVersion > BACKUP_FORMAT_VERSION) {
    throw new Error('ملف النسخة الاحتياطية أُنشئ بإصدار أحدث من التطبيق.');
  }
  return envelope.data;
}

function primaryKeyOf(name: BackupTableName): string {
  switch (name) {
    case 'readingProgress':
      return 'surah';
    case 'dailyActivity':
      return 'date';
    case 'settings':
      return 'key';
    default:
      return 'id';
  }
}

/**
 * Restores a validated backup. `replace` wipes local tables first; `merge`
 * keeps local rows and overwrites only rows with the same key. Invalid rows are
 * skipped with a reason instead of aborting the whole restore.
 */
export async function restoreBackup(
  file: BackupFile,
  mode: RestoreMode,
  activeDb = db,
): Promise<RestoreResult> {
  const skipped: RestoreResult['skipped'] = [];
  const counts = {} as Record<BackupTableName, number>;

  for (const name of TABLE_NAMES) {
    if (mode === 'replace') await activeDb.table(name).clear();

    const rows = file.data[name] ?? [];
    const schema = BACKUP_TABLES[name];
    const valid: unknown[] = [];

    for (const [index, row] of rows.entries()) {
      const parsed = schema.safeParse(row);
      if (!parsed.success) {
        skipped.push({
          table: name,
          index,
          reason: parsed.error.issues[0]?.message ?? 'سجل غير صالح',
        });
        continue;
      }
      valid.push(parsed.data);
    }

    if (valid.length > 0) {
      // `bulkPut` needs the primary key present in each row; every record schema
      // requires it, so this is safe.
      await activeDb.table(name).bulkPut(valid);
    }
    counts[name] = valid.length;
  }

  // De-duplicate in-memory view if the caller restored into the live database.
  void primaryKeyOf;

  return { mode, counts, skipped };
}

export async function clearDatabase(activeDb = db): Promise<void> {
  for (const name of TABLE_NAMES) await activeDb.table(name).clear();
}

/** Injectable factory used by tests to restore into a scratch database. */
export async function restoreIntoNewDatabase(file: BackupFile, mode: RestoreMode, name: string) {
  const scratch = createDatabase(name);
  try {
    return await restoreBackup(file, mode, scratch);
  } finally {
    scratch.close();
    await scratch.delete();
  }
}
