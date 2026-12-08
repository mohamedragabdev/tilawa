import { useCallback, useEffect, useRef, useState } from 'react';
import type { AyahRef, Passage, TrackerState } from '@/domain/types';
import { useQuran } from '@/app/providers/quran-context';
import type { EngineInfoRecord, RecitationMistakeRecord } from '@/infrastructure/db/records';
import {
  checkSpeechEnvironment,
  getSpeechAdapter,
  isKnownMistakeClass,
  SPEECH_ERROR_MESSAGES,
  SpeechError,
  toSpeechError,
  type MicrophonePort,
  type RecitationPolicyOptions,
  type SpeechEvent,
  type SpeechMistakeInfo,
  type SpeechSessionPort,
  type SpeechSpan,
  type SpeechWordRef,
} from '@/infrastructure/speech';
import { isSpeechDebugEnabled, speechDebug, speechDebugError } from '@/infrastructure/speech/debug';

export type CaptureStatus = 'idle' | 'starting' | 'active' | 'stopping' | 'finished' | 'error';

/**
 * `start()` outcome. Cancellation is reported separately from failure so the UI never
 * shows an error when the user themselves stopped the request (e.g. tapped stop while
 * the permission prompt was still open).
 */
export type CaptureStartOutcome = 'started' | 'cancelled' | 'failed';

export interface CaptureStartOptions {
  mode: 'free' | 'memorization';
  passage: Passage | null;
  policy: RecitationPolicyOptions;
  vad: boolean;
}

export interface CaptureSummary {
  startedAt: string;
  endedAt: string;
  durationMs: number;
  ayahs: AyahRef[];
  wordsRecited: number;
  mistakes: RecitationMistakeRecord[];
  model: EngineInfoRecord;
}

const EMPTY_MODEL: EngineInfoRecord = {
  tier: null,
  modelVersion: null,
  modelRelease: null,
  backend: null,
  sdkVersion: null,
};

function toMistakeRecord(mistake: SpeechMistakeInfo): RecitationMistakeRecord | null {
  if (!isKnownMistakeClass(mistake.errorClass)) return null;
  if (mistake.state === 'suspected') return null;
  return {
    id: mistake.id,
    errorClass: mistake.errorClass,
    state: mistake.state,
    surah: mistake.surah,
    ayah: mistake.ayah,
    word: mistake.word,
    expectedPhonemes: mistake.expectedPhonemes,
    observedPhonemes: mistake.observedPhonemes,
    confidence: mistake.confidence,
    atMs: mistake.timeMs,
  };
}

function releasePrepared(prepared: unknown): void {
  const candidate = prepared as { release?: () => void } | null;
  try {
    candidate?.release?.();
  } catch {
    // Releasing a failed microphone handle must never mask the original error.
  }
}

export interface UseSpeechCaptureResult {
  status: CaptureStatus;
  trackerState: TrackerState;
  expected: SpeechWordRef | null;
  lastWord: SpeechWordRef | null;
  liveMistakes: RecitationMistakeRecord[];
  wordsRecited: number;
  ayahs: AyahRef[];
  level: number;
  elapsedMs: number;
  /** True once the input level has crossed the speech threshold at least once. */
  hasSignal: boolean;
  error: SpeechError | null;
  /** Inference failures reported by the engine while listening (does not stop the session). */
  recognitionError: SpeechError | null;
  summary: CaptureSummary | null;
  start: (options: CaptureStartOptions) => Promise<CaptureStartOutcome>;
  stop: () => Promise<CaptureSummary | null>;
  reset: () => void;
}

/**
 * Bridges the Tilawa engine to React. Only engine events populate state —
 * nothing is synthesized when the model hears nothing.
 */
export function useSpeechCapture(): UseSpeechCaptureResult {
  const qi = useQuran();
  const adapter = getSpeechAdapter();

  const [status, setStatus] = useState<CaptureStatus>('idle');
  const [trackerState, setTrackerState] = useState<TrackerState>('acquiring');
  const [expected, setExpected] = useState<SpeechWordRef | null>(null);
  const [lastWord, setLastWord] = useState<SpeechWordRef | null>(null);
  const [liveMistakes, setLiveMistakes] = useState<RecitationMistakeRecord[]>([]);
  const [wordsRecited, setWordsRecited] = useState(0);
  const [ayahs, setAyahs] = useState<AyahRef[]>([]);
  const [level, setLevel] = useState(-70);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [hasSignal, setHasSignal] = useState(false);
  const [error, setError] = useState<SpeechError | null>(null);
  const [recognitionError, setRecognitionError] = useState<SpeechError | null>(null);
  const [summary, setSummary] = useState<CaptureSummary | null>(null);

  const statusRef = useRef<CaptureStatus>('idle');
  const mountedRef = useRef(true);
  const sessionRef = useRef<SpeechSessionPort | null>(null);
  const micRef = useRef<MicrophonePort | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const startedAtRef = useRef<string | null>(null);
  const startedMsRef = useRef(0);
  const wordsRef = useRef<Set<string>>(new Set());
  const ayahsRef = useRef<Map<string, AyahRef>>(new Map());
  const mistakesRef = useRef<Map<string, RecitationMistakeRecord>>(new Map());
  const stopPromiseRef = useRef<Promise<CaptureSummary | null> | null>(null);
  const cancelStartRef = useRef(false);
  const signalRef = useRef(false);
  const positionCountRef = useRef(0);
  const checkerCountRef = useRef(0);
  const lastLoggedStateRef = useRef<string | null>(null);

  const updateStatus = useCallback((next: CaptureStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const addSpan = useCallback(
    (span: SpeechSpan) => {
      try {
        const startIndex = qi.getGlobalIndex(span.start.surah, span.start.ayah);
        const endIndex = qi.getGlobalIndex(span.end.surah, span.end.ayah);
        if (endIndex < startIndex || endIndex - startIndex > 30) return;
        for (let index = startIndex; index <= endIndex; index += 1) {
          const ayah = qi.getAyahAtGlobal(index);
          if (!ayah) continue;
          const fromWord = index === startIndex ? span.start.word : 1;
          const toWord = index === endIndex ? span.end.word : ayah.w.length;
          for (let word = fromWord; word <= toWord; word += 1) {
            wordsRef.current.add(`${ayah.s}:${ayah.a}:${word}`);
          }
          ayahsRef.current.set(`${ayah.s}:${ayah.a}`, { surah: ayah.s, ayah: ayah.a });
        }
        setWordsRecited(wordsRef.current.size);
        setAyahs(
          Array.from(ayahsRef.current.values()).sort(
            (a, b) => qi.getGlobalIndex(a.surah, a.ayah) - qi.getGlobalIndex(b.surah, b.ayah),
          ),
        );
      } catch {
        // A reference outside the verified dataset is ignored rather than displayed.
      }
    },
    [qi],
  );

  const handleEvent = useCallback(
    (event: SpeechEvent) => {
      if (event.type === 'position') {
        positionCountRef.current += 1;
        setTrackerState(event.state);
        setExpected(event.expected);
        const best = event.observed[0];
        if (best) {
          setLastWord(best.word);
          addSpan(best.span);
        }
        if (isSpeechDebugEnabled() && event.state !== lastLoggedStateRef.current) {
          lastLoggedStateRef.current = event.state;
          speechDebug('info', 'recognition', 'tracker state', {
            state: event.state,
            eventCount: positionCountRef.current,
            best: best?.word ?? null,
            confidence: best ? Number(best.confidence.toFixed(3)) : null,
            expected: event.expected,
          });
        }
        return;
      }
      if (event.type === 'checker') {
        const record = toMistakeRecord(event.mistake);
        if (!record) return;
        checkerCountRef.current += 1;
        mistakesRef.current.set(record.id, record);
        setLiveMistakes(Array.from(mistakesRef.current.values()));
        if (isSpeechDebugEnabled()) {
          speechDebug('info', 'recognition', 'checker event', {
            state: record.state,
            errorClass: record.errorClass,
            word: `${record.surah}:${record.ayah}:${record.word}`,
            count: checkerCountRef.current,
          });
        }
      }
    },
    [addSpan],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
      const mic = micRef.current;
      const session = sessionRef.current;
      micRef.current = null;
      sessionRef.current = null;
      if (mic) {
        void mic
          .stop()
          .catch(() => undefined)
          .finally(() => session?.dispose());
      } else {
        session?.dispose();
      }
    };
  }, []);

  useEffect(() => {
    if (status !== 'active') return;
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startedMsRef.current);
    }, 500);
    return () => window.clearInterval(timer);
  }, [status]);

  const start = useCallback(
    async (options: CaptureStartOptions): Promise<CaptureStartOutcome> => {
      if (
        statusRef.current === 'starting' ||
        statusRef.current === 'active' ||
        statusRef.current === 'stopping'
      ) {
        return 'cancelled';
      }

      if (isSpeechDebugEnabled()) {
        speechDebug('info', 'capture', 'start requested', {
          mode: options.mode,
          passage: options.passage,
          vad: options.vad,
        });
      }

      const environment = checkSpeechEnvironment();
      if (isSpeechDebugEnabled()) {
        speechDebug('info', 'capture', 'environment probe', {
          secureContext: environment.secureContext,
          webAssembly: environment.webAssembly,
          mediaDevices: environment.mediaDevices,
          audioContext: environment.audioContext,
          supported: environment.supported,
        });
      }
      if (!environment.supported) {
        setError(new SpeechError('unsupported', environment.reasons.join(' ')));
        updateStatus('error');
        return 'failed';
      }
      if (!adapter.isLoaded()) {
        setError(new SpeechError('not-loaded', SPEECH_ERROR_MESSAGES['not-loaded']));
        updateStatus('error');
        return 'failed';
      }

      cancelStartRef.current = false;
      wordsRef.current = new Set();
      ayahsRef.current = new Map();
      mistakesRef.current = new Map();
      setLiveMistakes([]);
      setAyahs([]);
      setWordsRecited(0);
      setTrackerState('acquiring');
      setExpected(null);
      setLastWord(null);
      setSummary(null);
      setError(null);
      setRecognitionError(null);
      setHasSignal(false);
      setElapsedMs(0);
      signalRef.current = false;
      positionCountRef.current = 0;
      checkerCountRef.current = 0;
      lastLoggedStateRef.current = null;
      updateStatus('starting');

      // Must happen synchronously inside the tap handler (iOS Safari).
      let prepared: unknown;
      try {
        prepared = adapter.prepareMicrophone();
      } catch (preparationError) {
        setError(toSpeechError(preparationError));
        updateStatus('error');
        return 'failed';
      }

      let session: SpeechSessionPort;
      try {
        session =
          options.mode === 'memorization' && options.passage
            ? adapter.startMemorization(options.passage, options.policy)
            : adapter.startFree(options.policy);
      } catch (sessionError) {
        releasePrepared(prepared);
        setError(toSpeechError(sessionError));
        updateStatus('error');
        return 'failed';
      }

      sessionRef.current = session;
      startedAtRef.current = session.startedAt;
      startedMsRef.current = Date.now();
      unsubscribeRef.current = session.subscribe(handleEvent);

      try {
        const microphone = await adapter.listen(session, prepared, {
          vad: options.vad,
          onLevel: (db) => {
            setLevel(db);
            if (!signalRef.current && db > -50) {
              signalRef.current = true;
              setHasSignal(true);
              if (isSpeechDebugEnabled())
                speechDebug('info', 'mic', 'audio signal detected', { db });
            }
          },
          onError: (engineError) => {
            const mapped = toSpeechError(engineError);
            setRecognitionError(mapped);
            speechDebugError('audio', 'engine rejected an audio push', engineError);
          },
        });
        // The user may tap stop (or leave the page) while the browser is still
        // resolving the permission prompt. The stream did open, so it must be
        // released and the session disposed — never resurrected as `active`.
        if (cancelStartRef.current || !mountedRef.current) {
          speechDebug('info', 'capture', 'start cancelled while opening the microphone');
          await microphone.stop().catch(() => undefined);
          if (sessionRef.current === session) {
            session.dispose();
            sessionRef.current = null;
          }
          return 'cancelled';
        }
        micRef.current = microphone;
        updateStatus('active');
        if (isSpeechDebugEnabled()) {
          speechDebug('info', 'capture', 'listening active', {
            sampleRate: microphone.sampleRate,
            mode: options.mode,
          });
        }
        return 'started';
      } catch (listenError) {
        releasePrepared(prepared);
        unsubscribeRef.current?.();
        unsubscribeRef.current = null;
        if (sessionRef.current === session) {
          session.dispose();
          sessionRef.current = null;
        }
        if (cancelStartRef.current) {
          speechDebug('info', 'capture', 'listen aborted after cancellation');
          return 'cancelled';
        }
        setError(toSpeechError(listenError));
        updateStatus('error');
        return 'failed';
      }
    },
    [adapter, handleEvent, updateStatus],
  );

  const stop = useCallback(async (): Promise<CaptureSummary | null> => {
    if (stopPromiseRef.current) return stopPromiseRef.current;
    const session = sessionRef.current;
    if (!session) return null;

    if (statusRef.current === 'starting') cancelStartRef.current = true;

    const run = (async (): Promise<CaptureSummary | null> => {
      updateStatus('stopping');
      try {
        if (micRef.current) await micRef.current.stop();
      } catch (stopError) {
        setError(toSpeechError(stopError));
      }
      try {
        await session.end();
      } catch (endError) {
        setError(toSpeechError(endError));
      }

      const finalMistakes = session
        .mistakes()
        .map(toMistakeRecord)
        .filter((mistake): mistake is RecitationMistakeRecord => mistake !== null)
        .filter((mistake) => mistake.state !== 'suspected');

      const result: CaptureSummary = {
        startedAt: startedAtRef.current ?? new Date().toISOString(),
        endedAt: new Date().toISOString(),
        durationMs: Math.max(0, Date.now() - startedMsRef.current),
        ayahs: Array.from(ayahsRef.current.values()).sort(
          (a, b) => qi.getGlobalIndex(a.surah, a.ayah) - qi.getGlobalIndex(b.surah, b.ayah),
        ),
        wordsRecited: wordsRef.current.size,
        mistakes: finalMistakes,
        model: adapter.getModelInfo() ?? EMPTY_MODEL,
      };

      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
      session.dispose();
      sessionRef.current = null;
      micRef.current = null;

      setLiveMistakes(finalMistakes);
      setSummary(result);
      setElapsedMs(result.durationMs);
      updateStatus('finished');
      return result;
    })();

    stopPromiseRef.current = run;
    try {
      return await run;
    } finally {
      stopPromiseRef.current = null;
    }
  }, [adapter, qi, updateStatus]);

  const reset = useCallback(() => {
    if (statusRef.current === 'active' || statusRef.current === 'stopping') return;
    wordsRef.current = new Set();
    ayahsRef.current = new Map();
    mistakesRef.current = new Map();
    setLiveMistakes([]);
    setAyahs([]);
    setWordsRecited(0);
    setTrackerState('acquiring');
    setExpected(null);
    setLastWord(null);
    setSummary(null);
    setError(null);
    setRecognitionError(null);
    setHasSignal(false);
    setElapsedMs(0);
    signalRef.current = false;
    positionCountRef.current = 0;
    checkerCountRef.current = 0;
    lastLoggedStateRef.current = null;
    updateStatus('idle');
  }, [updateStatus]);

  return {
    status,
    trackerState,
    expected,
    lastWord,
    liveMistakes,
    wordsRecited,
    ayahs,
    level,
    elapsedMs,
    hasSignal,
    error,
    recognitionError,
    summary,
    start,
    stop,
    reset,
  };
}
