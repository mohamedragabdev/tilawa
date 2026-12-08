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
  type SpeechWordRef,
} from '@/infrastructure/speech';
import { isSpeechDebugEnabled, speechDebug, speechDebugError } from '@/infrastructure/speech/debug';
import {
  TILAWA_ENGINE_ANALYZER,
  wordKey,
  type EngineMistakeSignal,
  type EngineObservation,
  type WordFeedback,
} from '@/domain/pronunciation';
import {
  alignRecitation,
  countRepeats,
  type AlignmentMistake,
  type AlignmentObservation,
  type ExpectedWord,
  type RecitationAlignment,
} from '@/domain/recitation/alignment';

type PositionSpeechEvent = Extract<SpeechEvent, { type: 'position' }>;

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
  repeated: number;
  mistakes: RecitationMistakeRecord[];
  model: EngineInfoRecord;
  /**
   * Final deterministic word alignment for a memorization passage. `null` for
   * free recitation, where there is no declared expected passage to align to.
   */
  alignment: RecitationAlignment | null;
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

function toAlignmentMistakes(records: readonly RecitationMistakeRecord[]): AlignmentMistake[] {
  const result: AlignmentMistake[] = [];
  for (const record of records) {
    if (record.state === 'suspected') continue;
    result.push({
      id: record.id,
      word: { surah: record.surah, ayah: record.ayah, word: record.word },
      errorClass: record.errorClass,
      state: record.state,
      confidence: record.confidence,
    });
  }
  return result;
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
  repeated: number;
  /** Word-level feedback derived only from engine observations and checker events. */
  feedback: ReadonlyMap<string, WordFeedback>;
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
 *
 * Feedback is not painted from a position event's `span`. The span covers every
 * word of the tracker's current run, including words the reciter skipped. The
 * only trustworthy position is `observed[0].word`, the single most recently
 * matched word, so the hook collects those in arrival order and hands them to
 * `alignRecitation`, which infers gaps, applies checker verdicts and counts each
 * expected word exactly once.
 */
export function useSpeechCapture(): UseSpeechCaptureResult {
  const qi = useQuran();
  const adapter = getSpeechAdapter();

  const [status, setStatus] = useState<CaptureStatus>('idle');
  const [trackerState, setTrackerState] = useState<TrackerState>('acquiring');
  const [expected, setExpected] = useState<SpeechWordRef | null>(null);
  const [lastWord, setLastWord] = useState<SpeechWordRef | null>(null);
  const [liveMistakes, setLiveMistakes] = useState<RecitationMistakeRecord[]>([]);
  const [feedback, setFeedback] = useState<ReadonlyMap<string, WordFeedback>>(() => new Map());
  const [wordsRecited, setWordsRecited] = useState(0);
  const [repeated, setRepeated] = useState(0);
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
  const modeRef = useRef<'free' | 'memorization'>('free');
  /** Every expected word of the declared memorization passage, in order. */
  const expectedWordsRef = useRef<ExpectedWord[]>([]);
  /** Single-word observations in arrival order, used by the aligner. */
  const alignmentObservationsRef = useRef<AlignmentObservation[]>([]);
  /** Best observation per word, kept for the free-recitation analyzer. */
  const observationsRef = useRef<Map<string, EngineObservation>>(new Map());
  const signalsRef = useRef<Map<string, EngineMistakeSignal>>(new Map());
  const mistakesRef = useRef<Map<string, RecitationMistakeRecord>>(new Map());
  /** Distinct words the tracker locked on, used for free-recitation coverage. */
  const heardRef = useRef<Map<string, SpeechWordRef>>(new Map());
  const alignmentRef = useRef<RecitationAlignment | null>(null);
  const minConfidenceRef = useRef(0.6);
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

  const sortAyahs = useCallback(
    (list: readonly AyahRef[]): AyahRef[] =>
      list
        .slice()
        .sort((a, b) => qi.getGlobalIndex(a.surah, a.ayah) - qi.getGlobalIndex(b.surah, b.ayah)),
    [qi],
  );

  const computeAlignment = useCallback(
    (records: readonly RecitationMistakeRecord[]): RecitationAlignment | null => {
      if (modeRef.current !== 'memorization' || expectedWordsRef.current.length === 0) return null;
      return alignRecitation({
        expected: expectedWordsRef.current,
        observations: alignmentObservationsRef.current,
        mistakes: toAlignmentMistakes(records),
        minConfidence: minConfidenceRef.current,
      });
    },
    [],
  );

  const refreshFeedback = useCallback(() => {
    const alignment = computeAlignment(Array.from(mistakesRef.current.values()));
    alignmentRef.current = alignment;

    if (alignment) {
      setFeedback(alignment.feedback);
      setWordsRecited(alignment.reached);
      setRepeated(alignment.repeated);
      const nextAyahs = new Map<string, AyahRef>();
      for (const word of alignment.words) {
        if (word.state === 'pending') continue;
        nextAyahs.set(`${word.ref.surah}:${word.ref.ayah}`, {
          surah: word.ref.surah,
          ayah: word.ref.ayah,
        });
      }
      setAyahs(sortAyahs(Array.from(nextAyahs.values())));
      return;
    }

    const next = TILAWA_ENGINE_ANALYZER.analyze({
      observations: Array.from(observationsRef.current.values()),
      mistakes: Array.from(signalsRef.current.values()),
      minConfidence: minConfidenceRef.current,
    });
    setFeedback(next);
    setWordsRecited(heardRef.current.size);
    setRepeated(countRepeats(alignmentObservationsRef.current));
    const nextAyahs = new Map<string, AyahRef>();
    for (const word of heardRef.current.values()) {
      nextAyahs.set(`${word.surah}:${word.ayah}`, { surah: word.surah, ayah: word.ayah });
    }
    setAyahs(sortAyahs(Array.from(nextAyahs.values())));
  }, [computeAlignment, sortAyahs]);

  const recordPosition = useCallback(
    (event: PositionSpeechEvent, best: PositionSpeechEvent['observed'][number]) => {
      const ref = best.word;
      const key = wordKey(ref.surah, ref.ayah, ref.word);
      const locked = event.state === 'locked';

      // Best observation per word for the free-recitation analyzer.
      const previous = observationsRef.current.get(key);
      if (!(previous?.tracker === 'locked' && !locked)) {
        observationsRef.current.set(key, {
          surah: ref.surah,
          ayah: ref.ayah,
          word: ref.word,
          confidence: best.confidence,
          tracker: event.state,
        });
      }

      if (locked) heardRef.current.set(key, ref);

      // Keep a compact sequence for the aligner. Consecutive reports of the same
      // word in the same state are merged (keeping the best confidence) so the
      // incremental stream cannot inflate or bloat the alignment.
      if (locked || event.state === 'ambiguous' || event.state === 'lost') {
        const list = alignmentObservationsRef.current;
        const last = list.at(-1);
        const sameWord =
          last &&
          last.word.surah === ref.surah &&
          last.word.ayah === ref.ayah &&
          last.word.word === ref.word &&
          last.tracker === event.state;
        if (sameWord && last) {
          if (best.confidence > last.confidence) last.confidence = best.confidence;
        } else {
          list.push({ word: ref, tracker: event.state, confidence: best.confidence });
        }
      }

      refreshFeedback();
    },
    [refreshFeedback],
  );

  const handleEvent = useCallback(
    (event: SpeechEvent) => {
      if (event.type === 'position') {
        positionCountRef.current += 1;
        setTrackerState(event.state);
        setExpected(event.expected);
        const best = event.observed[0];
        if (!best) {
          if (isSpeechDebugEnabled() && event.state !== lastLoggedStateRef.current) {
            lastLoggedStateRef.current = event.state;
            speechDebug('info', 'recognition', 'tracker state', {
              state: event.state,
              eventCount: positionCountRef.current,
              best: null,
              confidence: null,
              expected: event.expected,
            });
          }
          return;
        }

        setLastWord(best.word);
        recordPosition(event, best);

        if (isSpeechDebugEnabled() && event.state !== lastLoggedStateRef.current) {
          lastLoggedStateRef.current = event.state;
          speechDebug('info', 'recognition', 'tracker state', {
            state: event.state,
            eventCount: positionCountRef.current,
            best: `${best.word.surah}:${best.word.ayah}:${best.word.word}`,
            confidence: Number(best.confidence.toFixed(3)),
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
        signalsRef.current.set(record.id, {
          surah: record.surah,
          ayah: record.ayah,
          word: record.word,
          errorClass: record.errorClass,
          state: record.state,
          confidence: record.confidence,
        });
        setLiveMistakes(Array.from(mistakesRef.current.values()));
        refreshFeedback();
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
    [recordPosition, refreshFeedback],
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
      modeRef.current = options.mode;
      expectedWordsRef.current = [];
      if (options.mode === 'memorization' && options.passage) {
        const expectedWords: ExpectedWord[] = [];
        for (const ayah of qi.getPassage(options.passage)) {
          for (let word = 1; word <= ayah.w.length; word += 1) {
            expectedWords.push({ surah: ayah.s, ayah: ayah.a, word });
          }
        }
        expectedWordsRef.current = expectedWords;
      }
      alignmentObservationsRef.current = [];
      observationsRef.current = new Map();
      signalsRef.current = new Map();
      mistakesRef.current = new Map();
      heardRef.current = new Map();
      alignmentRef.current = null;
      minConfidenceRef.current = options.policy.minConfidence;
      setLiveMistakes([]);
      setFeedback(new Map());
      setRepeated(0);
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
    [adapter, handleEvent, qi, updateStatus],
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

      // Finalise the score only now: the engine's confirmed verdicts are final,
      // and every incremental observation that arrived before is already folded
      // into a single state per expected word.
      const finalAlignment = computeAlignment(finalMistakes);
      alignmentRef.current = finalAlignment;

      let finalAyahs: AyahRef[];
      let finalWords: number;
      let finalRepeated: number;

      if (finalAlignment) {
        setFeedback(finalAlignment.feedback);
        finalWords = finalAlignment.reached;
        finalRepeated = finalAlignment.repeated;
        const map = new Map<string, AyahRef>();
        for (const word of finalAlignment.words) {
          if (word.state === 'pending') continue;
          map.set(`${word.ref.surah}:${word.ref.ayah}`, {
            surah: word.ref.surah,
            ayah: word.ref.ayah,
          });
        }
        finalAyahs = sortAyahs(Array.from(map.values()));
      } else {
        const finalSignals = new Map<string, EngineMistakeSignal>();
        for (const mistake of finalMistakes) {
          finalSignals.set(mistake.id, {
            surah: mistake.surah,
            ayah: mistake.ayah,
            word: mistake.word,
            errorClass: mistake.errorClass,
            state: mistake.state,
            confidence: mistake.confidence,
          });
        }
        setFeedback(
          TILAWA_ENGINE_ANALYZER.analyze({
            observations: Array.from(observationsRef.current.values()),
            mistakes: Array.from(finalSignals.values()),
            minConfidence: minConfidenceRef.current,
          }),
        );
        finalWords = heardRef.current.size;
        finalRepeated = countRepeats(alignmentObservationsRef.current);
        const map = new Map<string, AyahRef>();
        for (const word of heardRef.current.values()) {
          map.set(`${word.surah}:${word.ayah}`, { surah: word.surah, ayah: word.ayah });
        }
        finalAyahs = sortAyahs(Array.from(map.values()));
      }

      setLiveMistakes(finalMistakes);
      setWordsRecited(finalWords);
      setRepeated(finalRepeated);
      setAyahs(finalAyahs);

      const result: CaptureSummary = {
        startedAt: startedAtRef.current ?? new Date().toISOString(),
        endedAt: new Date().toISOString(),
        durationMs: Math.max(0, Date.now() - startedMsRef.current),
        ayahs: finalAyahs,
        wordsRecited: finalWords,
        repeated: finalRepeated,
        mistakes: finalMistakes,
        model: adapter.getModelInfo() ?? EMPTY_MODEL,
        alignment: finalAlignment,
      };

      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
      session.dispose();
      sessionRef.current = null;
      micRef.current = null;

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
  }, [adapter, computeAlignment, sortAyahs, updateStatus]);

  const reset = useCallback(() => {
    if (statusRef.current === 'active' || statusRef.current === 'stopping') return;
    modeRef.current = 'free';
    expectedWordsRef.current = [];
    alignmentObservationsRef.current = [];
    observationsRef.current = new Map();
    signalsRef.current = new Map();
    mistakesRef.current = new Map();
    heardRef.current = new Map();
    alignmentRef.current = null;
    setLiveMistakes([]);
    setFeedback(new Map());
    setRepeated(0);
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
    repeated,
    feedback,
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
