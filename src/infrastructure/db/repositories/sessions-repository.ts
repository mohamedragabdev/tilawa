import { db } from '../db';
import type { MemorizationTestRecord, RecitationSessionRecord } from '../records';

export async function saveSession(record: RecitationSessionRecord): Promise<void> {
  await db.recitationSessions.put(record);
}

export async function saveTest(record: MemorizationTestRecord): Promise<void> {
  await db.memorizationTests.put(record);
}

export async function listSessions(limit = 30): Promise<RecitationSessionRecord[]> {
  return db.recitationSessions.orderBy('startedAt').reverse().limit(limit).toArray();
}

export async function listAllSessions(): Promise<RecitationSessionRecord[]> {
  return db.recitationSessions.toArray();
}

export async function listTests(limit = 30): Promise<MemorizationTestRecord[]> {
  return db.memorizationTests.orderBy('createdAt').reverse().limit(limit).toArray();
}

export async function listAllTests(): Promise<MemorizationTestRecord[]> {
  return db.memorizationTests.toArray();
}

export async function getSession(id: string): Promise<RecitationSessionRecord | undefined> {
  return db.recitationSessions.get(id);
}

export async function countSessions(): Promise<number> {
  return db.recitationSessions.count();
}

export async function countTests(): Promise<number> {
  return db.memorizationTests.count();
}
