import type { Passage } from '@/domain/types';
import type { EngineInfoRecord } from '@/infrastructure/db/records';

export type ModelTier = 'auto' | 'full' | 'lite';

export interface EngineCapabilities {
  modelVersion: string;
  modelRelease: string | null;
  referenceVersion: string;
  tier: string | null;
  backend: string | null;
  sdkVersion: string | null;
  supported: string[];
}

export interface LoadProgressInfo {
  stage: 'model' | 'reference' | 'warmup';
  loaded: number;
  total: number;
  fraction: number;
  fromCache: boolean;
}

export interface SpeechWordRef {
  surah: number;
  ayah: number;
  word: number;
}

export interface SpeechSpan {
  start: SpeechWordRef;
  end: SpeechWordRef;
}

export interface SpeechMistakeInfo {
  id: string;
  timeMs: number;
  state: 'suspected' | 'confirmed' | 'resolved' | 'uncertain';
  errorClass: string;
  surah: number;
  ayah: number;
  word: number;
  expectedPhonemes: string | null;
  observedPhonemes: string | null;
  confidence: number;
}

export type SpeechEvent =
  | { type: 'capabilities'; capabilities: EngineCapabilities }
  | {
      type: 'position';
      timeMs: number;
      state: 'acquiring' | 'locked' | 'ambiguous' | 'lost';
      observed: Array<{ word: SpeechWordRef; span: SpeechSpan; confidence: number }>;
      expected: SpeechWordRef | null;
    }
  | { type: 'checker'; mistake: SpeechMistakeInfo };

export interface SpeechSessionPort {
  readonly id: string;
  readonly mode: 'free' | 'memorization';
  readonly startedAt: string;
  subscribe(listener: (event: SpeechEvent) => void): () => void;
  end(): Promise<void>;
  dispose(): void;
  mistakes(): SpeechMistakeInfo[];
  now(): number;
}

export interface MicrophonePort {
  readonly sampleRate: number;
  stop(): Promise<void>;
}

export interface RecitationPolicyOptions {
  confirm: 'delay' | 'next-word';
  confirmDelayMs: number;
  minConfidence: number;
  countSelfCorrections: boolean;
}

export interface LoadEngineOptions {
  tier: ModelTier;
  onProgress?: (progress: LoadProgressInfo) => void;
  signal?: AbortSignal;
}

export interface ListenOptions {
  vad: boolean;
  onLevel?: (db: number) => void;
  onError?: (error: unknown) => void;
}

/** Opaque handle returned synchronously from a tap handler (iOS Safari requirement). */
export type PreparedMicrophoneHandle = unknown;

export interface SpeechEnginePort {
  load(options: LoadEngineOptions): Promise<EngineCapabilities>;
  startFree(policy: RecitationPolicyOptions): SpeechSessionPort;
  startMemorization(passage: Passage, policy: RecitationPolicyOptions): SpeechSessionPort;
  prepareMicrophone(): PreparedMicrophoneHandle;
  listen(
    session: SpeechSessionPort,
    prepared: PreparedMicrophoneHandle,
    options: ListenOptions,
  ): Promise<MicrophonePort>;
  getCapabilities(): EngineCapabilities | null;
  getModelInfo(): EngineInfoRecord | null;
  isLoaded(): boolean;
  dispose(): Promise<void>;
}

export type SpeechErrorCode =
  | 'module-load-failed'
  | 'model-load-failed'
  | 'model-download-failed'
  | 'model-integrity-failed'
  | 'model-budget-exceeded'
  | 'reference-load-failed'
  | 'engine-init-failed'
  | 'not-loaded'
  | 'microphone-denied'
  | 'microphone-unavailable'
  | 'insecure-context'
  | 'listen-failed'
  | 'recognition-failed'
  | 'unsupported'
  | 'aborted';

export class SpeechError extends Error {
  readonly code: SpeechErrorCode;

  constructor(code: SpeechErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SpeechError';
    this.code = code;
  }
}

export const SPEECH_ERROR_MESSAGES: Record<SpeechErrorCode, string> = {
  'module-load-failed': 'تعذّر تحميل وحدة محرّك التلاوة.',
  'model-load-failed': 'تعذّر تحميل نموذج التعرّف على التلاوة.',
  'model-download-failed': 'تعذّر تنزيل ملف النموذج من الخادم. تحقّق من الاتصال ثم أعد المحاولة.',
  'model-integrity-failed':
    'الملف الذي تم تنزيله لا يطابق بصمة النموذج. أعد المحاولة أو امسح كاش المحرّك.',
  'model-budget-exceeded': 'مساحة كاش النماذج ممتلئة. امسح كاش المحرّك ثم اختر دقّة أصغر (خفيف).',
  'reference-load-failed': 'تعذّر تحميل فهرس مرجع المصحف الذي يستخدمه المحرّك.',
  'engine-init-failed': 'تعذّر تشغيل محرّك التعرّف الصوتي (ONNX Runtime). أعد التحميل أو حدّث المتصفح.',
  'not-loaded': 'لم يتم تجهيز محرّك التلاوة بعد.',
  'microphone-denied': 'تم رفض إذن الميكروفون. اسمح بالوصول من إعدادات المتصفح ثم أعد المحاولة.',
  'microphone-unavailable': 'لا يتوفر ميكروفون على هذا الجهاز.',
  'insecure-context': 'التعرّف على الصوت يتطلب اتصالًا آمنًا (HTTPS) أو localhost.',
  'listen-failed': 'تعذّر بدء الاستماع إلى الميكروفون.',
  'recognition-failed': 'توقّف معالجة الصوت في المحرّك. أوقف التلاوة وابدأ من جديد.',
  unsupported: 'متصفحك لا يدعم المكوّنات المطلوبة لمحرّك التلاوة.',
  aborted: 'تم إلغاء تحميل النموذج.',
};
