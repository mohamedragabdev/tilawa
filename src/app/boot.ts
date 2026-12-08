import type { QuranIndex } from '@/domain/quran';
import { loadQuran } from '@/data/quran/load';
import { useSettingsStore } from '@/application/stores/settings-store';
import { useEngineStore } from '@/application/stores/engine-store';

/**
 * Boot sequence: apply saved preferences immediately (so the first paint uses
 * the right theme), load the verified Quran dataset, then hydrate the last
 * engine info. Rendering is deferred until the dataset is ready.
 */
export async function boot(): Promise<{ quran: QuranIndex }> {
  const [, quran] = await Promise.all([
    useSettingsStore
      .getState()
      .hydrate()
      .catch(() => undefined),
    loadQuran(),
    useEngineStore
      .getState()
      .hydrateLastModel()
      .catch(() => undefined),
  ]);
  return { quran };
}
