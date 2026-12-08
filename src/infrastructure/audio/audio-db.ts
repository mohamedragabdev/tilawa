import Dexie, { type Table } from 'dexie';

export const AUDIO_DB_NAME = 'tilawa-audio';

export interface AudioBlobRecord {
  id: string;
  blob: Blob;
  bytes: number;
  createdAt: string;
}

/**
 * Audio payloads live in their own database on purpose:
 * - a full recitation can be hundreds of megabytes,
 * - JSON backups must never include it,
 * - listing downloads must not deserialize blobs.
 */
export class AudioDatabase extends Dexie {
  blobs!: Table<AudioBlobRecord, string>;

  constructor(name = AUDIO_DB_NAME) {
    super(name);
    this.version(1).stores({ blobs: 'id, createdAt' });
  }
}

export const audioDb = new AudioDatabase();

export function createAudioDatabase(name: string): AudioDatabase {
  return new AudioDatabase(name);
}

export function audioDownloadId(recitationCode: string, surah: number, quality: string): string {
  return `${recitationCode}::${surah}::${quality}`;
}
