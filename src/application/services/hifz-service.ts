import type { QuranIndex } from '@/domain/quran';
import { suggestDailyAyahs, trackProgress } from '@/domain/hifz/progress';
import { todayKey } from '@/lib/date';
import { newId } from '@/lib/id';
import type { HifzTrackRecord, MemorizedAyahRecord } from '@/infrastructure/db/records';
import {
  getMemorized,
  getTrack,
  listMemorized,
  markAyahMemorized,
  saveTrack,
  unmarkAyah,
} from '@/infrastructure/db/repositories/hifz-repository';

export interface CreateTrackInput {
  name: string;
  surah: number;
  fromAyah: number;
  toAyah: number;
  targetDate: string | null;
  studyDays: number[];
  dailyAyahs?: number;
}

export async function createTrack(
  input: CreateTrackInput,
  qi: QuranIndex,
): Promise<HifzTrackRecord> {
  const surah = qi.requireSurah(input.surah);
  if (input.fromAyah < 1 || input.toAyah > surah.ayahs || input.fromAyah > input.toAyah) {
    throw new Error('نطاق الحفظ غير صالح.');
  }
  if (input.studyDays.length === 0) throw new Error('اختر يومًا واحدًا على الأقل.');

  const memorized = await listMemorized();
  const remaining = trackProgress(
    {
      surah: input.surah,
      fromAyah: input.fromAyah,
      toAyah: input.toAyah,
      targetDate: input.targetDate,
      studyDays: input.studyDays,
    },
    memorized,
  ).remaining;

  const dailyAyahs =
    input.dailyAyahs ??
    Math.min(
      50,
      Math.max(
        1,
        suggestDailyAyahs({
          remaining,
          targetDate: input.targetDate,
          studyDays: input.studyDays,
          today: todayKey(),
        }),
      ),
    );

  const now = new Date().toISOString();
  const track: HifzTrackRecord = {
    id: newId(),
    name: input.name.trim() || `حفظ ${surah.name}`,
    surah: input.surah,
    fromAyah: input.fromAyah,
    toAyah: input.toAyah,
    targetDate: input.targetDate,
    studyDays: Array.from(new Set(input.studyDays)).sort((a, b) => a - b),
    dailyAyahs,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  await saveTrack(track);
  return track;
}

export async function updateTrack(
  trackId: string,
  patch: Partial<
    Pick<HifzTrackRecord, 'name' | 'targetDate' | 'studyDays' | 'dailyAyahs' | 'status'>
  >,
): Promise<HifzTrackRecord | null> {
  const track = await getTrack(trackId);
  if (!track) return null;
  const updated: HifzTrackRecord = {
    ...track,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  await saveTrack(updated);
  return updated;
}

export async function markManualMemorized(
  surah: number,
  ayah: number,
  trackId: string | null,
): Promise<void> {
  const existing = await getMemorized(surah, ayah);
  if (existing) return;
  const record: MemorizedAyahRecord = {
    id: `${surah}:${ayah}`,
    surah,
    ayah,
    trackId,
    source: 'manual',
    memorizedAt: new Date().toISOString(),
  };
  await markAyahMemorized(record);
}

export async function unmarkMemorized(surah: number, ayah: number): Promise<void> {
  await unmarkAyah(surah, ayah);
}

/** Re-evaluates a track's completion after tests/plan tasks changed progress. */
export async function refreshTrackStatus(trackId: string): Promise<HifzTrackRecord | null> {
  const track = await getTrack(trackId);
  if (!track) return null;
  const memorized = await listMemorized();
  const progress = trackProgress(track, memorized);
  const completed = progress.memorized >= progress.total;
  if ((completed && track.status === 'active') || (!completed && track.status === 'completed')) {
    const updated: HifzTrackRecord = {
      ...track,
      status: completed ? 'completed' : 'active',
      updatedAt: new Date().toISOString(),
    };
    await saveTrack(updated);
    return updated;
  }
  return track;
}
