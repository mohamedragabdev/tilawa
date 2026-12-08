import { db } from '@/infrastructure/db';
import type { AudioDownloadRecord } from '@/infrastructure/db/records';

export async function listAudioDownloads(): Promise<AudioDownloadRecord[]> {
  return db.audioDownloads.orderBy('createdAt').reverse().toArray();
}

export async function listAudioDownloadsForRecitation(
  recitationCode: string,
): Promise<AudioDownloadRecord[]> {
  return db.audioDownloads.where('recitationCode').equals(recitationCode).toArray();
}

export async function getAudioDownload(id: string): Promise<AudioDownloadRecord | undefined> {
  return db.audioDownloads.get(id);
}

/**
 * Finds a stored surah for this recitation even when the user switched the
 * preferred quality after downloading. Playback then uses the on-device file
 * instead of silently streaming (and failing offline).
 */
export async function findAudioDownload(
  recitationCode: string,
  surah: number,
): Promise<AudioDownloadRecord | undefined> {
  const rows = await db.audioDownloads.where('surah').equals(surah).toArray();
  return rows.find((row) => row.recitationCode === recitationCode);
}

export async function saveAudioDownload(record: AudioDownloadRecord): Promise<void> {
  await db.audioDownloads.put(record);
}

export async function deleteAudioDownload(id: string): Promise<void> {
  await db.audioDownloads.delete(id);
}

export async function totalAudioDownloadBytes(): Promise<number> {
  const rows = await db.audioDownloads.toArray();
  return rows.reduce((sum, row) => sum + row.bytes, 0);
}
