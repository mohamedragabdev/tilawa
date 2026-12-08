import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Flame,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Square,
  Volume2,
  Waves,
} from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { useSettingsStore } from '@/application/stores/settings-store';
import { useEngineStore } from '@/application/stores/engine-store';
import { toast } from '@/application/stores/toast-store';
import { useSpeechCapture } from '@/features/speech/use-speech-capture';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, Progress, Stat } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/form';
import { AyahText } from '@/components/quran/AyahText';
import { FeedbackLegend } from '@/components/quran/FeedbackLegend';
import { checkSpeechEnvironment, SPEECH_ERROR_MESSAGES } from '@/infrastructure/speech';
import { finishFreeRecitation } from '@/application/services/recitation-service';
import { MISTAKE_LABELS } from '@/infrastructure/db/records';
import { formatDuration } from '@/lib/date';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';

const ENGINE_ERROR_TITLES: Partial<Record<string, string>> = {
  'module-load-failed': 'تعذّر تحميل وحدة المحرّك',
  'engine-init-failed': 'تعذّر تشغيل محرّك التعرّف الصوتي',
  'model-download-failed': 'تعذّر تنزيل ملف النموذج',
  'model-integrity-failed': 'ملف النموذج غير صالح',
  'model-budget-exceeded': 'مساحة كاش النماذج ممتلئة',
  'reference-load-failed': 'تعذّر تحميل فهرس المرجع',
  'model-load-failed': 'تعذّر تحميل النموذج',
};

const STAGE_LABELS: Record<string, string> = {
  model: 'تنزيل ملف النموذج',
  reference: 'تنزيل فهرس المرجع',
  warmup: 'تهيئة ONNX Runtime وتجربة الاستدلال',
};

function LevelMeter({ level }: { level: number }) {
  const normalized = Math.max(0, Math.min(1, (level + 60) / 60));
  return (
    <div className="flex h-8 items-end gap-1" aria-hidden>
      {Array.from({ length: 16 }, (_, index) => {
        const threshold = index / 16;
        const active = normalized > threshold;
        return (
          <span
            key={index}
            className={cn('w-full rounded-sm transition-colors', active ? 'bg-brand' : 'bg-line')}
            style={{ height: `${Math.max(18, Math.round((threshold + 0.15) * 100))}%` }}
          />
        );
      })}
    </div>
  );
}

export default function LivePage() {
  const qi = useQuran();
  const [searchParams] = useSearchParams();
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.update);

  const engineStatus = useEngineStore((state) => state.status);
  const engineProgress = useEngineStore((state) => state.progress);
  const engineError = useEngineStore((state) => state.error);
  const engineErrorCode = useEngineStore((state) => state.errorCode);
  const engineModel = useEngineStore((state) => state.model);
  const engineCapabilities = useEngineStore((state) => state.capabilities);
  const loadEngine = useEngineStore((state) => state.load);
  const disposeEngine = useEngineStore((state) => state.dispose);

  const capture = useSpeechCapture();
  const [saved, setSaved] = useState<null | {
    durationMs: number;
    words: number;
    ayahs: number;
    mistakes: number;
  }>(null);
  const [initialSurah] = useState(() => {
    const value = Number.parseInt(searchParams.get('surah') ?? '', 10);
    return Number.isFinite(value) && value >= 1 && value <= 114 ? value : null;
  });
  const [initialAyah] = useState(() => {
    const value = Number.parseInt(searchParams.get('ayah') ?? '', 10);
    return Number.isFinite(value) && value >= 1 ? value : null;
  });

  const environment = useMemo(() => checkSpeechEnvironment(), []);
  const autoLoaded = useRef(false);

  useEffect(() => {
    if (autoLoaded.current) return;
    autoLoaded.current = true;
    if (settings.modelTier && engineStatus === 'idle' && environment.supported) {
      void loadEngine(settings.modelTier);
    }
  }, [environment.supported, engineStatus, loadEngine, settings.modelTier]);

  // Save the session exactly once when the engine finishes listening.
  const savedSummaryRef = useRef<string | null>(null);
  useEffect(() => {
    const summary = capture.summary;
    if (!summary || capture.status !== 'finished') return;
    if (savedSummaryRef.current === summary.startedAt) return;
    savedSummaryRef.current = summary.startedAt;

    if (summary.wordsRecited === 0) {
      toast('لم يتم التعرف على كلمات. لم يتم حفظ أي جلسة وهمية.', 'error');
      return;
    }

    void finishFreeRecitation(
      {
        startedAt: summary.startedAt,
        durationMs: summary.durationMs,
        ayahs: summary.ayahs,
        wordsRecited: summary.wordsRecited,
        mistakes: summary.mistakes,
        model: summary.model,
        trackId: null,
        planTaskId: null,
      },
      qi,
    )
      .then((record) => {
        setSaved({
          durationMs: record.durationMs,
          words: record.wordsRecited,
          ayahs: record.ayahsRecited.length,
          mistakes: record.mistakes.filter((mistake) => mistake.state !== 'resolved').length,
        });
        toast('حُفظت الجلسة في سجلّك المحلي', 'success');
      })
      .catch(() => toast('تعذّر حفظ الجلسة', 'error'));
  }, [capture.status, capture.summary, qi]);

  const currentAyah = capture.expected
    ? qi.getAyah(capture.expected.surah, capture.expected.ayah)
    : initialSurah && initialAyah
      ? qi.getAyah(initialSurah, initialAyah)
      : null;
  const nextAyah = currentAyah ? qi.getNext({ surah: currentAyah.s, ayah: currentAyah.a }) : null;

  const start = async () => {
    setSaved(null);
    savedSummaryRef.current = null;
    capture.reset();
    const outcome = await capture.start({
      mode: 'free',
      passage: null,
      policy: {
        confirm: settings.confirmPolicy,
        confirmDelayMs: 1200,
        minConfidence: settings.minConfidence,
        countSelfCorrections: settings.countSelfCorrections,
      },
      vad: settings.vad,
    });
    if (outcome === 'failed') {
      toast('تعذّر بدء الاستماع. راجع الرسالة أدناه.', 'error');
    }
  };

  const stop = async () => {
    await capture.stop();
  };

  const active = capture.status === 'active' || capture.status === 'starting';
  const canStart = engineStatus === 'ready' && environment.supported && !active;
  const liveMistakes = capture.liveMistakes.filter((mistake) => mistake.state === 'confirmed');
  const errorMessage = capture.error
    ? SPEECH_ERROR_MESSAGES[capture.error.code] || capture.error.message
    : engineError;

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="تلاوة مباشرة"
        title="رتّل وسنتبّع موضعك"
        description="استمع المحرّك إلى تلاوتك، ويكشف الكلمات الخاطئة أو المحذوفة أو المتجاوزة. لا تُسجَّل الأصوات ولا تُحفظ."
        actions={
          engineStatus === 'ready' ? (
            <Badge tone="success">
              <CheckCircle2 className="size-3.5" /> المحرّك جاهز
            </Badge>
          ) : (
            <Badge tone="gold">
              <Download className="size-3.5" />{' '}
              {engineStatus === 'loading' ? 'جارٍ التجهيز' : 'غير مُجهّز'}
            </Badge>
          )
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="p-5">
            {!environment.supported ? (
              <div className="flex gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4">
                <AlertTriangle className="size-5 shrink-0 text-danger" />
                <div>
                  <p className="text-sm font-semibold text-danger">التلاوة الصوتية غير متاحة هنا</p>
                  <ul className="mt-1 list-inside list-disc text-xs leading-6 text-danger/90">
                    {environment.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs text-muted">
                    يمكنك متابعة القراءة والمراجعة والاختبار اليدوي من بقية الأقسام.
                  </p>
                </div>
              </div>
            ) : engineStatus !== 'ready' ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
                    <Download className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">جهّز محرّك التلاوة</p>
                    <p className="mt-0.5 text-sm leading-6 text-muted">
                      يُحمَّل النموذج مرة واحدة ويُحفظ في الكاش ليعمل لاحقًا دون اتصال. الحجم التقريبي:{' '}
                      {settings.modelTier === 'lite' ? '٢٥ م.ب' : '٦٨ م.ب'}.
                    </p>
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-medium text-muted">دقّة النموذج</p>
                  <SegmentedControl
                    label="دقّة النموذج"
                    value={settings.modelTier}
                    onChange={(tier) => {
                      void updateSettings({ modelTier: tier });
                      if (engineStatus === 'error') void loadEngine(tier);
                    }}
                    options={[
                      { value: 'auto', label: 'تلقائي' },
                      { value: 'full', label: 'كامل · أدق' },
                      { value: 'lite', label: 'خفيف · أسرع' },
                    ]}
                  />
                </div>

                {engineStatus === 'loading' && engineProgress ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span>{STAGE_LABELS[engineProgress.stage] ?? engineProgress.stage}</span>
                      <span className="tabular-nums">
                        {toArabicDigits(Math.round(engineProgress.fraction * 100))}٪
                        {engineProgress.fromCache ? ' · من الكاش' : ''}
                      </span>
                    </div>
                    <Progress value={engineProgress.fraction * 100} />
                    <p className="text-[0.7rem] text-muted">
                      {(engineProgress.loaded / 1024 / 1024).toFixed(1)} م.ب من{' '}
                      {(engineProgress.total / 1024 / 1024).toFixed(1)} م.ب
                    </p>
                  </div>
                ) : null}

                {errorMessage ? (
                  <div className="rounded-lg bg-danger-soft px-3 py-2 text-danger">
                    {engineStatus === 'error' && engineErrorCode ? (
                      <p className="text-sm font-semibold">
                        {ENGINE_ERROR_TITLES[engineErrorCode] ?? 'تعذّر تجهيز المحرّك'}
                      </p>
                    ) : null}
                    <p className="text-sm">{errorMessage}</p>
                    {engineStatus === 'error' ? (
                      <p className="mt-1 text-[0.7rem] text-danger/80">
                        رمز الخطأ: <span dir="ltr">{engineErrorCode}</span> — التفاصيل الكاملة في
                        وحدة تحكم المتصفح (وضع التطوير فقط).
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() => void loadEngine(settings.modelTier)}
                    loading={engineStatus === 'loading'}
                  >
                    <Download className="size-4" />
                    {engineStatus === 'error' ? 'إعادة المحاولة' : 'تحميل وتجهيز'}
                  </Button>
                  {engineStatus === 'error' ? (
                    <Button variant="secondary" onClick={() => void disposeEngine()}>
                      إعادة التهيئة
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-col items-center gap-3 py-2 text-center">
                  <button
                    type="button"
                    onClick={active ? () => void stop() : () => void start()}
                    disabled={!active && !canStart}
                    className={cn(
                      'relative grid size-24 place-items-center rounded-full text-white shadow-lift transition-transform disabled:opacity-50',
                      active ? 'bg-danger' : 'bg-brand hover:scale-105',
                    )}
                    aria-label={active ? 'إيقاف التلاوة' : 'بدء التلاوة'}
                  >
                    {active ? <Square className="size-8" /> : <Mic className="size-9" />}
                    {active ? (
                      <span
                        className="absolute inset-0 animate-ping rounded-full bg-danger/30"
                        aria-hidden
                      />
                    ) : null}
                  </button>
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {capture.status === 'starting'
                        ? 'جارٍ تشغيل الميكروفون…'
                        : active
                          ? capture.recognitionError
                            ? 'توقّف معالجة الصوت في المحرّك'
                            : 'يستمع المحرّك الآن'
                          : capture.status === 'stopping'
                            ? 'جارٍ الإنهاء…'
                            : 'اضغط للتلاوة'}
                    </p>
                    <p className="mt-0.5 text-xs text-muted" aria-live="polite">
                      {active
                        ? capture.recognitionError
                          ? `${formatDuration(capture.elapsedMs)} · ${SPEECH_ERROR_MESSAGES[capture.recognitionError.code] || capture.recognitionError.message}`
                          : capture.wordsRecited > 0
                            ? `المدة ${formatDuration(capture.elapsedMs)} · ${toArabicDigits(capture.wordsRecited)} كلمة متعرَّف عليها`
                            : !capture.hasSignal
                              ? 'لم يُسمع صوت بعد — تحقّق من الميكروفون واقترب منه'
                              : 'يستمع… لم يتعرّف على كلمات بعد'
                        : 'اسمح بالوصول للميكروفون عند الطلب'}
                    </p>
                  </div>
                </div>

                {capture.error ? (
                  <p className="rounded-lg bg-danger-soft px-3 py-2 text-center text-sm text-danger">
                    {SPEECH_ERROR_MESSAGES[capture.error.code] || capture.error.message}
                  </p>
                ) : null}

                {active ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-line bg-canvas p-3">
                      <div className="mb-1 flex items-center justify-between text-xs text-muted">
                        <span className="inline-flex items-center gap-1">
                          <Volume2 className="size-3.5" /> مستوى الصوت
                        </span>
                        <span>{toArabicDigits(Math.max(0, Math.round(capture.level)))} dB</span>
                      </div>
                      <LevelMeter level={capture.level} />
                    </div>
                    <div className="rounded-xl border border-line bg-canvas p-3">
                      <p className="text-xs text-muted">حالة التتبّع</p>
                      <p className="mt-1 text-sm font-semibold text-ink">
                        {capture.trackerState === 'locked'
                          ? 'موضع مثبّت'
                          : capture.trackerState === 'acquiring'
                            ? 'يبحث عن موضع…'
                            : capture.trackerState === 'ambiguous'
                              ? 'موضع غير مؤكد'
                              : 'فقد الموضع'}
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <h2 className="text-base font-semibold text-ink">النص المتتبَّع</h2>
              {capture.expected ? (
                <Badge tone="brand">
                  {qi.getSurahName(capture.expected.surah)} ·{' '}
                  {toArabicDigits(capture.expected.ayah)}
                </Badge>
              ) : null}
            </div>
            <div className="p-5">
              {currentAyah ? (
                <div className="space-y-4">
                  <div>
                    <AyahText
                      ayah={currentAyah}
                      {...(settings.showWordFeedback ? { feedback: capture.feedback } : {})}
                      expectedWord={
                        capture.expected?.surah === currentAyah.s &&
                        capture.expected?.ayah === currentAyah.a
                          ? capture.expected.word
                          : null
                      }
                    />
                  </div>
                  {nextAyah ? (
                    <div className="border-t border-line pt-3 opacity-70">
                      <AyahText ayah={nextAyah} />
                    </div>
                  ) : null}
                  {settings.showWordFeedback ? <FeedbackLegend /> : null}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-muted">
                  سيظهر هنا الموضع الذي يقرأه المحرّك أثناء التلاوة.
                </p>
              )}
            </div>
          </Card>

          {liveMistakes.length > 0 ? (
            <Card>
              <div className="flex items-center justify-between border-b border-line px-5 py-3">
                <h2 className="text-base font-semibold text-ink">ملاحظات أثناء التلاوة</h2>
                <Badge tone="danger">{toArabicDigits(liveMistakes.length)}</Badge>
              </div>
              <ul className="divide-y divide-line">
                {liveMistakes.slice(-6).map((mistake) => (
                  <li
                    key={mistake.id}
                    className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm"
                  >
                    <span className="text-ink">
                      {(MISTAKE_LABELS as Record<string, string>)[mistake.errorClass] ??
                        mistake.errorClass}
                    </span>
                    <span className="text-xs text-muted">
                      {qi.getSurahName(mistake.surah)} · {toArabicDigits(mistake.ayah)}:
                      {toArabicDigits(mistake.word)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
              <Waves className="size-4 text-brand" /> إعدادات التلاوة
            </h2>
            <div className="space-y-3">
              <SegmentedControl
                label="تأكيد الخطأ"
                value={settings.confirmPolicy}
                onChange={(value) => void updateSettings({ confirmPolicy: value })}
                options={[
                  { value: 'next-word', label: 'بعد الكلمة التالية' },
                  { value: 'delay', label: 'بعد مهلة' },
                ]}
              />
              <label className="block">
                <span className="mb-1 flex items-center justify-between text-xs text-muted">
                  <span>أدنى ثقة للخطأ</span>
                  <span className="tabular-nums">
                    {toArabicDigits(Math.round(settings.minConfidence * 100))}٪
                  </span>
                </span>
                <input
                  type="range"
                  min={0.3}
                  max={0.95}
                  step={0.05}
                  value={settings.minConfidence}
                  onChange={(event) =>
                    void updateSettings({ minConfidence: Number(event.target.value) })
                  }
                  className="w-full accent-[var(--c-brand)]"
                  aria-label="أدنى ثقة للخطأ"
                />
              </label>
              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-soft">كشف الكلام التلقائي</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.vad}
                  onClick={() => void updateSettings({ vad: !settings.vad })}
                  className={cn(
                    'relative h-6 w-11 rounded-full transition-colors',
                    settings.vad ? 'bg-brand' : 'bg-line-strong',
                  )}
                  aria-label="كشف الكلام التلقائي"
                >
                  <span
                    className={cn(
                      'absolute top-0.5 size-5 rounded-full bg-white transition-transform',
                      settings.vad ? '-translate-x-1' : '-translate-x-5',
                    )}
                    style={{ insetInlineStart: '0.125rem' }}
                  />
                </button>
              </div>
            </div>
          </Card>

          {engineStatus === 'ready' && engineModel ? (
            <Card className="p-4">
              <h2 className="mb-2 text-sm font-semibold text-ink">معلومات المحرّك</h2>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">النموذج</dt>
                  <dd className="truncate font-medium text-ink">
                    {engineModel.modelVersion ?? '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">المستوى</dt>
                  <dd className="font-medium text-ink">{engineModel.tier ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">المرجع</dt>
                  <dd className="truncate font-medium text-ink">
                    {engineCapabilities?.referenceVersion ?? '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">الخلفية</dt>
                  <dd className="font-medium text-ink">{engineModel.backend ?? '—'}</dd>
                </div>
              </dl>
            </Card>
          ) : null}

          {saved ? (
            <Card className="border-success/40 bg-success-soft/50 p-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-success">
                <CheckCircle2 className="size-4" /> حُفظت جلسة التلاوة
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-muted">المدة</p>
                  <p className="font-semibold text-ink">{formatDuration(saved.durationMs)}</p>
                </div>
                <div>
                  <p className="text-muted">الكلمات</p>
                  <p className="font-semibold text-ink">{toArabicDigits(saved.words)}</p>
                </div>
                <div>
                  <p className="text-muted">الآيات</p>
                  <p className="font-semibold text-ink">{toArabicDigits(saved.ayahs)}</p>
                </div>
                <div>
                  <p className="text-muted">الأخطاء المؤكدة</p>
                  <p className="font-semibold text-ink">{toArabicDigits(saved.mistakes)}</p>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <Link
                  to="/progress"
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-surface text-xs font-medium text-ink"
                >
                  الإحصاءات
                  <ArrowLeft className="size-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setSaved(null);
                    capture.reset();
                  }}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-line text-xs font-medium text-ink"
                >
                  <RotateCcw className="size-3.5" /> جلسة جديدة
                </button>
              </div>
            </Card>
          ) : null}

          {capture.status === 'error' && capture.error ? (
            <Card className="border-danger/40 bg-danger-soft/60 p-4 text-sm text-danger">
              <div className="flex items-start gap-2">
                <MicOff className="mt-0.5 size-4 shrink-0" />
                <p>{SPEECH_ERROR_MESSAGES[capture.error.code] || capture.error.message}</p>
              </div>
            </Card>
          ) : null}

          <Card className="p-4">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <Flame className="size-4 text-gold" /> نصائح سريعة
            </h2>
            <ul className="space-y-1.5 text-xs leading-6 text-muted">
              <li>• اقرأ بصوت واضح مع إمساك الجهاز على مسافة مناسبة.</li>
              <li>• انتظر ثانية بعد بدء الاستماع قبل التلاوة.</li>
              <li>• إن لم يُثبّت الموضع، اقرأ من بداية سورة أو آية معروفة.</li>
              <li>• لا يُرسل صوتك إلى أي خادم؛ كل المعالجة على جهازك.</li>
            </ul>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label="كلمات هذه الجلسة"
          value={toArabicDigits(capture.wordsRecited)}
          icon={<Mic className="size-4" />}
        />
        <Stat
          label="آيات متتبَّعة"
          value={toArabicDigits(capture.ayahs.length)}
          icon={<CheckCircle2 className="size-4" />}
          tone="success"
        />
        <Stat
          label="أخطاء مؤكدة"
          value={toArabicDigits(liveMistakes.length)}
          icon={<AlertTriangle className="size-4" />}
          tone="gold"
        />
        <Stat
          label="مدة الجلسة"
          value={formatDuration(capture.elapsedMs)}
          icon={<Loader2 className="size-4" />}
          tone="info"
        />
      </div>
    </div>
  );
}
