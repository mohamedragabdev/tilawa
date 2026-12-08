import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Search,
  Square,
  XCircle,
} from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { useSettingsStore } from '@/application/stores/settings-store';
import { useEngineStore } from '@/application/stores/engine-store';
import { useAudioPlayerStore } from '@/application/stores/audio-player-store';
import { toast } from '@/application/stores/toast-store';
import { useSpeechCapture } from '@/features/speech/use-speech-capture';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, EmptyState, Progress, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Field, Input, SegmentedControl, Select } from '@/components/ui/form';
import { AyahText } from '@/components/quran/AyahText';
import { AyahAudioButton } from '@/features/listen/AyahAudioButton';
import { FeedbackLegend } from '@/components/quran/FeedbackLegend';
import { checkSpeechEnvironment, SPEECH_ERROR_MESSAGES } from '@/infrastructure/speech';
import {
  finishMemorizationTest,
  MINIMUM_PASS_COVERAGE,
} from '@/application/services/recitation-service';
import { listAllTests } from '@/infrastructure/db/repositories/sessions-repository';
import { MISTAKE_LABELS, type MemorizationTestRecord } from '@/infrastructure/db/records';
import {
  EMPTY_TEST_FILTER,
  filterTests,
  paginate,
  type TestOutcomeFilter,
} from '@/domain/memorization/history';
import type { MemorizationEvaluation } from '@/domain/memorization/evaluation';
import type { WordFeedback } from '@/domain/pronunciation';
import { formatDateTime, formatDuration } from '@/lib/date';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';
import type { Passage } from '@/domain/types';

interface TestResultView {
  evaluation: MemorizationEvaluation;
  durationMs: number;
  passage: Passage;
}

const PAGE_SIZE = 5;

const CONCEAL_LABELS = {
  full: 'إخفاء كامل',
  progressive: 'كشف تدريجي',
  review: 'مراجعة',
} as const;

export default function TestPage() {
  const qi = useQuran();
  const [searchParams] = useSearchParams();
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.update);
  const engineStatus = useEngineStore((state) => state.status);
  const engineProgress = useEngineStore((state) => state.progress);
  const loadEngine = useEngineStore((state) => state.load);

  const capture = useSpeechCapture();
  const player = useAudioPlayerStore();
  const environment = useMemo(() => checkSpeechEnvironment(), []);
  const [result, setResult] = useState<TestResultView | null>(null);
  const [historyDetail, setHistoryDetail] = useState<MemorizationTestRecord | null>(null);
  const autoLoaded = useRef(false);

  const [surah, setSurah] = useState(() => {
    const value = Number.parseInt(searchParams.get('surah') ?? '', 10);
    return Number.isFinite(value) && value >= 1 && value <= 114 ? value : 1;
  });
  const [fromAyah, setFromAyah] = useState(() => {
    const value = Number.parseInt(searchParams.get('from') ?? '', 10);
    return Number.isFinite(value) && value >= 1 ? value : 1;
  });
  const [toAyah, setToAyah] = useState(() => {
    const value = Number.parseInt(searchParams.get('to') ?? '', 10);
    return Number.isFinite(value) && value >= 1 ? value : 1;
  });

  const surahMeta = qi.requireSurah(surah);
  const maxAyah = surahMeta.ayahs;

  const safeFromAyah = Math.min(Math.max(1, fromAyah), maxAyah);
  const safeToAyah = Math.min(Math.max(1, toAyah), maxAyah);

  useEffect(() => {
    if (autoLoaded.current) return;
    autoLoaded.current = true;
    if (environment.supported && engineStatus === 'idle') {
      void loadEngine(settings.modelTier);
    }
  }, [environment.supported, engineStatus, loadEngine, settings.modelTier]);

  const passage: Passage = useMemo(
    () => ({
      surah,
      fromAyah: Math.min(safeFromAyah, safeToAyah),
      toAyah: Math.max(safeFromAyah, safeToAyah),
    }),
    [surah, safeFromAyah, safeToAyah],
  );
  const passageAyahs = qi.getPassage(passage);
  const wordCount = qi.countWords(passageAyahs);

  const allTests = useLiveQuery(() => listAllTests(), []);
  const [historySurah, setHistorySurah] = useState<number | null>(null);
  const [historyOutcome, setHistoryOutcome] = useState<TestOutcomeFilter>('all');
  const [historyPage, setHistoryPage] = useState(1);

  const filteredHistory = useMemo(
    () =>
      filterTests(allTests ?? [], {
        ...EMPTY_TEST_FILTER,
        surah: historySurah,
        outcome: historyOutcome,
      }),
    [allTests, historySurah, historyOutcome],
  );
  const historyPageData = useMemo(
    () => paginate(filteredHistory, historyPage, PAGE_SIZE),
    [filteredHistory, historyPage],
  );

  // Historical highlighting is replayed from the stored per-word snapshot. It is
  // never recomputed, so a later scoring change cannot rewrite an old attempt.
  const historyDetailView = useMemo(() => {
    if (!historyDetail) return null;
    const detailPassage: Passage = {
      surah: historyDetail.surah,
      fromAyah: historyDetail.fromAyah,
      toAyah: historyDetail.toAyah,
    };
    const feedback = new Map<string, WordFeedback>();
    for (const word of historyDetail.evaluatedWords ?? []) {
      if (word.state === 'pending') continue;
      feedback.set(`${word.surah}:${word.ayah}:${word.word}`, {
        state: word.state,
        reason: word.reason,
        confidence: word.confidence,
        verified: word.verified,
        source: 'engine',
      });
    }
    return {
      test: historyDetail,
      passage: detailPassage,
      ayahs: qi.getPassage(detailPassage),
      feedback,
    };
  }, [historyDetail, qi]);

  const savedRef = useRef<string | null>(null);
  useEffect(() => {
    const summary = capture.summary;
    if (!summary || capture.status !== 'finished') return;
    if (savedRef.current === summary.startedAt) return;
    savedRef.current = summary.startedAt;

    void finishMemorizationTest(
      {
        startedAt: summary.startedAt,
        durationMs: summary.durationMs,
        passage,
        ayahs: summary.ayahs,
        wordsRecited: summary.wordsRecited,
        repeated: summary.repeated,
        mistakes: summary.mistakes,
        model: summary.model,
        threshold: settings.passThreshold,
        trackId: null,
        alignment: summary.alignment,
      },
      qi,
    )
      .then((out) => {
        setResult({
          evaluation: out.evaluation,
          durationMs: out.test.durationMs,
          passage,
        });
        toast(
          out.passed
            ? 'أُجيز المقطع — سُجّل في محفوظاتك'
            : out.recognized
              ? 'حُفظت نتيجة الاختبار'
              : 'لم يتم التعرف على تلاوة كافية',
          out.passed ? 'success' : out.recognized ? 'info' : 'error',
        );
      })
      .catch(() => toast('تعذّر حفظ نتيجة الاختبار', 'error'));
  }, [capture.status, capture.summary, passage, qi, settings.passThreshold]);

  const active = capture.status === 'active' || capture.status === 'starting';
  const canStart = engineStatus === 'ready' && environment.supported;
  const start = async () => {
    setResult(null);
    savedRef.current = null;
    capture.reset();
    const outcome = await capture.start({
      mode: 'memorization',
      passage,
      policy: {
        confirm: settings.confirmPolicy,
        confirmDelayMs: 1200,
        minConfidence: settings.minConfidence,
        countSelfCorrections: settings.countSelfCorrections,
      },
      vad: settings.vad,
    });
    if (outcome === 'failed') {
      toast('تعذّر بدء الاختبار. راجع إعدادات الميكروفون والمحرّك.', 'error');
    }
  };

  const stop = async () => {
    const summary = await capture.stop();
    if (summary && summary.wordsRecited === 0) {
      toast('لم يتعرّف المحرّك على أي كلمة، فلن تُحتسب نتيجة.', 'error');
    }
  };

  const confirmedMistakes = capture.liveMistakes.filter((mistake) => mistake.state === 'confirmed');
  const revealedKeys = useMemo(() => {
    if (settings.concealMode === 'review') {
      const keys = new Set<string>();
      for (let ayah = passage.fromAyah; ayah <= passage.toAyah; ayah += 1) {
        keys.add(`${passage.surah}:${ayah}`);
      }
      return keys;
    }
    if (settings.concealMode === 'progressive') {
      const keys = new Set(capture.ayahs.map((ayah) => `${ayah.surah}:${ayah.ayah}`));
      if (capture.expected) keys.add(`${capture.expected.surah}:${capture.expected.ayah}`);
      return keys;
    }
    return new Set<string>();
  }, [capture.ayahs, capture.expected, passage, settings.concealMode]);

  const showTextBeforeAttempt = !result && !active && settings.concealMode === 'review';
  const textVisible = Boolean(result) || settings.concealMode === 'review' || active;

  const renderPassage = (mode: 'feedback' | 'expected' | 'plain') => (
    <div className="max-h-56 space-y-1 overflow-y-auto">
      {passageAyahs
        .filter(
          (ayah) =>
            !active ||
            settings.concealMode !== 'progressive' ||
            revealedKeys.has(`${ayah.s}:${ayah.a}`),
        )
        .map((ayah) => {
          const key = `${ayah.s}:${ayah.a}`;
          const isRevealed = revealedKeys.has(key);
          if (active && settings.concealMode === 'full') {
            return (
              <p key={key} className="text-xs text-muted">
                الآية {toArabicDigits(ayah.a)} · قيد التسميع
              </p>
            );
          }
          if (active && settings.concealMode === 'progressive' && !isRevealed) {
            return (
              <p key={key} className="text-xs text-muted">
                الآية {toArabicDigits(ayah.a)} · لم تُسمع بعد
              </p>
            );
          }
          const playing =
            player.track?.mode === 'ayah' &&
            player.track.surah === ayah.s &&
            player.track.ayah === ayah.a &&
            player.status === 'playing';
          return (
            <div
              key={key}
              className={cn(
                'flex items-start gap-2 rounded-lg px-1 transition-colors',
                playing && 'bg-brand-soft/50',
              )}
              aria-current={playing ? 'true' : undefined}
            >
              <AyahText
                ayah={ayah}
                className="text-[1.15rem] leading-9"
                {...(mode === 'feedback' && settings.showWordFeedback
                  ? { feedback: capture.feedback }
                  : {})}
                expectedWord={
                  mode === 'expected' &&
                  capture.expected?.surah === ayah.s &&
                  capture.expected?.ayah === ayah.a
                    ? capture.expected.word
                    : null
                }
              />
              {mode === 'feedback' ? (
                <span className="shrink-0 pt-1">
                  <AyahAudioButton ayah={ayah} surahName={surahMeta.name} />
                </span>
              ) : null}
            </div>
          );
        })}
    </div>
  );

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="اختبار الحفظ"
        title="سَمِّع مقطعك لنعرف موضع الإتقان"
        description="النص مخفي قبل التسميع وأثناءه في الوضع الكامل. بعد المحاولة فقط يُكشف النص والكلمات المتعرَّف عليها والدقة. لا يُعدّ الاختبار ناجحًا إذا لم يتعرّف المحرّك على تلاوة كافية أو لم تبلغ التغطية ٨٠٪."
        actions={
          <Badge tone="gold">
            <GraduationCap className="size-3.5" /> حد النجاح{' '}
            {toArabicDigits(settings.passThreshold)}٪
          </Badge>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="السورة" htmlFor="test-surah">
                <Select
                  id="test-surah"
                  value={surah}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setSurah(next);
                    setFromAyah(1);
                    setToAyah(Math.min(next === 1 ? 7 : 3, qi.requireSurah(next).ayahs));
                  }}
                  disabled={active}
                >
                  {qi.surahs.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.id}. {item.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="من الآية" htmlFor="test-from">
                <Input
                  id="test-from"
                  type="number"
                  min={1}
                  max={maxAyah}
                  value={safeFromAyah}
                  onChange={(event) => setFromAyah(Number(event.target.value))}
                  disabled={active}
                />
              </Field>
              <Field label="إلى الآية" htmlFor="test-to">
                <Input
                  id="test-to"
                  type="number"
                  min={1}
                  max={maxAyah}
                  value={safeToAyah}
                  onChange={(event) => setToAyah(Number(event.target.value))}
                  disabled={active}
                />
              </Field>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="brand">{toArabicDigits(passageAyahs.length)} آية</Badge>
              <Badge tone="neutral">{toArabicDigits(wordCount)} كلمة</Badge>
              <Badge tone="gold">
                صفحة {toArabicDigits(passageAyahs[0]?.p ?? 1)}
                {passageAyahs.at(-1)?.p !== passageAyahs[0]?.p
                  ? `–${toArabicDigits(passageAyahs.at(-1)?.p ?? 1)}`
                  : ''}
              </Badge>
              <Badge tone={settings.concealMode === 'review' ? 'info' : 'success'}>
                {settings.concealMode === 'review' ? (
                  <Eye className="size-3.5" />
                ) : (
                  <EyeOff className="size-3.5" />
                )}
                {CONCEAL_LABELS[settings.concealMode]}
              </Badge>
            </div>

            <div className="mt-4 rounded-xl border border-line bg-canvas p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted">
                  {active
                    ? 'التسميع جارٍ — لا يُعرض النص في الوضع الكامل'
                    : result
                      ? 'النص والكلمات المتعرَّف عليها'
                      : 'نصّ المقطع المطلوب تسميعه'}
                </p>
                <SegmentedControl
                  label="وضع الإخفاء"
                  value={settings.concealMode}
                  onChange={(concealMode) => void updateSettings({ concealMode })}
                  options={[
                    { value: 'full', label: 'إخفاء كامل' },
                    { value: 'progressive', label: 'كشف تدريجي' },
                    { value: 'review', label: 'مراجعة' },
                  ]}
                />
              </div>

              {!textVisible || (!showTextBeforeAttempt && !active && !result) ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center">
                  <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand-ink">
                    <EyeOff className="size-5" />
                  </span>
                  <p className="text-sm font-medium text-ink">النص مخفي حتى تبدأ التسميع</p>
                  <p className="max-w-sm text-xs leading-6 text-muted">
                    سورة {surahMeta.name} · الآيات {toArabicDigits(passage.fromAyah)}–
                    {toArabicDigits(passage.toAyah)} · {toArabicDigits(wordCount)} كلمة. لن يظهر أي
                    نص قرآني أو تلميح في التسمية أو قارئ الشاشة قبل المحاولة.
                  </p>
                </div>
              ) : active && settings.concealMode === 'full' ? (
                <div className="space-y-2 py-2" aria-live="polite">
                  <p className="text-sm font-medium text-ink">يستمع المحرّك الآن…</p>
                  <p className="text-xs text-muted">
                    تُميَّز الآيات المسمَّعة فقط بعد إنهاء المحاولة. الكلمة الحالية غير معروضة.
                  </p>
                  <p className="text-xs text-muted">
                    تقدّم التقاط الصوت: {toArabicDigits(capture.ayahs.length)} /{' '}
                    {toArabicDigits(passageAyahs.length)} آية
                  </p>
                </div>
              ) : (
                renderPassage(result ? 'feedback' : active ? 'expected' : 'plain')
              )}
            </div>

            {result ? <FeedbackLegend className="mt-3" /> : null}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <label className="flex flex-1 items-center gap-2 text-xs text-muted">
                <span className="shrink-0">حد النجاح</span>
                <input
                  type="range"
                  min={60}
                  max={100}
                  step={1}
                  value={settings.passThreshold}
                  onChange={(event) =>
                    void updateSettings({ passThreshold: Number(event.target.value) })
                  }
                  className="flex-1 accent-[var(--c-brand)]"
                  aria-label="حد النجاح"
                />
                <span className="w-10 text-left tabular-nums">
                  {toArabicDigits(settings.passThreshold)}٪
                </span>
              </label>
              {engineStatus === 'ready' ? (
                active ? (
                  <Button variant="danger" onClick={() => void stop()}>
                    <Square className="size-4" /> أنهِ التسميع
                  </Button>
                ) : (
                  <Button onClick={() => void start()} disabled={!canStart}>
                    <Play className="size-4" /> ابدأ التسميع
                  </Button>
                )
              ) : (
                <Button
                  onClick={() => void loadEngine(settings.modelTier)}
                  loading={engineStatus === 'loading'}
                  disabled={!environment.supported}
                >
                  <Download className="size-4" /> جهّز المحرّك
                </Button>
              )}
            </div>

            {engineStatus === 'loading' && engineProgress ? (
              <div className="mt-3 space-y-1.5">
                <Progress value={engineProgress.fraction * 100} />
                <p className="text-[0.7rem] text-muted">
                  تحميل النموذج {(engineProgress.loaded / 1024 / 1024).toFixed(1)} /{' '}
                  {(engineProgress.total / 1024 / 1024).toFixed(1)} م.ب
                </p>
              </div>
            ) : null}

            {!environment.supported ? (
              <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-xs leading-6 text-danger">
                {environment.reasons.join(' ')}
              </p>
            ) : null}
            {capture.error ? (
              <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-xs leading-6 text-danger">
                {SPEECH_ERROR_MESSAGES[capture.error.code] || capture.error.message}
              </p>
            ) : null}
            {capture.recognitionError ? (
              <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-xs leading-6 text-danger">
                {SPEECH_ERROR_MESSAGES[capture.recognitionError.code] ||
                  capture.recognitionError.message}
              </p>
            ) : null}
          </Card>

          {active ? (
            <Card className="border-brand/40 p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="grid size-9 place-items-center rounded-full bg-danger-soft text-danger">
                    <Mic className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">جارٍ التسميع</p>
                    <p className="text-xs text-muted" aria-live="polite">
                      {formatDuration(capture.elapsedMs)} · {toArabicDigits(capture.wordsRecited)}{' '}
                      كلمة
                      {capture.wordsRecited === 0
                        ? capture.hasSignal
                          ? ' · يستمع… لم يتعرّف على كلمات بعد'
                          : ' · لم يُسمع صوت بعد'
                        : ''}
                    </p>
                  </div>
                </div>
                <Badge tone={capture.trackerState === 'locked' ? 'success' : 'gold'}>
                  {capture.trackerState === 'locked' ? 'موضع مثبّت' : 'يتتبّع…'}
                </Badge>
              </div>
              {capture.expected ? (
                <p className="mt-3 text-xs text-muted">
                  الموضع المتتبَّع: {qi.getSurahName(capture.expected.surah)} · الآية{' '}
                  {toArabicDigits(capture.expected.ayah)}
                </p>
              ) : (
                <p className="mt-3 text-sm text-muted">انتظر حتى يُثبّت المحرّك موضعك…</p>
              )}
              {settings.concealMode === 'review' && capture.expected
                ? (() => {
                    const ayah = qi.getAyah(capture.expected.surah, capture.expected.ayah);
                    return ayah ? (
                      <AyahText ayah={ayah} expectedWord={capture.expected.word} />
                    ) : null;
                  })()
                : null}
              {confirmedMistakes.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {confirmedMistakes.slice(-8).map((mistake) => (
                    <Badge key={mistake.id} tone="danger">
                      {(MISTAKE_LABELS as Record<string, string>)[mistake.errorClass] ??
                        mistake.errorClass}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </Card>
          ) : null}

          {result ? (
            <Card
              className={cn(
                'overflow-hidden border-2',
                result.evaluation.passed ? 'border-success/50' : 'border-gold/50',
              )}
            >
              <div
                className={cn(
                  'flex flex-wrap items-center justify-between gap-3 p-5',
                  result.evaluation.passed ? 'bg-success-soft/60' : 'bg-gold-soft/50',
                )}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      'grid size-12 place-items-center rounded-xl',
                      result.evaluation.passed ? 'bg-success text-white' : 'bg-gold text-white',
                    )}
                  >
                    {result.evaluation.passed ? (
                      <CheckCircle2 className="size-6" />
                    ) : (
                      <AlertTriangle className="size-6" />
                    )}
                  </span>
                  <div>
                    <p className="text-lg font-bold text-ink">
                      {result.evaluation.passed ? 'أُجيز المقطع' : 'لم يُجَز بعد'}
                    </p>
                    <p className="max-w-md text-xs leading-6 text-muted">
                      {result.evaluation.explanation}
                    </p>
                  </div>
                </div>
                <div className="text-left">
                  <p className="text-xs text-muted">الدقة</p>
                  <p className="text-2xl font-bold tabular-nums text-ink">
                    {toArabicDigits(result.evaluation.accuracy)}٪
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-4">
                <div>
                  <p className="text-xs text-muted">صحيحة</p>
                  <p className="font-semibold text-success">
                    {toArabicDigits(result.evaluation.correct)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">خاطئة</p>
                  <p className="font-semibold text-danger">
                    {toArabicDigits(result.evaluation.incorrect)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">مفقودة</p>
                  <p className="font-semibold text-danger">
                    {toArabicDigits(result.evaluation.missing)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">مكرّرة</p>
                  <p className="font-semibold text-ink">
                    {toArabicDigits(result.evaluation.repeated)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">غير مؤكدة</p>
                  <p className="font-semibold text-gold">
                    {toArabicDigits(result.evaluation.uncertain)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">غير مدعومة</p>
                  <p className="font-semibold text-info">
                    {toArabicDigits(result.evaluation.unsupported)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">التغطية</p>
                  <p className="font-semibold text-ink">
                    {toArabicDigits(result.evaluation.coverage)}٪
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">المدة</p>
                  <p className="font-semibold text-ink">{formatDuration(result.durationMs)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted">التعرّف</p>
                  <p
                    className={cn(
                      'font-semibold',
                      result.evaluation.recognized ? 'text-success' : 'text-danger',
                    )}
                  >
                    {result.evaluation.recognized ? 'تم' : 'لم يتم'}
                  </p>
                </div>
              </div>

              <div className="border-t border-line px-5 py-3 text-xs leading-6 text-muted">
                <p>
                  النجاح يتطلب تعرّفًا فعليًا، وتغطية ≥ {toArabicDigits(MINIMUM_PASS_COVERAGE)}٪، ودقة
                  ≥ {toArabicDigits(result.evaluation.threshold)}٪. الدقة أقل من نصف الحد (
                  {toArabicDigits(result.evaluation.halfThreshold)}٪) رسوب تلقائي. «غير المؤكدة» لا
                  تُحتسب خطأً مؤكدًا أبدًا.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-line p-4">
                <Link
                  to={`/read/surah/${result.passage.surah}?ayah=${result.passage.fromAyah}`}
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-brand px-3 text-xs font-medium text-white"
                >
                  مراجعة النص <ArrowLeft className="size-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    capture.reset();
                    savedRef.current = null;
                  }}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-line px-3 text-xs font-medium text-ink"
                >
                  <RotateCcw className="size-3.5" /> اختبار جديد
                </button>
              </div>
            </Card>
          ) : null}

          {historyDetailView ? (
            <Card className="p-5" aria-label="تفاصيل اختبار محفوظ">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-ink">
                    {qi.getSurahName(historyDetailView.test.surah)} ·{' '}
                    {toArabicDigits(historyDetailView.test.fromAyah)}–
                    {toArabicDigits(historyDetailView.test.toAyah)}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    نتيجة محفوظة كما حُسبت في نسخة التقييم{' '}
                    {toArabicDigits(historyDetailView.test.scoringVersion)} ·{' '}
                    {formatDateTime(historyDetailView.test.createdAt)}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setHistoryDetail(null)}>
                  إغلاق
                </Button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl border border-line bg-canvas p-3 text-xs sm:grid-cols-4">
                <div>
                  <p className="text-muted">الدقة</p>
                  <p className="font-semibold text-ink">
                    {toArabicDigits(historyDetailView.test.accuracy)}٪
                  </p>
                </div>
                <div>
                  <p className="text-muted">صحيحة</p>
                  <p className="font-semibold text-success">
                    {toArabicDigits(historyDetailView.test.correct)}
                  </p>
                </div>
                <div>
                  <p className="text-muted">خاطئة</p>
                  <p className="font-semibold text-danger">
                    {toArabicDigits(historyDetailView.test.incorrect)}
                  </p>
                </div>
                <div>
                  <p className="text-muted">مفقودة</p>
                  <p className="font-semibold text-danger">
                    {toArabicDigits(historyDetailView.test.missing)}
                  </p>
                </div>
              </div>
              <div className="mt-3 max-h-72 space-y-1 overflow-y-auto">
                {historyDetailView.ayahs.map((ayah) => (
                  <AyahText
                    key={`${ayah.s}:${ayah.a}`}
                    ayah={ayah}
                    className="text-[1.1rem] leading-9"
                    feedback={historyDetailView.feedback}
                  />
                ))}
              </div>
              <FeedbackLegend className="mt-3" />
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold text-ink">سجل الاختبارات</h2>
              <GraduationCap className="size-4 text-muted" />
            </div>
            <div className="space-y-2 border-b border-line p-3">
              <div className="flex gap-2">
                <Select
                  aria-label="تصفية السجل بالسورة"
                  value={historySurah ?? ''}
                  onChange={(event) => {
                    setHistorySurah(event.target.value ? Number(event.target.value) : null);
                    setHistoryPage(1);
                  }}
                  className="h-9 text-xs"
                >
                  <option value="">كل السور</option>
                  {qi.surahs.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="تصفية السجل بالنتيجة"
                  value={historyOutcome}
                  onChange={(event) => {
                    setHistoryOutcome(event.target.value as TestOutcomeFilter);
                    setHistoryPage(1);
                  }}
                  className="h-9 text-xs"
                >
                  <option value="all">الكل</option>
                  <option value="passed">ناجح</option>
                  <option value="failed">راسب</option>
                </Select>
              </div>
            </div>
            <div className="p-4">
              {allTests === undefined ? (
                <div className="space-y-2">
                  <Skeleton className="h-12" />
                  <Skeleton className="h-12" />
                </div>
              ) : filteredHistory.length === 0 ? (
                <EmptyState
                  title="لا اختبارات مطابقة"
                  description="ستظهر نتائجك هنا بعد أول تسميع، ويمكنك تصفيتها بالسورة والنتيجة."
                />
              ) : (
                <>
                  <ul className="space-y-2">
                    {historyPageData.items.map((test) => (
                      <li key={test.id} className="rounded-xl border border-line p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium text-ink">
                            {qi.getSurahName(test.surah)} · {toArabicDigits(test.fromAyah)}–
                            {toArabicDigits(test.toAyah)}
                          </span>
                          {test.passed ? (
                            <CheckCircle2 className="size-4 shrink-0 text-success" />
                          ) : (
                            <XCircle className="size-4 shrink-0 text-muted" />
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                          <span>دقة {toArabicDigits(test.accuracy)}٪</span>
                          <span>تغطية {toArabicDigits(test.coverage)}٪</span>
                          <span>صحيحة {toArabicDigits(test.correct)}</span>
                          <span>خطأ {toArabicDigits(test.incorrect)}</span>
                          <span>مفقودة {toArabicDigits(test.missing)}</span>
                          {test.uncertain > 0 ? (
                            <span>غير مؤكدة {toArabicDigits(test.uncertain)}</span>
                          ) : null}
                          <span className="ms-auto">{formatDateTime(test.createdAt)}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.7rem] text-muted">
                          <span>مدة {formatDuration(test.durationMs)}</span>
                          <span>حد النجاح {toArabicDigits(test.threshold)}٪</span>
                          {test.hardFail ? <span className="text-danger">رسوب تلقائي</span> : null}
                        </div>
                        {(() => {
                          const confirmed = test.mistakes
                            .filter(
                              (mistake) =>
                                mistake.state !== 'suspected' && mistake.state !== 'resolved',
                            )
                            .slice(0, 4);
                          if (confirmed.length === 0) return null;
                          return (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {confirmed.map((mistake) => (
                                <Link
                                  key={mistake.id}
                                  to={`/read/surah/${mistake.surah}?ayah=${mistake.ayah}`}
                                  className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[0.68rem] text-danger hover:underline"
                                  aria-label={`فتح الآية ${mistake.ayah} عند الخطأ`}
                                >
                                  {(MISTAKE_LABELS as Record<string, string>)[mistake.errorClass] ??
                                    mistake.errorClass}{' '}
                                  · {toArabicDigits(mistake.ayah)}
                                </Link>
                              ))}
                            </div>
                          );
                        })()}
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          {(test.evaluatedWords?.length ?? 0) > 0 ? (
                            <button
                              type="button"
                              onClick={() => setHistoryDetail(test)}
                              className="inline-flex items-center gap-1 text-[0.7rem] font-medium text-brand"
                            >
                              <Eye className="size-3" /> عرض الكلمات
                            </button>
                          ) : null}
                          <Link
                            to={`/read/surah/${test.surah}?ayah=${test.fromAyah}`}
                            className="inline-flex items-center gap-1 text-[0.7rem] font-medium text-brand"
                          >
                            <Search className="size-3" /> فتح الآيات
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setHistoryPage((value) => Math.max(1, value - 1))}
                      disabled={historyPageData.page <= 1}
                      aria-label="الصفحة السابقة"
                    >
                      <ChevronRight className="size-4" /> السابق
                    </Button>
                    <span>
                      {toArabicDigits(historyPageData.page)} /{' '}
                      {toArabicDigits(historyPageData.pageCount)} ·{' '}
                      {toArabicDigits(historyPageData.total)} اختبار
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setHistoryPage((value) => Math.min(historyPageData.pageCount, value + 1))
                      }
                      disabled={historyPageData.page >= historyPageData.pageCount}
                      aria-label="الصفحة التالية"
                    >
                      التالي <ChevronLeft className="size-4" />
                    </Button>
                  </div>
                </>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-ink">كيف تُحسب الدقة؟</h2>
            <p className="text-xs leading-6 text-muted">
              الدقة = الكلمات الصحيحة ÷ كلمات المقطع. كل خطأ مؤكد (كلمة خاطئة أو محذوفة أو زائدة أو
              مقطع متجاوز) يُحسب ككلمة مفقودة. «غير المؤكدة» و«غير المدعومة» تُعرض للمعلومات ولا تُحتسب
              خطأً. لا يُجاز المقطع إذا كانت التغطية أقل من {toArabicDigits(MINIMUM_PASS_COVERAGE)}٪
              أو لم يُتعرَّف على أي كلمة، أو كانت الدقة أقل من نصف حد النجاح.
            </p>
            <div className="mt-3 flex items-center gap-2 text-xs text-muted">
              <Loader2 className="size-3.5" />
              يُعالج الصوت على الجهاز ولا يُحفظ.
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
