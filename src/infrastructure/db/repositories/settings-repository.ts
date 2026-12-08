import { db } from '../db';
import { SETTINGS_KEY, mergeSettings, type AppSettings } from '@/domain/settings/settings';

const now = () => new Date().toISOString();

export async function loadSettings(): Promise<AppSettings> {
  const record = await db.settings.get(SETTINGS_KEY);
  return mergeSettings(record?.value);
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await db.settings.put({ key: SETTINGS_KEY, value: settings, updatedAt: now() });
}

export async function getSettingValue(key: string): Promise<unknown> {
  return (await db.settings.get(key))?.value;
}

export async function setSettingValue(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value, updatedAt: now() });
}

export async function deleteSettingValue(key: string): Promise<void> {
  await db.settings.delete(key);
}
