import { newId } from '@/lib/id';
import { db } from '../db';
import type { BookmarkRecord } from '../records';

export async function listBookmarks(): Promise<BookmarkRecord[]> {
  return db.bookmarks.orderBy('createdAt').reverse().toArray();
}

export async function findBookmark(
  surah: number,
  ayah: number,
): Promise<BookmarkRecord | undefined> {
  return db.bookmarks
    .where('surah')
    .equals(surah)
    .filter((bookmark) => bookmark.ayah === ayah)
    .first();
}

export async function isBookmarked(surah: number, ayah: number): Promise<boolean> {
  return (await findBookmark(surah, ayah)) !== undefined;
}

/**
 * Adds a bookmark, or removes it when the ayah is already bookmarked.
 * Returns the new bookmarked state.
 */
export async function toggleBookmark(input: {
  surah: number;
  ayah: number;
  page: number;
}): Promise<boolean> {
  return db.transaction('rw', db.bookmarks, async () => {
    const existing = await db.bookmarks
      .where('surah')
      .equals(input.surah)
      .filter((bookmark) => bookmark.ayah === input.ayah)
      .first();
    if (existing) {
      await db.bookmarks.delete(existing.id);
      return false;
    }
    const record: BookmarkRecord = {
      id: newId(),
      surah: input.surah,
      ayah: input.ayah,
      page: input.page,
      note: null,
      createdAt: new Date().toISOString(),
    };
    await db.bookmarks.put(record);
    return true;
  });
}

export async function setBookmarkNote(input: {
  surah: number;
  ayah: number;
  note: string | null;
}): Promise<void> {
  const existing = await findBookmark(input.surah, input.ayah);
  if (!existing) return;
  const note = input.note?.trim() ? input.note.trim() : null;
  await db.bookmarks.put({ ...existing, note });
}

export async function deleteBookmark(id: string): Promise<void> {
  await db.bookmarks.delete(id);
}

export async function countBookmarks(): Promise<number> {
  return db.bookmarks.count();
}
