import { create } from 'zustand';
import { DEFAULT_SETTINGS, type AppSettings } from '@/domain/settings/settings';
import { loadSettings, saveSettings } from '@/infrastructure/db/repositories/settings-repository';

interface SettingsState {
  settings: AppSettings;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  update: (patch: Partial<AppSettings>) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  hydrated: false,
  hydrate: async () => {
    const settings = await loadSettings();
    set({ settings, hydrated: true });
    applySettingsToDocument(settings);
  },
  update: async (patch) => {
    const next = { ...get().settings, ...patch };
    set({ settings: next });
    applySettingsToDocument(next);
    await saveSettings(next);
  },
}));

export function resolveDark(theme: AppSettings['theme']): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applySettingsToDocument(settings: AppSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', resolveDark(settings.theme));
  root.classList.toggle('reduce-motion', settings.reduceMotion);
  root.style.setProperty('--quran-size', `${settings.quranFontSize}px`);
  const themeColor = resolveDark(settings.theme) ? '#0e1412' : '#f6f2ea';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', themeColor);
}

export async function hydrateSettings(): Promise<void> {
  await useSettingsStore.getState().hydrate();
}

export async function reloadSettings(): Promise<void> {
  await useSettingsStore.getState().hydrate();
}
