import { SpeechError } from './types';

export interface SpeechEnvironment {
  secureContext: boolean;
  webAssembly: boolean;
  mediaDevices: boolean;
  audioContext: boolean;
  supported: boolean;
  reasons: string[];
}

/**
 * Honest capability probe, run before we offer the microphone. We do not
 * simulate recognition when the environment cannot support it.
 */
export function checkSpeechEnvironment(): SpeechEnvironment {
  const globalObject = globalThis as typeof globalThis & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const secureContext = typeof window === 'undefined' ? false : window.isSecureContext;
  const webAssembly = typeof WebAssembly === 'object';
  const mediaDevices =
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';
  const audioContext =
    typeof globalObject.AudioContext === 'function' ||
    typeof globalObject.webkitAudioContext === 'function';

  const reasons: string[] = [];
  if (!secureContext) reasons.push('يلزم اتصال آمن (HTTPS) أو localhost.');
  if (!webAssembly) reasons.push('متصفحك لا يدعم WebAssembly.');
  if (!mediaDevices) reasons.push('لا تتوفر واجهة الميكروفون في هذا المتصفح.');
  if (!audioContext) reasons.push('لا يتوفر محرّك الصوت في هذا المتصفح.');

  return {
    secureContext,
    webAssembly,
    mediaDevices,
    audioContext,
    supported: reasons.length === 0,
    reasons,
  };
}

export function toSpeechError(error: unknown): SpeechError {
  if (error instanceof SpeechError) return error;
  if (error instanceof Error) {
    if (error.name === 'AbortError' || error.name === 'DOMException') {
      if (error.name === 'AbortError') {
        return new SpeechError('aborted', 'تم إلغاء العملية.', { cause: error });
      }
    }
    if (error.name === 'MicrophoneError') {
      const reason = (error as Error & { reason?: string }).reason;
      if (reason === 'denied') {
        return new SpeechError('microphone-denied', 'تم رفض إذن الميكروفون.', { cause: error });
      }
      if (reason === 'insecure-context') {
        return new SpeechError('insecure-context', 'يلزم سياق آمن للميكروفون.', { cause: error });
      }
      return new SpeechError('microphone-unavailable', 'الميكروفون غير متاح.', { cause: error });
    }
    if (error.message.includes('Resolve') || error.message.includes('fetch')) {
      return new SpeechError('model-load-failed', error.message, { cause: error });
    }
    return new SpeechError('listen-failed', error.message, { cause: error });
  }
  return new SpeechError('listen-failed', 'خطأ غير معروف في محرّك التلاوة.', { cause: error });
}
