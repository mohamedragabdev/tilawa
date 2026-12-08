import { z } from 'zod';
import type { MemorizationClass } from '@/domain/types';

const isoDateString = z
  .string()
  .min(1)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid ISO date');

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const surahNumber = z.number().int().min(1).max(114);
const ayahNumber = z.number().int().min(1).max(286);
const nonNegativeInt = z.number().int().min(0);

export const mistakeClassSchema = z.enum([
  'wrong_word',
  'omitted_word',
  'added_word',
  'skipped_passage',
  'short_vowel',
  'consonant_h_ha',
  'consonant_ain_hamza',
  'consonant_sad_sin',
  'consonant_dad_dal',
  'consonant_ta_ta',
  'consonant_qaf_kaf',
  'consonant_dhal_zay',
  'consonant_tha_sin',
  'missing_shadda',
  'madd_natural',
]);

export const memorizationClassSchema = z.enum([
  'wrong_word',
  'omitted_word',
  'added_word',
  'skipped_passage',
]);

export const mistakeStateSchema = z.enum(['suspected', 'confirmed', 'resolved', 'uncertain']);

export const mistakeCountsSchema = z.object({
  wrong_word: nonNegativeInt.default(0),
  omitted_word: nonNegativeInt.default(0),
  added_word: nonNegativeInt.default(0),
  skipped_passage: nonNegativeInt.default(0),
});

export type MistakeCounts = z.infer<typeof mistakeCountsSchema>;

export const recitationMistakeSchema = z.object({
  id: z.string().min(1),
  errorClass: mistakeClassSchema,
  state: mistakeStateSchema,
  surah: surahNumber,
  ayah: ayahNumber,
  word: z.number().int().min(1),
  expectedPhonemes: z.string().nullable(),
  observedPhonemes: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  atMs: z.number().min(0),
});
export type RecitationMistakeRecord = z.infer<typeof recitationMistakeSchema>;

export const bookmarkSchema = z.object({
  id: z.string().min(1),
  surah: surahNumber,
  ayah: ayahNumber,
  page: z.number().int().min(1).max(604),
  note: z.string().max(2000).nullable(),
  createdAt: isoDateString,
});
export type BookmarkRecord = z.infer<typeof bookmarkSchema>;

export const readingProgressSchema = z.object({
  surah: surahNumber,
  ayah: ayahNumber,
  page: z.number().int().min(1).max(604),
  updatedAt: isoDateString,
});
export type ReadingProgressRecord = z.infer<typeof readingProgressSchema>;

export const readingHistorySchema = z.object({
  id: z.string().min(1),
  surah: surahNumber,
  ayah: ayahNumber,
  page: z.number().int().min(1).max(604),
  source: z.enum(['reader', 'mushaf', 'search', 'bookmark', 'dashboard']),
  at: isoDateString,
});
export type ReadingHistoryRecord = z.infer<typeof readingHistorySchema>;

export const engineInfoSchema = z.object({
  tier: z.string().nullable(),
  modelVersion: z.string().nullable(),
  modelRelease: z.string().nullable(),
  backend: z.string().nullable(),
  sdkVersion: z.string().nullable(),
});
export type EngineInfoRecord = z.infer<typeof engineInfoSchema>;

export const recitationSessionSchema = z.object({
  id: z.string().min(1),
  mode: z.enum(['free', 'memorization']),
  startedAt: isoDateString,
  endedAt: isoDateString,
  durationMs: nonNegativeInt,
  surah: surahNumber.nullable(),
  fromAyah: ayahNumber.nullable(),
  toAyah: ayahNumber.nullable(),
  ayahsRecited: z.array(z.object({ surah: surahNumber, ayah: ayahNumber })),
  wordsRecited: nonNegativeInt,
  mistakes: z.array(recitationMistakeSchema),
  mistakeCounts: mistakeCountsSchema,
  model: engineInfoSchema,
  trackId: z.string().nullable(),
  planTaskId: z.string().nullable(),
});
export type RecitationSessionRecord = z.infer<typeof recitationSessionSchema>;

export const wordFeedbackStateSchema = z.enum([
  'pending',
  'correct',
  'word_error',
  'diacritic_error',
  'missing',
  'uncertain',
]);

/**
 * One expected word and the verdict the original attempt produced. Storing the
 * snapshot (rather than recomputing from a later scoring version) is what lets
 * history replay the attempt exactly as it was evaluated.
 */
export const evaluatedWordSchema = z.object({
  surah: surahNumber,
  ayah: ayahNumber,
  word: z.number().int().min(1),
  state: wordFeedbackStateSchema,
  reason: z.string().default(''),
  confidence: z.number().min(0).max(1).nullable().default(null),
  verified: z.boolean().default(false),
  heard: z.boolean().default(false),
});
export type EvaluatedWordRecord = z.infer<typeof evaluatedWordSchema>;

export const memorizationTestSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  surah: surahNumber,
  fromAyah: ayahNumber,
  toAyah: ayahNumber,
  wordCount: nonNegativeInt,
  wordsRecited: nonNegativeInt,
  coverage: z.number().min(0).max(100),
  recognized: z.boolean(),
  mistakeCount: nonNegativeInt,
  accuracy: z.number().min(0).max(100),
  passed: z.boolean(),
  threshold: z.number().min(0).max(100),
  durationMs: nonNegativeInt,
  mistakes: z.array(recitationMistakeSchema),
  createdAt: isoDateString,
  trackId: z.string().nullable(),
  // Added after the first release. Defaults keep old records and old backups readable.
  correct: nonNegativeInt.default(0),
  incorrect: nonNegativeInt.default(0),
  missing: nonNegativeInt.default(0),
  repeated: nonNegativeInt.default(0),
  uncertain: nonNegativeInt.default(0),
  unsupported: nonNegativeInt.default(0),
  hardFail: z.boolean().default(false),
  scoringVersion: z.number().int().min(1).default(1),
  // Added with scoring version 3. Optional so v1/v2 records and backups stay valid.
  extra: nonNegativeInt.optional().default(0),
  evaluatedWords: z.array(evaluatedWordSchema).optional().default([]),
});
export type MemorizationTestRecord = z.infer<typeof memorizationTestSchema>;

export const audioTimingSchema = z.object({
  ayah: ayahNumber,
  startMs: nonNegativeInt,
  endMs: nonNegativeInt,
});

export const audioDownloadSchema = z.object({
  id: z.string().min(1),
  recitationCode: z.string().min(1),
  reciterName: z.string().min(1),
  surah: surahNumber,
  quality: z.enum(['original', 'mp3_64', 'opus_48']),
  bytes: nonNegativeInt,
  sha256: z.string().nullable(),
  // Stored with the download so per-ayah playback works fully offline.
  timings: z.array(audioTimingSchema).optional().default([]),
  createdAt: isoDateString,
});
export type AudioDownloadRecord = z.infer<typeof audioDownloadSchema>;

export const hifzTrackSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  surah: surahNumber,
  fromAyah: ayahNumber,
  toAyah: ayahNumber,
  targetDate: dateKey.nullable(),
  studyDays: z.array(z.number().int().min(0).max(6)).min(1),
  dailyAyahs: z.number().int().min(1).max(50),
  status: z.enum(['active', 'completed', 'archived']),
  createdAt: isoDateString,
  updatedAt: isoDateString,
});
export type HifzTrackRecord = z.infer<typeof hifzTrackSchema>;

export const memorizedAyahSchema = z.object({
  id: z.string().min(1),
  surah: surahNumber,
  ayah: ayahNumber,
  trackId: z.string().nullable(),
  source: z.enum(['test', 'plan', 'manual']),
  memorizedAt: isoDateString,
});
export type MemorizedAyahRecord = z.infer<typeof memorizedAyahSchema>;

export const planSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  startSurah: surahNumber,
  startAyah: ayahNumber,
  endSurah: surahNumber,
  endAyah: ayahNumber,
  startDate: dateKey,
  studyDays: z.array(z.number().int().min(0).max(6)).min(1),
  newPerDay: z.number().int().min(1),
  totalAyahs: z.number().int().min(1),
  createdAt: isoDateString,
  status: z.enum(['active', 'completed', 'archived']),
});
export type PlanRecord = z.infer<typeof planSchema>;

export const planTaskSchema = z.object({
  id: z.string().min(1),
  planId: z.string().min(1),
  date: dateKey,
  type: z.enum(['new', 'revision']),
  surah: surahNumber,
  fromAyah: ayahNumber,
  toAyah: ayahNumber,
  sourceDate: dateKey.nullable(),
  status: z.enum(['pending', 'completed', 'skipped']),
  completedAt: isoDateString.nullable(),
});
export type PlanTaskRecord = z.infer<typeof planTaskSchema>;

export const revisionCardSchema = z.object({
  id: z.string().min(1),
  surah: surahNumber,
  fromAyah: ayahNumber,
  toAyah: ayahNumber,
  source: z.enum(['plan', 'hifz', 'manual', 'test']),
  sourceId: z.string().nullable(),
  ease: z.number().min(1.3).max(2.8),
  intervalDays: z.number().min(0),
  repetitions: nonNegativeInt,
  lapses: nonNegativeInt,
  dueAt: isoDateString,
  createdAt: isoDateString,
  updatedAt: isoDateString,
  lastReviewedAt: isoDateString.nullable(),
  status: z.enum(['active', 'suspended']),
});
export type RevisionCardRecord = z.infer<typeof revisionCardSchema>;

export const revisionLogSchema = z.object({
  id: z.string().min(1),
  cardId: z.string().min(1),
  grade: z.enum(['again', 'hard', 'good', 'easy']),
  reviewedAt: isoDateString,
  intervalDays: z.number().min(0),
  previousIntervalDays: z.number().min(0),
  ease: z.number().min(1.3).max(2.8),
});
export type RevisionLogRecord = z.infer<typeof revisionLogSchema>;

export const dailyActivitySchema = z.object({
  date: dateKey,
  readingPositions: nonNegativeInt.default(0),
  recitationSeconds: nonNegativeInt.default(0),
  reviewCount: nonNegativeInt.default(0),
  sessionCount: nonNegativeInt.default(0),
  testCount: nonNegativeInt.default(0),
  studyCount: nonNegativeInt.default(0),
  updatedAt: isoDateString,
});
export type DailyActivityRecord = z.infer<typeof dailyActivitySchema>;

export const settingRecordSchema = z.object({
  key: z.string().min(1),
  value: z.unknown(),
  updatedAt: isoDateString,
});
export type SettingRecord = z.infer<typeof settingRecordSchema>;

/** Explicit table list, so backups cannot silently miss a table. */
export const BACKUP_TABLES = {
  settings: settingRecordSchema,
  bookmarks: bookmarkSchema,
  readingProgress: readingProgressSchema,
  readingHistory: readingHistorySchema,
  recitationSessions: recitationSessionSchema,
  memorizationTests: memorizationTestSchema,
  hifzTracks: hifzTrackSchema,
  memorizedAyahs: memorizedAyahSchema,
  plans: planSchema,
  planTasks: planTaskSchema,
  revisionCards: revisionCardSchema,
  revisionLogs: revisionLogSchema,
  dailyActivity: dailyActivitySchema,
} as const;

export type BackupTableName = keyof typeof BACKUP_TABLES;

export const MISTAKE_LABELS: Record<MemorizationClass | 'uncertain', string> = {
  wrong_word: 'كلمة خاطئة',
  omitted_word: 'كلمة محذوفة',
  added_word: 'كلمة زائدة',
  skipped_passage: 'مقطع متجاوز',
  uncertain: 'غير واضح',
};

export const REVIEW_GRADE_LABELS = {
  again: 'أعد',
  hard: 'صعب',
  good: 'جيد',
  easy: 'سهل',
} as const;
