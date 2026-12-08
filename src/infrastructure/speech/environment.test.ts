import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkSpeechEnvironment, toSpeechError } from './environment';
import { SpeechError } from './types';
import { summarizeError } from './debug';

describe('checkSpeechEnvironment', () => {
  const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  const originalAudioContext = (globalThis as { AudioContext?: unknown }).AudioContext;
  const originalSecureContext = Object.getOwnPropertyDescriptor(window, 'isSecureContext');

  afterEach(() => {
    if (originalMediaDevices) {
      Object.defineProperty(navigator, 'mediaDevices', originalMediaDevices);
    } else {
      Reflect.deleteProperty(navigator, 'mediaDevices');
    }
    (globalThis as { AudioContext?: unknown }).AudioContext = originalAudioContext;
    if (originalSecureContext) {
      Object.defineProperty(window, 'isSecureContext', originalSecureContext);
    }
    vi.restoreAllMocks();
  });

  it('reports every missing capability and never claims support', () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    (globalThis as { AudioContext?: unknown }).AudioContext = undefined;

    const environment = checkSpeechEnvironment();

    expect(environment.webAssembly).toBe(true);
    expect(environment.mediaDevices).toBe(false);
    expect(environment.audioContext).toBe(false);
    expect(environment.supported).toBe(false);
    expect(environment.reasons.join(' ')).toContain('الميكروفون');
    expect(environment.reasons.join(' ')).toContain('الصوت');
  });

  it('is supported when the microphone, audio context and secure context exist', () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: () => Promise.reject(new Error('not used')) },
    });
    (globalThis as { AudioContext?: unknown }).AudioContext = class {};
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });

    const environment = checkSpeechEnvironment();

    expect(environment.secureContext).toBe(true);
    expect(environment.supported).toBe(true);
    expect(environment.reasons).toEqual([]);
  });
});

describe('toSpeechError', () => {
  it('passes an existing SpeechError through unchanged', () => {
    const original = new SpeechError('not-loaded', 'لم يُجهّز');
    expect(toSpeechError(original)).toBe(original);
  });

  it('maps microphone denial, insecure context and unavailability', () => {
    const make = (reason: string) =>
      Object.assign(new Error('mic'), { name: 'MicrophoneError', reason });

    expect(toSpeechError(make('denied')).code).toBe('microphone-denied');
    expect(toSpeechError(make('insecure-context')).code).toBe('insecure-context');
    expect(toSpeechError(make('unavailable')).code).toBe('microphone-unavailable');
  });

  it('maps an aborted load and keeps the underlying message for unknown failures', () => {
    const abort = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    expect(toSpeechError(abort).code).toBe('aborted');

    const unknown = toSpeechError(new Error('something exploded'));
    expect(unknown.code).toBe('listen-failed');
    expect(unknown.message).toBe('something exploded');

    expect(toSpeechError('plain string').code).toBe('listen-failed');
  });
});

describe('summarizeError', () => {
  it('never stringifies an object into "[object Object]"', () => {
    const summary = summarizeError({ name: 'WeirdError', message: { nested: true } });
    expect(summary.name).toBe('WeirdError');
    expect(summary.message).not.toContain('[object Object]');
    expect(summary.message).toContain('nested');
  });

  it('survives circular objects and exposes stage/reason metadata', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(summarizeError(circular).message).toBe('[Object]');
    expect(summarizeError({ stage: 'model', reason: 'denied' })).toMatchObject({
      stage: 'model',
      reason: 'denied',
    });
    expect(summarizeError(42)).toEqual({ name: 'number', message: '42' });
  });
});
