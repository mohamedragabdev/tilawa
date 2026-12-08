import { db } from '../db';
import type { RevisionCardRecord, RevisionLogRecord } from '../records';

export async function getCard(id: string): Promise<RevisionCardRecord | undefined> {
  return db.revisionCards.get(id);
}

export async function saveCard(card: RevisionCardRecord): Promise<void> {
  await db.revisionCards.put(card);
}

export async function deleteCard(id: string): Promise<void> {
  await db.revisionCards.delete(id);
}

export async function listAllCards(): Promise<RevisionCardRecord[]> {
  return db.revisionCards.toArray();
}

export async function listActiveCards(): Promise<RevisionCardRecord[]> {
  return db.revisionCards.where('status').equals('active').toArray();
}

export async function listDueCards(now = new Date(), limit = 50): Promise<RevisionCardRecord[]> {
  const nowIso = now.toISOString();
  const due = await db.revisionCards
    .where('[status+dueAt]')
    .between(['active', '0000-01-01T00:00:00.000Z'], ['active', nowIso], true, true)
    .toArray();
  return due.sort((a, b) => a.dueAt.localeCompare(b.dueAt)).slice(0, limit);
}

export async function countDueCards(now = new Date()): Promise<number> {
  return db.revisionCards
    .where('[status+dueAt]')
    .between(['active', '0000-01-01T00:00:00.000Z'], ['active', now.toISOString()], true, true)
    .count();
}

export async function addReviewLog(record: RevisionLogRecord): Promise<void> {
  await db.revisionLogs.put(record);
}

export async function listReviewLogs(limit = 40): Promise<RevisionLogRecord[]> {
  return db.revisionLogs.orderBy('reviewedAt').reverse().limit(limit).toArray();
}

export async function listAllReviewLogs(): Promise<RevisionLogRecord[]> {
  return db.revisionLogs.toArray();
}

export async function countReviewLogs(): Promise<number> {
  return db.revisionLogs.count();
}
