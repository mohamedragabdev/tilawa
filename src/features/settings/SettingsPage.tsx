import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  DatabaseBackup,
  Download,
  MonitorSmartphone,
  Palette,
  RotateCcw,
  Settings2,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useSettingsStore } from '@/application/stores/settings-store';
import { useEngineStore } from '@/application/stores/engine-store';
import { toast } from '@/application/stores/toast-store';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { SegmentedControl, Switch } from '@/components/ui/form';
import { DEFAULT_SETTINGS } from '@/domain/settings/settings';
import { AUDIO_QUALITY_LABELS } from '@/domain/audio';
import { toArabicDigits } from '@/domain/quran/arabic';
import { formatRelative } from '@/lib/date';
import { cn } from '@/lib/cn';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function useInstallPrompt() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches,
  );

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  return { prompt, installed };
}

function Section({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-start gap-3 border-b border-line p-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
          {icon}
        </span>
        <div>
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          <p className="mt-0.5 text-xs leading-5 text-muted">{description}</p>
        </div>
      </div>
      <div className="space-y-4 p-4">{children}</div>
    </Card>
  );
}

export default function SettingsPage() {
  const settings = useSettingsStore((state) => state.settings);
  const update = useSettingsStore((state) => state.update);
  const engineStatus = useEngineStore((state) => state.status);
  const engineModel = useEngineStore((state) => state.model);
  const engineCapabilities = useEngineStore((state) => state.capabilities);
  const disposeEngine = useEngineStore((state) => state.dispose);
  const { prompt: installPrompt, installed } = useInstallPrompt();
  const [clearing, setClearing] = useState(false);

  const install = async () => {
    if (!installPrompt) {
      toast('ثبّت التطبيق من قائمة المتصفح (تثبيت / إضافة إلى الشاشة الرئيسية).', 'info');
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') toast('بدأ تثبيت تلاوة', 'success');
  };

  const clearEngineCache = async () => {
    if (!('caches' in window)) return;
    setClearing(true);
    try {
      await Promise.all([
        caches.delete('tilawa-models'),
        caches.delete('tilawa-engine-assets'),
        caches.delete('tilawa-ort-wasm'),
      ]);
      await disposeEngine();
      toast('حُذف كاش المحرّك. سيُعاد التحميل عند الحاجة.', 'success');
    } catch {
      toast('تعذّر حذف الكاش', 'error');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="الإعدادات"
        title="إعدادات التطبيق"
        description="كل الإعدادات محفوظة على جهازك فقط، وتُطبَّق فورًا."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          icon={<Palette className="size-4" />}
          title="المظهر"
          description="اختر النمط المناسب لعينيك. يتكيّف التطبيق مع إعداد جهازك افتراضيًا."
        >
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">نمط الألوان</p>
            <SegmentedControl
              label="نمط الألوان"
              value={settings.theme}
              onChange={(theme) => void update({ theme })}
              options={[
                { value: 'system', label: 'حسب الجهاز' },
                { value: 'light', label: 'فاتح' },
                { value: 'dark', label: 'داكن' },
              ]}
            />
          </div>
          <Switch
            checked={settings.reduceMotion}
            onChange={(value) => void update({ reduceMotion: value })}
            label="تقليل الحركة"
            description="يوقف الحركات الانتقالية والوميض، مناسب لمن يعاني حساسية الحركة."
          />
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm font-medium text-ink">حجم خط المصحف</span>
              <span className="text-xs tabular-nums text-muted">
                {toArabicDigits(settings.quranFontSize)} px
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={48}
              step={1}
              value={settings.quranFontSize}
              onChange={(event) => void update({ quranFontSize: Number(event.target.value) })}
              className="w-full accent-[var(--c-brand)]"
              aria-label="حجم خط المصحف"
            />
            <p
              className="quran-text mt-2 rounded-lg bg-canvas p-3 text-center"
              style={{ fontSize: `${Math.min(settings.quranFontSize, 34)}px` }}
            >
              بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
            </p>
          </div>
        </Section>

        <Section
          icon={<Settings2 className="size-4" />}
          title="القراءة"
          description="تحكّم في إبراز الكلمات أثناء التلاوة والتتبّع."
        >
          <Switch
            checked={settings.showWordHighlight}
            onChange={(value) => void update({ showWordHighlight: value })}
            label="إبراز الكلمة المتتبَّعة"
            description="تلوين الكلمة الحالية والكلمة المتوقعة أثناء التلاوة المباشرة."
          />
          <Switch
            checked={settings.showWordFeedback}
            onChange={(value) => void update({ showWordFeedback: value })}
            label="تغذية راجعة كلمة بكلمة"
            description="إظهار حالات الكلمات (صحيحة، خطأ، مفقودة، غير مؤكدة) بعد التسميع. لا تُعرض أخطاء التشكيل لعدم دعمها في المحرّك الحالي."
          />
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">إخفاء نص الحفظ</p>
            <SegmentedControl
              label="إخفاء نص الحفظ"
              value={settings.concealMode}
              onChange={(concealMode) => void update({ concealMode })}
              options={[
                { value: 'full', label: 'إخفاء كامل' },
                { value: 'progressive', label: 'كشف تدريجي' },
                { value: 'review', label: 'مراجعة' },
              ]}
            />
            <p className="mt-1 text-[0.68rem] leading-5 text-muted">
              «الإخفاء الكامل» يخفي النص قبل التسميع وأثناءه، ويُظهره بعد المحاولة فقط.
            </p>
          </div>
          <div className="rounded-xl bg-canvas p-3 text-xs leading-6 text-muted">
            يُحفظ موضع قراءتك عند فتح سورة أو صفحة، ويظهر في الرئيسية وفي سجلّ المصحف. لا يُسجَّل التمرير
            السلبي كقراءة.
          </div>
        </Section>

        <Section
          icon={<Volume2 className="size-4" />}
          title="التلاوة والتعرّف الصوتي"
          description="إعدادات محرّك تلاوة المحلي. لا يُرسَل الصوت إلى أي خادم."
        >
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">دقّة النموذج</p>
            <SegmentedControl
              label="دقّة النموذج"
              value={settings.modelTier}
              onChange={(modelTier) => void update({ modelTier })}
              options={[
                { value: 'auto', label: 'تلقائي' },
                { value: 'full', label: 'كامل · ٦٨ م.ب' },
                { value: 'lite', label: 'خفيف · ٢٥ م.ب' },
              ]}
            />
            <p className="mt-1 text-[0.68rem] text-muted">يُطبَّق عند التحميل التالي للمحرّك.</p>
          </div>
          <Switch
            checked={settings.vad}
            onChange={(value) => void update({ vad: value })}
            label="كشف الكلام التلقائي"
            description="يتجاهل الصمت والضجيج المحيط ويبدأ التتبّع عند الكلام."
          />
          <Switch
            checked={settings.countSelfCorrections}
            onChange={(value) => void update({ countSelfCorrections: value })}
            label="احتساب التصحيح الذاتي"
            description="عند إعادة الكلمة الصحيحة بسرعة، يمكن اعتبارها تصحيحًا لا خطأً."
          />
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">تأكيد الخطأ</p>
            <SegmentedControl
              label="تأكيد الخطأ"
              value={settings.confirmPolicy}
              onChange={(confirmPolicy) => void update({ confirmPolicy })}
              options={[
                { value: 'next-word', label: 'بعد الكلمة التالية' },
                { value: 'delay', label: 'بعد مهلة' },
              ]}
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-medium text-muted">أدنى ثقة للخطأ</span>
              <span className="text-xs tabular-nums text-muted">
                {toArabicDigits(Math.round(settings.minConfidence * 100))}٪
              </span>
            </div>
            <input
              type="range"
              min={0.3}
              max={0.95}
              step={0.05}
              value={settings.minConfidence}
              onChange={(event) => void update({ minConfidence: Number(event.target.value) })}
              className="w-full accent-[var(--c-brand)]"
              aria-label="أدنى ثقة للخطأ"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-medium text-muted">حد النجاح في الاختبار</span>
              <span className="text-xs tabular-nums text-muted">
                {toArabicDigits(settings.passThreshold)}٪
              </span>
            </div>
            <input
              type="range"
              min={60}
              max={100}
              step={1}
              value={settings.passThreshold}
              onChange={(event) => void update({ passThreshold: Number(event.target.value) })}
              className="w-full accent-[var(--c-brand)]"
              aria-label="حد النجاح في الاختبار"
            />
          </div>

          <div className="rounded-xl border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-ink">حالة المحرّك</p>
                <p className="text-[0.68rem] text-muted">
                  {engineStatus === 'ready'
                    ? `${engineModel?.tier ?? '—'} · ${engineModel?.modelVersion ?? '—'}`
                    : engineStatus === 'loading'
                      ? 'جارٍ التحميل…'
                      : engineStatus === 'error'
                        ? 'خطأ في التحميل'
                        : 'غير مُجهّز'}
                </p>
              </div>
              <Badge
                tone={
                  engineStatus === 'ready'
                    ? 'success'
                    : engineStatus === 'error'
                      ? 'danger'
                      : 'neutral'
                }
              >
                {engineStatus === 'ready' ? 'جاهز' : engineStatus === 'loading' ? 'تحميل' : 'خامل'}
              </Badge>
            </div>
            {engineCapabilities ? (
              <p className="mt-1 text-[0.65rem] text-muted">
                المرجع {engineCapabilities.referenceVersion} · الخلفية{' '}
                {engineCapabilities.backend ?? '—'}
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void clearEngineCache()}
                loading={clearing}
              >
                <Trash2 className="size-3.5" /> حذف كاش النموذج
              </Button>
              <Link
                to="/live"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-strong px-3 text-xs font-medium text-ink"
              >
                <Sparkles className="size-3.5 text-gold" /> إدارة المحرّك
              </Link>
            </div>
          </div>
        </Section>

        <Section
          icon={<Volume2 className="size-4" />}
          title="الاستماع والتلاوات"
          description="اختيار القارئ وجودة الصوت تنطبق على الاستماع المباشر وتنزيل السور. الملفات الصوتية تُحفظ منفصلة عن بياناتك النصية."
        >
          <div className="rounded-xl border border-line p-3">
            <p className="text-xs font-medium text-ink">القارئ الحالي</p>
            <p className="mt-1 text-sm text-ink">{settings.reciterName}</p>
            <p className="mt-0.5 text-[0.68rem] text-muted" dir="ltr">
              {settings.reciterCode}
            </p>
            <Link
              to="/listen"
              className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-strong px-3 text-xs font-medium text-ink"
            >
              <Volume2 className="size-3.5 text-brand" /> اختيار القارئ وإدارة التنزيلات
            </Link>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">جودة الصوت المفضّلة</p>
            <SegmentedControl
              label="جودة الصوت المفضّلة"
              value={settings.audioQuality}
              onChange={(audioQuality) => void update({ audioQuality })}
              options={[
                { value: 'original', label: AUDIO_QUALITY_LABELS.original },
                { value: 'mp3_64', label: AUDIO_QUALITY_LABELS.mp3_64 },
                { value: 'opus_48', label: AUDIO_QUALITY_LABELS.opus_48 },
              ]}
            />
            <p className="mt-1 text-[0.68rem] leading-5 text-muted">
              تُستخدم الجودة المتاحة فعلًا لكل قارئ؛ عند غيابها يُستعمل الملف الأصلي.
            </p>
          </div>
        </Section>

        <Section
          icon={<DatabaseBackup className="size-4" />}
          title="البيانات والنسخ الاحتياطي"
          description="بياناتك في IndexedDB على هذا الجهاز. صدّر نسخة احتياطية دوريًا."
        >
          <div className="flex items-center justify-between rounded-xl bg-canvas px-3 py-2.5 text-sm">
            <span className="text-ink-soft">آخر نسخة احتياطية</span>
            <span className="text-xs text-muted">
              {settings.lastBackupAt ? formatRelative(settings.lastBackupAt) : 'لم تُنشأ بعد'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/backup"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-medium text-white"
            >
              <DatabaseBackup className="size-4" /> إدارة النسخ
            </Link>
            <Button
              variant="secondary"
              onClick={() => {
                if (!window.confirm('إعادة كل الإعدادات إلى القيم الافتراضية؟')) return;
                void update({ ...DEFAULT_SETTINGS, lastBackupAt: settings.lastBackupAt });
                toast('أُعيدت الإعدادات الافتراضية', 'success');
              }}
            >
              <RotateCcw className="size-4" /> استعادة الافتراضي
            </Button>
          </div>
          <p className="text-[0.68rem] leading-5 text-muted">
            حذف بيانات المتصفح يمحو محفوظاتك وخططك. احتفظ بنسخة JSON في مكان آمن.
          </p>
        </Section>

        <Section
          icon={<MonitorSmartphone className="size-4" />}
          title="تثبيت التطبيق"
          description="ثبّت تلاوة على جهازك لتعمل ملء الشاشة ودون اتصال بعد أول تحميل."
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-soft">
              {installed ? 'التطبيق مثبّت بالفعل.' : 'متاح التثبيت من المتصفح.'}
            </p>
            <Button onClick={() => void install()} disabled={installed}>
              <Download className="size-4" /> {installed ? 'مثبّت' : 'تثبيت'}
            </Button>
          </div>
          <div className={cn('rounded-xl bg-canvas p-3 text-xs leading-6 text-muted')}>
            على iOS: مشاركة ← إضافة إلى الشاشة الرئيسية. على أندرويد/سطح المكتب: قائمة المتصفح ←
            تثبيت التطبيق.
          </div>
        </Section>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 text-xs text-muted">
        <span>تلاوة · إصدار التطبيق {__APP_VERSION__}</span>
        <Link to="/about" className="font-medium text-brand">
          حول التطبيق والتراخيص
        </Link>
      </div>
    </div>
  );
}
