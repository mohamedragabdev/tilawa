import { create } from 'zustand';
import type { EngineInfoRecord } from '@/infrastructure/db/records';
import {
  getSpeechAdapter,
  SPEECH_ERROR_MESSAGES,
  toSpeechError,
  type EngineCapabilities,
  type LoadProgressInfo,
  type ModelTier,
  type SpeechErrorCode,
} from '@/infrastructure/speech';
import {
  getSettingValue,
  setSettingValue,
} from '@/infrastructure/db/repositories/settings-repository';

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'error';

interface EngineState {
  status: EngineStatus;
  progress: LoadProgressInfo | null;
  capabilities: EngineCapabilities | null;
  model: EngineInfoRecord | null;
  requestedTier: ModelTier | null;
  error: string | null;
  errorCode: SpeechErrorCode | null;
  lastModel: EngineInfoRecord | null;
  load: (tier: ModelTier) => Promise<boolean>;
  hydrateLastModel: () => Promise<void>;
  dispose: () => Promise<void>;
}

export const useEngineStore = create<EngineState>((set, get) => ({
  status: 'idle',
  progress: null,
  capabilities: null,
  model: null,
  requestedTier: null,
  error: null,
  errorCode: null,
  lastModel: null,

  load: async (tier) => {
    if (get().status === 'loading') return false;
    if (get().status === 'ready' && get().requestedTier === tier) return true;

    set({ status: 'loading', progress: null, error: null, errorCode: null, requestedTier: tier });
    try {
      const capabilities = await getSpeechAdapter().load({
        tier,
        onProgress: (progress) => set({ progress }),
      });
      const model = getSpeechAdapter().getModelInfo();
      set({
        status: 'ready',
        capabilities,
        model,
        lastModel: model,
        errorCode: null,
        progress: {
          stage: 'warmup',
          loaded: 1,
          total: 1,
          fraction: 1,
          fromCache: true,
        },
      });
      if (model) await setSettingValue('engine-info', model);
      return true;
    } catch (error) {
      const speechError = toSpeechError(error);
      const aborted = speechError.code === 'aborted';
      set({
        status: aborted ? 'idle' : 'error',
        error: aborted ? null : speechError.message || SPEECH_ERROR_MESSAGES[speechError.code],
        errorCode: aborted ? null : speechError.code,
        progress: null,
      });
      return false;
    }
  },

  hydrateLastModel: async () => {
    const value = await getSettingValue('engine-info');
    if (value && typeof value === 'object') {
      set({ lastModel: value as EngineInfoRecord });
    }
  },

  dispose: async () => {
    await getSpeechAdapter().dispose();
    set({
      status: 'idle',
      capabilities: null,
      model: null,
      progress: null,
      requestedTier: null,
      error: null,
      errorCode: null,
    });
  },
}));
