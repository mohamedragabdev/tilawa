import { db } from '../db';
import type { HifzTrackRecord, MemorizedAyahRecord } from '../records';

export async function listTracks(): Promise<HifzTrackRecord[]> {
  return db.hifzTracks.orderBy('createdAt').reverse().toArray();
}

export async function listActiveTracks(): Promise<HifzTrackRecord[]> {
  const tracks = await db.hifzTracks.where('status').equals('active').toArray();
  return tracks.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getTrack(id: string): Promise<HifzTrackRecord | undefined> {
  return db.hifzTracks.get(id);
}

export async function saveTrack(record: HifzTrackRecord): Promise<void> {
  await db.hifzTracks.put(record);
}

export async function deleteTrack(id: string): Promise<void> {
  await db.hifzTracks.delete(id);
  await db.memorizedAyahs.where('trackId').equals(id).delete();
}

export async function listMemorized(): Promise<MemorizedAyahRecord[]> {
  return db.memorizedAyahs.toArray();
}

export async function listMemorizedForTrack(trackId: string): Promise<MemorizedAyahRecord[]> {
  return db.memorizedAyahs.where('trackId').equals(trackId).toArray();
}

export async function listMemorizedForSurah(surah: number): Promise<MemorizedAyahRecord[]> {
  return db.memorizedAyahs.where('surah').equals(surah).toArray();
}

export async function getMemorized(
  surah: number,
  ayah: number,
): Promise<MemorizedAyahRecord | undefined> {
  return db.memorizedAyahs.get(`${surah}:${ayah}`);
}

export async function markAyahMemorized(record: MemorizedAyahRecord): Promise<void> {
  await db.memorizedAyahs.put(record);
}

export async function unmarkAyah(surah: number, ayah: number): Promise<void> {
  await db.memorizedAyahs.delete(`${surah}:${ayah}`);
}

export async function countMemorized(): Promise<number> {
  return db.memorizedAyahs.count();
}
