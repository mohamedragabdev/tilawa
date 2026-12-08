import type { AyahRef, Passage } from '@/domain/types';
import type { QuranIndex } from '@/domain/quran';
import { countMistakes, totalMistakes } from '@/domain/mistakes';
import {
  evaluateMemorizationTest,
  MEMORIZATION_SCORING_VERSION,
  MINIMUM_PASS_COVERAGE,
  type EvaluationAlignment,
  type MemorizationEvaluation,
} from '@/domain/memorization/evaluation';
import type { RecitationAlignment } from '@/domain/recitation/alignment';
import { todayKey } from '@/lib/date';
import { newId } from '@/lib/id';
import { db } from '@/infrastructure/db';
import type {
  EngineInfoRecord,
  EvaluatedWordRecord,
  MemorizationTestRecord,
  RecitationMistakeRecord,
  RecitationSessionRecord,
} from '@/infrastructure/db/records';
import { bumpActivity } from '@/infrastructure/db/repositories/activity-repository';
import { markAyahMemorized } from '@/infrastructure/db/repositories/hifz-repository';
import { ensureRevisionCard } from './revision-service';
import { refreshTrackStatus } from './hifz-service';

export interface FinishRecitationInput {
  startedAt: string;
  durationMs: number;
  ayahs: AyahRef[];
  wordsRecited: number;
  mistakes: RecitationMistakeRecord[];
  model: EngineInfoRecord;
  trackId: string | null;
  planTaskId: string | null;
}

const emptyModel: EngineInfoRecord = {
  tier: null,
  modelVersion: null,
  modelRelease: null,
  backend: null,
  sdkVersion: null,
};

export function normalizeModelInfo(info: Partial<EngineInfoRecord>): EngineInfoRecord {
  return { ...emptyModel, ...info };
}

export function uniqueAyahs(ayahs: readonly AyahRef[]): AyahRef[] {
  const seen = new Set<string>();
  const result: AyahRef[] = [];
  for (const ayah of ayahs) {
    const key = `${ayah.surah}:${ayah.ayah}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(ayah);
  }
  return result;
}

export async function finishFreeRecitation(
  input: FinishRecitationInput,
  qi: QuranIndex,
): Promise<RecitationSessionRecord> {
  const now = new Date();
  const ayahs = uniqueAyahs(input.ayahs);
  const mistakes = input.mistakes;
  const record: RecitationSessionRecord = {
    id: newId(),
    mode: 'free',
    startedAt: input.startedAt,
    endedAt: now.toISOString(),
    durationMs: Math.max(0, Math.round(input.durationMs)),
    surah: null,
    fromAyah: null,
    toAyah: null,
    ayahsRecited: ayahs,
    wordsRecited: Math.max(0, input.wordsRecited),
    mistakes,
    mistakeCounts: countMistakes(mistakes),
    model: normalizeModelInfo(input.model),
    trackId: input.trackId,
    planTaskId: input.planTaskId,
  };
  void qi;
  await db.recitationSessions.put(record);
  await bumpActivity(todayKey(now), {
    sessionCount: 1,
    recitationSeconds: Math.round(record.durationMs / 1000),
  });
  return record;
}

export interface FinishTestInput {
  startedAt: string;
  durationMs: number;
  passage: Passage;
  ayahs: AyahRef[];
  wordsRecited: number;
  mistakes: RecitationMistakeRecord[];
  model: EngineInfoRecord;
  threshold: number;
  trackId: string | null;
  /** Repeats reported by the engine; informational, never a penalty by itself. */
  repeated?: number;
  /**
   * Deterministic per-word alignment produced when the attempt ended. When
   * present it is authoritative: counts, coverage and the stored word snapshot
   * all come from it.
   */
  alignment?: RecitationAlignment | null;
}

function toEvaluationAlignment(alignment: RecitationAlignment): EvaluationAlignment {
  return {
    expectedCount: alignment.expectedCount,
    correct: alignment.correct,
    incorrect: alignment.incorrect,
    missing: alignment.missing,
    uncertain: alignment.uncertain,
    pending: alignment.pending,
    extra: alignment.extra,
    unsupported: alignment.unsupported,
    reached: alignment.reached,
    repeated: alignment.repeated,
    accuracy: alignment.accuracy,
    coverage: alignment.coverage,
  };
}

function toEvaluatedWords(alignment: RecitationAlignment): EvaluatedWordRecord[] {
  return alignment.words.map((word) => ({
    surah: word.ref.surah,
    ayah: word.ref.ayah,
    word: word.ref.word,
    state: word.state,
    reason: word.reason,
    confidence: word.confidence,
    verified: word.verified,
    heard: word.heard,
  }));
}

export interface FinishTestResult {
  session: RecitationSessionRecord;
  test: MemorizationTestRecord;
  passed: boolean;
  accuracy: number;
  coverage: number;
  recognized: boolean;
  evaluation: MemorizationEvaluation;
}

/** Coverage below this value cannot pass, even with no reported mistakes. */
export { MINIMUM_PASS_COVERAGE };

export async function finishMemorizationTest(
  input: FinishTestInput,
  qi: QuranIndex,
): Promise<FinishTestResult> {
  const now = new Date();
  const passageAyahs = qi.getPassage(input.passage);
  const alignment = input.alignment ?? null;
  const wordCount = alignment ? alignment.expectedCount : qi.countWords(passageAyahs);
  const wordsRecited = alignment
    ? alignment.reached
    : Math.max(0, Math.min(input.wordsRecited, wordCount));
  const ayahs = uniqueAyahs(input.ayahs);
  const recognized = alignment
    ? ayahs.length > 0 && alignment.heard > 0
    : ayahs.length > 0 && input.wordsRecited > 0;
  const evaluation = evaluateMemorizationTest({
    wordCount,
    wordsRecited,
    recognized,
    threshold: input.threshold,
    mistakes: input.mistakes,
    repeated: alignment?.repeated ?? input.repeated ?? 0,
    ...(alignment ? { alignment: toEvaluationAlignment(alignment) } : {}),
  });
  const passed = evaluation.passed;
  const accuracy = recognized ? evaluation.accuracy : 0;
  const mistakeCounts = countMistakes(input.mistakes);

  const session: RecitationSessionRecord = {
    id: newId(),
    mode: 'memorization',
    startedAt: input.startedAt,
    endedAt: now.toISOString(),
    durationMs: Math.max(0, Math.round(input.durationMs)),
    surah: input.passage.surah,
    fromAyah: input.passage.fromAyah,
    toAyah: input.passage.toAyah,
    ayahsRecited: ayahs,
    wordsRecited,
    mistakes: input.mistakes,
    mistakeCounts,
    model: normalizeModelInfo(input.model),
    trackId: input.trackId,
    planTaskId: null,
  };

  const test: MemorizationTestRecord = {
    id: newId(),
    sessionId: session.id,
    surah: input.passage.surah,
    fromAyah: input.passage.fromAyah,
    toAyah: input.passage.toAyah,
    wordCount,
    wordsRecited,
    coverage: evaluation.coverage,
    recognized,
    mistakeCount: totalMistakes(mistakeCounts),
    accuracy,
    passed,
    threshold: input.threshold,
    durationMs: session.durationMs,
    mistakes: input.mistakes,
    createdAt: now.toISOString(),
    trackId: input.trackId,
    correct: evaluation.correct,
    incorrect: evaluation.incorrect,
    missing: evaluation.missing,
    repeated: evaluation.repeated,
    uncertain: evaluation.uncertain,
    unsupported: evaluation.unsupported,
    hardFail: evaluation.hardFail,
    scoringVersion: MEMORIZATION_SCORING_VERSION,
    extra: evaluation.extra,
    evaluatedWords: alignment ? toEvaluatedWords(alignment) : [],
  };

  await db.recitationSessions.put(session);
  await db.memorizationTests.put(test);

  if (passed) {
    const memorizedAt = now.toISOString();
    for (const ayah of passageAyahs) {
      await markAyahMemorized({
        id: `${ayah.s}:${ayah.a}`,
        surah: ayah.s,
        ayah: ayah.a,
        trackId: input.trackId,
        source: 'test',
        memorizedAt,
      });
    }
    await ensureRevisionCard({
      surah: input.passage.surah,
      fromAyah: input.passage.fromAyah,
      toAyah: input.passage.toAyah,
      source: 'test',
      sourceId: test.id,
    });
    if (input.trackId) await refreshTrackStatus(input.trackId);
  }

  await bumpActivity(todayKey(now), {
    sessionCount: 1,
    testCount: 1,
    recitationSeconds: Math.round(session.durationMs / 1000),
  });

  return { session, test, passed, accuracy, coverage: evaluation.coverage, recognized, evaluation };
}
