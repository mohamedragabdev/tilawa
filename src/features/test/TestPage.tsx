import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  GraduationCap,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Square,
  XCircle,
} from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { useSettingsStore } from '@/application/stores/settings-store';
import { useEngineStore } from '@/application/stores/engine-store';
import { toast } from '@/application/stores/toast-store';
import { useSpeechCapture } from '@/features/speech/use-speech-capture';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, EmptyState, Progress, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/form';
import { AyahText } from '@/components/quran/AyahText';
import { checkSpeechEnvironment, SPEECH_ERROR_MESSAGES } from '@/infrastructure/speech';
import {
  finishMemorizationTest,
  MINIMUM_PASS_COVERAGE,
} from '@/application/services/recitation-service';
import { listTests } from '@/infrastructure/db/repositories/sessions-repository';
import { MISTAKE_LABELS } from '@/infrastructure/db/records';
import { formatDateTime, formatDuration } from '@/lib/date';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';
import type { Passage } from '@/domain/types';

interface TestResultView {
  accuracy: number;
  coverage: number;
  recognized: boolean;
  passed: boolean;
  mistakes: number;
  durationMs: number;
  wordCount: number;
  wordsRecited: number;
  passage: Passage;
}

export default function TestPage() {
  const qi = useQuran();
  const [searchParams] = useSearchParams();
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.update);
  const engineStatus = useEngineStore((state) => state.status);
  const engineProgress = useEngineStore((state) => state.progress);
  const loadEngine = useEngineStore((state) => state.load);

  const capture = useSpeechCapture();
  const environment = useMemo(() => checkSpeechEnvironment(), []);
  const [result, setResult] = useState<TestResultView | null>(null);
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

  const history = useLiveQuery(() => listTests(8), []);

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
        mistakes: summary.mistakes,
        model: summary.model,
        threshold: settings.passThreshold,
        trackId: null,
      },
      qi,
    )
      .then((out) => {
        setResult({
          accuracy: out.accuracy,
          coverage: out.coverage,
          recognized: out.recognized,
          passed: out.passed,
          mistakes: out.test.mistakeCount,
          durationMs: out.test.durationMs,
          wordCount: out.test.wordCount,
          wordsRecited: out.test.wordsRecited,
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

  const confirmedMistakes = capture.liveMistakes.filter((mistake) => mistake.state === 'confirmed');
  const canStart = engineStatus === 'ready' && environment.supported;

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="اختبار الحفظ"
        title="سَمِّع مقطعك لنعرف موضع الإتقان"
        description="اختر مقطعًا، ثم اسمعه بصوتك. تُحسب الدقة على الكلمات الصحيحة من إجمالي كلمات المقطع، ولا يُعدّ الاختبار ناجحًا إذا لم يتعرّف المحرّك على تلاوة كافية."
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
            </div>

            <div className="mt-4 rounded-xl border border-line bg-canvas p-4">
              <p className="mb-2 text-xs text-muted">نصّ المقطع المطلوب تسميعه</p>
              <div className="max-h-44 overflow-y-auto">
                {passageAyahs.map((ayah) => (
                  <AyahText
                    key={`${ayah.s}:${ayah.a}`}
                    ayah={ayah}
                    className="text-[1.15rem] leading-9"
                  />
                ))}
              </div>
            </div>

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
                  <Button variant="danger" onClick={() => void capture.stop()}>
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
              <div className="mt-3">
                <p className="mb-1 text-xs text-muted">الكلمة المتوقعة</p>
                {capture.expected ? (
                  (() => {
                    const ayah = qi.getAyah(capture.expected.surah, capture.expected.ayah);
                    return ayah ? (
                      <AyahText ayah={ayah} expectedWord={capture.expected.word} />
                    ) : null;
                  })()
                ) : (
                  <p className="text-sm text-muted">انتظر حتى يُثبّت المحرّك موضعك…</p>
                )}
              </div>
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
                result.passed ? 'border-success/50' : 'border-gold/50',
              )}
            >
              <div
                className={cn(
                  'flex flex-wrap items-center justify-between gap-3 p-5',
                  result.passed ? 'bg-success-soft/60' : 'bg-gold-soft/50',
                )}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      'grid size-12 place-items-center rounded-xl',
                      result.passed ? 'bg-success text-white' : 'bg-gold text-white',
                    )}
                  >
                    {result.passed ? (
                      <CheckCircle2 className="size-6" />
                    ) : (
                      <AlertTriangle className="size-6" />
                    )}
                  </span>
                  <div>
                    <p className="text-lg font-bold text-ink">
                      {result.passed ? 'أُجيز المقطع' : 'لم يُجَز بعد'}
                    </p>
                    <p className="text-xs text-muted">
                      {result.passed
                        ? 'سُجّلت الآيات في محفوظاتك وأُنشئت بطاقة مراجعة.'
                        : result.recognized
                          ? 'راجع الأخطاء ثم أعد المحاولة.'
                          : 'لم يتعرّف المحرّك على تلاوة كافية، ولن تُحتسب نتيجة.'}
                    </p>
                  </div>
                </div>
                <div className="text-left">
                  <p className="text-xs text-muted">الدقة</p>
                  <p className="text-2xl font-bold tabular-nums text-ink">
                    {toArabicDigits(result.accuracy)}٪
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-muted">التغطية</p>
                  <p className="font-semibold text-ink">{toArabicDigits(result.coverage)}٪</p>
                </div>
                <div>
                  <p className="text-xs text-muted">الكلمات المسموعة</p>
                  <p className="font-semibold text-ink">
                    {toArabicDigits(result.wordsRecited)} / {toArabicDigits(result.wordCount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">الأخطاء</p>
                  <p className="font-semibold text-ink">{toArabicDigits(result.mistakes)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted">المدة</p>
                  <p className="font-semibold text-ink">{formatDuration(result.durationMs)}</p>
                </div>
              </div>
              {!result.passed && result.recognized && result.coverage < MINIMUM_PASS_COVERAGE ? (
                <p className="border-t border-line px-5 py-3 text-xs text-danger">
                  التغطية أقل من {toArabicDigits(MINIMUM_PASS_COVERAGE)}٪؛ يُشترط سماع أغلب كلمات
                  المقطع للإجازة.
                </p>
              ) : null}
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
        </div>

        <div className="space-y-4">
          <Card>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold text-ink">آخر الاختبارات</h2>
              <GraduationCap className="size-4 text-muted" />
            </div>
            <div className="p-4">
              {history === undefined ? (
                <div className="space-y-2">
                  <Skeleton className="h-12" />
                  <Skeleton className="h-12" />
                </div>
              ) : history.length === 0 ? (
                <EmptyState title="لا اختبارات بعد" description="ستظهر نتائجك هنا بعد أول تسميع." />
              ) : (
                <ul className="space-y-2">
                  {history.map((test) => (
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
                      <div className="mt-1 flex items-center justify-between text-xs text-muted">
                        <span>
                          دقة {toArabicDigits(test.accuracy)}٪ · تغطية{' '}
                          {toArabicDigits(test.coverage)}٪
                        </span>
                        <span>{formatDateTime(test.createdAt)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-ink">كيف تُحسب الدقة؟</h2>
            <p className="text-xs leading-6 text-muted">
              الدقة = الكلمات الصحيحة ÷ كلمات المقطع. كل خطأ مؤكد (كلمة خاطئة أو محذوفة أو زائدة أو
              مقطع متجاوز) يُحسب ككلمة مفقودة. لا يُجاز المقطع إذا كانت التغطية أقل من{' '}
              {toArabicDigits(MINIMUM_PASS_COVERAGE)}٪ أو لم يُتعرَّف على أي كلمة.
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
