import {
  DEFAULT_EASE,
  scheduleReview,
  type ReviewGrade,
  type SchedulerSnapshot,
} from '@/domain/revision/scheduler';
import { addDaysToKey, parseDateKey, todayKey } from '@/lib/date';
import { newId } from '@/lib/id';
import { db } from '@/infrastructure/db';
import type { RevisionCardRecord, RevisionLogRecord } from '@/infrastructure/db/records';
import {
  addReviewLog,
  getCard,
  listActiveCards,
  saveCard,
} from '@/infrastructure/db/repositories/revision-repository';
import { bumpActivity } from '@/infrastructure/db/repositories/activity-repository';

export function initialSnapshot(): SchedulerSnapshot {
  return { ease: DEFAULT_EASE, intervalDays: 0, repetitions: 0, lapses: 0 };
}

export function initialDueAt(now = new Date()): string {
  const date = parseDateKey(addDaysToKey(todayKey(now), 1));
  date.setHours(0, 0, 0, 0);
  return date.toISOString();
}

export interface CardRangeInput {
  surah: number;
  fromAyah: number;
  toAyah: number;
  source: RevisionCardRecord['source'];
  sourceId: string | null;
  dueAt?: string;
}

/** Creates one active card per passage; overlapping duplicates are ignored. */
export async function ensureRevisionCard(input: CardRangeInput): Promise<RevisionCardRecord> {
  const active = await listActiveCards();
  const existing = active.find(
    (card) =>
      card.surah === input.surah &&
      card.fromAyah === input.fromAyah &&
      card.toAyah === input.toAyah,
  );
  if (existing) return existing;

  const now = new Date().toISOString();
  const snapshot = initialSnapshot();
  const card: RevisionCardRecord = {
    id: newId(),
    surah: input.surah,
    fromAyah: input.fromAyah,
    toAyah: input.toAyah,
    source: input.source,
    sourceId: input.sourceId,
    ease: snapshot.ease,
    intervalDays: snapshot.intervalDays,
    repetitions: snapshot.repetitions,
    lapses: snapshot.lapses,
    dueAt: input.dueAt ?? initialDueAt(),
    createdAt: now,
    updatedAt: now,
    lastReviewedAt: null,
    status: 'active',
  };
  await saveCard(card);
  return card;
}

export async function gradeRevisionCard(
  cardId: string,
  grade: ReviewGrade,
  now = new Date(),
): Promise<{ card: RevisionCardRecord; log: RevisionLogRecord } | null> {
  const card = await getCard(cardId);
  if (!card) return null;

  const previousIntervalDays = card.intervalDays;
  const scheduled = scheduleReview(
    {
      ease: card.ease,
      intervalDays: card.intervalDays,
      repetitions: card.repetitions,
      lapses: card.lapses,
    },
    grade,
    now,
  );

  const updated: RevisionCardRecord = {
    ...card,
    ease: scheduled.ease,
    intervalDays: scheduled.intervalDays,
    repetitions: scheduled.repetitions,
    lapses: scheduled.lapses,
    dueAt: scheduled.dueAt,
    updatedAt: now.toISOString(),
    lastReviewedAt: now.toISOString(),
  };

  const log: RevisionLogRecord = {
    id: newId(),
    cardId: card.id,
    grade,
    reviewedAt: now.toISOString(),
    intervalDays: scheduled.intervalDays,
    previousIntervalDays,
    ease: scheduled.ease,
  };

  await db.transaction('rw', db.revisionCards, db.revisionLogs, async () => {
    await saveCard(updated);
    await addReviewLog(log);
  });
  await bumpActivity(todayKey(now), { reviewCount: 1 });

  return { card: updated, log };
}

export async function setCardStatus(
  cardId: string,
  status: RevisionCardRecord['status'],
): Promise<void> {
  const card = await getCard(cardId);
  if (!card) return;
  await saveCard({ ...card, status, updatedAt: new Date().toISOString() });
}
