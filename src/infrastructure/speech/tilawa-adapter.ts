import type {
  CapabilityEvent,
  CheckerEvent,
  EngineEvent,
  MemorizationPassage,
  PositionEvent,
  SessionPolicy,
  Tilawa,
  TilawaSession,
} from '@tilawa/core';
import type { PreparedMicrophone } from '@tilawa/core/web';
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url';
import type { Passage } from '@/domain/types';
import type { MistakeClass } from '@/domain/types';
import type { EngineInfoRecord } from '@/infrastructure/db/records';
import { speechDebug, speechDebugError, summarizeError } from './debug';
import {
  SPEECH_ERROR_MESSAGES,
  SpeechError,
  type EngineCapabilities,
  type ListenOptions,
  type LoadEngineOptions,
  type LoadProgressInfo,
  type MicrophonePort,
  type RecitationPolicyOptions,
  type SpeechEnginePort,
  type SpeechEvent,
  type SpeechMistakeInfo,
  type SpeechSessionPort,
  type SpeechWordRef,
} from './types';

import type * as TilawaWebModule from '@tilawa/core/web';

type WebModule = typeof TilawaWebModule;

/**
 * `@tilawa/core@2.1.0` imports `onnxruntime-web/all`, which Vite resolves to the JSEP
 * bundle (`ort.all.bundle.min.mjs`). That build embeds its Emscripten loader and only
 * needs the matching binary: `ort-wasm-simd-threaded.jsep.wasm` (28 MB).
 *
 * The `.mjs` loader must therefore NOT be fetched from `public/`: Vite's dev server
 * refuses to serve files from `public/` as JavaScript modules. Instead, Vite emits the
 * `.wasm` from `node_modules` as a hashed asset and ONNX Runtime resolves it through
 * `env.wasm.wasmPaths`. The SDK types `wasmPaths` as a string prefix, but
 * onnxruntime-web 1.30 also accepts an explicit file map — this is the documented
 * `WasmFilePaths` form. Passing `wasm` alone keeps the embedded loader in use.
 */
const ORT_WASM_PATHS = { wasm: ortWasmUrl } as unknown as string;

function mapCapabilities(event: CapabilityEvent): EngineCapabilities {
  return {
    modelVersion: event.modelVersion,
    modelRelease: event.modelRelease ?? null,
    referenceVersion: event.referenceVersion,
    tier: event.tier ?? null,
    backend: event.backend ?? null,
    sdkVersion: event.sdkVersion ?? null,
    supported: [...event.supported],
  };
}

function mapMistake(event: CheckerEvent): SpeechMistakeInfo {
  return {
    id: event.id,
    timeMs: event.timeMs,
    state: event.state,
    errorClass: event.errorClass,
    surah: event.location.surah,
    ayah: event.location.ayah,
    word: event.location.word,
    expectedPhonemes: event.expected ?? null,
    observedPhonemes: event.observed ?? null,
    confidence: event.confidence,
  };
}

function mapWord(word: PositionEvent['observed'][number]['word']): SpeechWordRef {
  return { surah: word.surah, ayah: word.ayah, word: word.word };
}

function mapEngineEvent(event: EngineEvent): SpeechEvent | null {
  if (event.type === 'capabilities') {
    return { type: 'capabilities', capabilities: mapCapabilities(event) };
  }
  if (event.type === 'position') {
    return {
      type: 'position',
      timeMs: event.timeMs,
      state: event.state,
      observed: event.observed.map((candidate) => ({
        word: mapWord(candidate.word),
        span: { start: mapWord(candidate.span.start), end: mapWord(candidate.span.end) },
        confidence: candidate.confidence,
      })),
      expected: event.expected ? mapWord(event.expected) : null,
    };
  }
  // `suspected` is an internal working state and must not be shown as a mistake.
  if (event.state === 'suspected') return null;
  return { type: 'checker', mistake: mapMistake(event) };
}

class SdkSession implements SpeechSessionPort {
  readonly id: string;
  readonly mode: 'free' | 'memorization';
  readonly startedAt: string;
  private readonly raw: TilawaSession;

  constructor(raw: TilawaSession, startedAt: string) {
    this.raw = raw;
    this.id = raw.id;
    this.mode = raw.mode;
    this.startedAt = startedAt;
  }

  subscribe(listener: (event: SpeechEvent) => void): () => void {
    return this.raw.subscribe((event) => {
      const mapped = mapEngineEvent(event);
      if (mapped) listener(mapped);
    });
  }

  async end(): Promise<void> {
    await this.raw.end();
  }

  dispose(): void {
    this.raw.dispose();
  }

  mistakes(): SpeechMistakeInfo[] {
    return this.raw.mistakes().map(mapMistake);
  }

  now(): number {
    return this.raw.now();
  }

  getRaw(): TilawaSession {
    return this.raw;
  }
}

function toSdkPolicy(options: RecitationPolicyOptions): SessionPolicy {
  return {
    confirm:
      options.confirm === 'next-word'
        ? { after: 'next-word' }
        : { after: 'delay', ms: options.confirmDelayMs },
    minConfidence: options.minConfidence,
    countSelfCorrections: options.countSelfCorrections,
  };
}

type LoadErrorLike = Error & { stage?: unknown; reason?: unknown };

/**
 * Maps the SDK's load errors to user-facing codes. `@tilawa/core` wraps every download
 * failure in `TilawaLoadError` (`stage: model | reference | warmup`), and raises
 * `ModelIntegrityError` / `ModelBudgetError` before ONNX Runtime ever sees the bytes.
 */
function mapLoadError(error: unknown): SpeechError {
  const summary = summarizeError(error);
  if (summary.name === 'AbortError') {
    return new SpeechError('aborted', 'تم إلغاء تحميل النموذج.', { cause: error });
  }

  const stage =
    typeof (error as LoadErrorLike | null)?.stage === 'string'
      ? ((error as LoadErrorLike).stage as string)
      : null;

  if (summary.name === 'ModelIntegrityError') {
    return new SpeechError(
      'model-integrity-failed',
      SPEECH_ERROR_MESSAGES['model-integrity-failed'],
      {
        cause: error,
      },
    );
  }
  if (summary.name === 'ModelBudgetError') {
    return new SpeechError(
      'model-budget-exceeded',
      SPEECH_ERROR_MESSAGES['model-budget-exceeded'],
      {
        cause: error,
      },
    );
  }
  if (summary.name === 'TilawaLoadError') {
    if (stage === 'reference') {
      return new SpeechError(
        'reference-load-failed',
        SPEECH_ERROR_MESSAGES['reference-load-failed'],
        {
          cause: error,
        },
      );
    }
    return new SpeechError(
      'model-download-failed',
      SPEECH_ERROR_MESSAGES['model-download-failed'],
      {
        cause: error,
      },
    );
  }

  // Everything else at this point is the runtime failing to run the model: missing
  // WASM asset, unsupported SIMD, ONNX session creation, warm-up kernel failure.
  return new SpeechError(
    'engine-init-failed',
    `${SPEECH_ERROR_MESSAGES['engine-init-failed']} (${summary.message})`,
    { cause: error },
  );
}

class TilawaWebAdapter implements SpeechEnginePort {
  private web: WebModule | null = null;
  private client: Tilawa | null = null;
  private loadedTier: ModelTierName | null = null;
  private capabilities: EngineCapabilities | null = null;
  private modelInfo: EngineInfoRecord | null = null;
  private loadPromise: Promise<EngineCapabilities> | null = null;

  async load(options: LoadEngineOptions): Promise<EngineCapabilities> {
    if (this.client && this.capabilities && this.loadedTier === options.tier) {
      return this.capabilities;
    }
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = this.performLoad(options).finally(() => {
      this.loadPromise = null;
    });
    return this.loadPromise;
  }

  private async performLoad(options: LoadEngineOptions): Promise<EngineCapabilities> {
    if (this.client) await this.dispose();

    speechDebug('info', 'engine', 'load requested', {
      tier: options.tier,
      wasm: ortWasmUrl,
      providers: ['wasm'],
      threads: 1,
    });

    if (!this.web) {
      try {
        this.web = await import('@tilawa/core/web');
        speechDebug('info', 'engine', 'SDK module loaded');
      } catch (error) {
        speechDebugError('engine', 'failed to import @tilawa/core/web', error);
        throw new SpeechError('module-load-failed', 'تعذّر تحميل وحدة محرّك التلاوة.', {
          cause: error,
        });
      }
    }

    let lastStage: string | null = null;
    try {
      const client = await this.web.createTilawa({
        tier: options.tier,
        providers: ['wasm'],
        wasmPaths: ORT_WASM_PATHS,
        threads: 1,
        onProgress: (progress) => {
          if (progress.stage !== lastStage) {
            lastStage = progress.stage;
            speechDebug('info', 'model', 'stage changed', {
              stage: progress.stage,
              totalBytes: progress.total,
              fromCache: progress.fromCache,
            });
          }
          options.onProgress?.({
            stage: progress.stage,
            loaded: progress.loaded,
            total: progress.total,
            fraction: progress.fraction,
            fromCache: progress.fromCache,
          } satisfies LoadProgressInfo);
        },
        ...(options.signal ? { signal: options.signal } : {}),
      });

      this.client = client;
      this.loadedTier = options.tier;
      this.capabilities = mapCapabilities(client.capabilities);
      this.modelInfo = {
        tier: client.model.tier,
        modelVersion: client.model.id,
        modelRelease: client.model.version,
        backend: client.model.backend,
        sdkVersion: this.capabilities.sdkVersion,
      };
      speechDebug('info', 'engine', 'engine ready', {
        model: this.modelInfo,
        tier: this.capabilities.tier,
        backend: this.capabilities.backend,
        sdkVersion: this.capabilities.sdkVersion,
        referenceVersion: this.capabilities.referenceVersion,
      });
      return this.capabilities;
    } catch (error) {
      const mapped = mapLoadError(error);
      speechDebugError('engine', 'engine load failed', error, {
        code: mapped.code,
        tier: options.tier,
      });
      throw mapped;
    }
  }

  startFree(policy: RecitationPolicyOptions): SpeechSessionPort {
    const client = this.requireClient();
    const raw = client.startFreeRecitation(toSdkPolicy(policy));
    speechDebug('info', 'session', 'free session started', { id: raw.id, policy });
    return new SdkSession(raw, new Date().toISOString());
  }

  startMemorization(passage: Passage, policy: RecitationPolicyOptions): SpeechSessionPort {
    const client = this.requireClient();
    const memoPassage: MemorizationPassage = {
      surah: passage.surah,
      fromAyah: passage.fromAyah,
      toAyah: passage.toAyah,
    };
    const raw = client.startMemorization(memoPassage, toSdkPolicy(policy));
    speechDebug('info', 'session', 'memorization session started', {
      id: raw.id,
      passage: memoPassage,
      policy,
    });
    return new SdkSession(raw, new Date().toISOString());
  }

  prepareMicrophone(): PreparedMicrophone {
    if (!this.web) {
      throw new SpeechError('not-loaded', 'لم يتم تحميل وحدة المحرّك بعد.');
    }
    try {
      const prepared = this.web.prepareMicrophone();
      speechDebug('info', 'mic', 'microphone prepared inside user gesture');
      return prepared;
    } catch (error) {
      const summary = summarizeError(error);
      speechDebugError('mic', 'prepareMicrophone failed', error);
      if (summary.name === 'MicrophoneError') {
        const code =
          summary.reason === 'denied'
            ? 'microphone-denied'
            : summary.reason === 'insecure-context'
              ? 'insecure-context'
              : 'microphone-unavailable';
        throw new SpeechError(code, SPEECH_ERROR_MESSAGES[code], { cause: error });
      }
      throw new SpeechError('listen-failed', 'تعذّر تجهيز الميكروفون.', { cause: error });
    }
  }

  async listen(
    session: SpeechSessionPort,
    prepared: unknown,
    options: ListenOptions,
  ): Promise<MicrophonePort> {
    const client = this.requireClient();
    if (!(session instanceof SdkSession)) {
      throw new SpeechError('listen-failed', 'جلسة التلاوة غير صالحة.');
    }
    try {
      const microphone = await client.listen(session.getRaw(), {
        prepared: prepared as PreparedMicrophone,
        vad: options.vad,
        ...(options.onLevel ? { onLevel: options.onLevel } : {}),
        ...(options.onError ? { onError: options.onError } : {}),
      });
      speechDebug('info', 'mic', 'listening started', {
        sampleRate: microphone.sampleRate,
        vad: options.vad,
        mode: session.mode,
      });
      return {
        sampleRate: microphone.sampleRate,
        stop: async () => {
          speechDebug('info', 'mic', 'stopping microphone');
          await microphone.stop();
          speechDebug('info', 'mic', 'microphone released');
        },
      };
    } catch (error) {
      const summary = summarizeError(error);
      speechDebugError('mic', 'listen failed', error, { mode: session.mode });
      if (summary.name === 'MicrophoneError') {
        const code =
          summary.reason === 'denied'
            ? 'microphone-denied'
            : summary.reason === 'insecure-context'
              ? 'insecure-context'
              : 'microphone-unavailable';
        throw new SpeechError(code, SPEECH_ERROR_MESSAGES[code], { cause: error });
      }
      if (summary.name === 'SessionEndedError') {
        throw new SpeechError('listen-failed', 'انتهت الجلسة قبل بدء الاستماع.', { cause: error });
      }
      throw new SpeechError('listen-failed', 'تعذّر بدء الاستماع إلى الميكروفون.', {
        cause: error,
      });
    }
  }

  getCapabilities(): EngineCapabilities | null {
    return this.capabilities;
  }

  getModelInfo(): EngineInfoRecord | null {
    return this.modelInfo;
  }

  isLoaded(): boolean {
    return this.client !== null;
  }

  async dispose(): Promise<void> {
    if (this.client) {
      speechDebug('info', 'engine', 'disposing engine');
      await this.client.dispose();
    }
    this.client = null;
    this.capabilities = null;
    this.modelInfo = null;
    this.loadedTier = null;
  }

  private requireClient(): Tilawa {
    if (!this.client) {
      throw new SpeechError('not-loaded', 'لم يتم تجهيز محرّك التلاوة بعد.');
    }
    return this.client;
  }
}

type ModelTierName = 'auto' | 'full' | 'lite';

let adapter: TilawaWebAdapter | null = null;

export function getSpeechAdapter(): SpeechEnginePort {
  adapter ??= new TilawaWebAdapter();
  return adapter;
}

export function isKnownMistakeClass(value: string): value is MistakeClass {
  return (
    value === 'wrong_word' ||
    value === 'omitted_word' ||
    value === 'added_word' ||
    value === 'skipped_passage' ||
    value === 'short_vowel' ||
    value === 'consonant_h_ha' ||
    value === 'consonant_ain_hamza' ||
    value === 'consonant_sad_sin' ||
    value === 'consonant_dad_dal' ||
    value === 'consonant_ta_ta' ||
    value === 'consonant_qaf_kaf' ||
    value === 'consonant_dhal_zay' ||
    value === 'consonant_tha_sin' ||
    value === 'missing_shadda' ||
    value === 'madd_natural'
  );
}
