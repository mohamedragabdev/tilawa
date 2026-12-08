import { Link } from 'react-router-dom';
import { BookOpen, Cpu, Database, ExternalLink, Heart, ShieldCheck } from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card } from '@/components/ui/primitives';
import { toArabicDigits } from '@/domain/quran/arabic';
import { Logo } from '@/components/brand/Logo';

export default function AboutPage() {
  const qi = useQuran();

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="حول التطبيق"
        title="تلاوة — رفيقك في الحفظ والمراجعة"
        description="تطبيق عربي يعمل دون اتصال، يجمع القراءة والتلاوة المباشرة واختبار الحفظ والمراجعة المتباعدة، مع محرّك تعرّف صوتي يعمل بالكامل على جهازك."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="flex items-start gap-4">
            <Logo withText={false} />
            <div>
              <h2 className="text-lg font-bold text-ink">مبادئ التصميم</h2>
              <ul className="mt-2 space-y-2 text-sm leading-7 text-ink-soft">
                <li>
                  • <strong className="text-ink">خصوصية أولًا:</strong> لا حسابات، لا خوادم، ولا
                  تحليلات خارجية. كل شيء في IndexedDB.
                </li>
                <li>
                  • <strong className="text-ink">صدق الأرقام:</strong> لا إحصاءات وهمية ولا أخطاء
                  مُختلقة. ما لا يتعرّف عليه المحرّك لا يُحتسب.
                </li>
                <li>
                  • <strong className="text-ink">نصّ متحقَّق:</strong> نصّ حفص عن عاصم مع فهرس صفحات
                  وأجزاء وأحزاب مبني على بيانات موثّقة.
                </li>
                <li>
                  • <strong className="text-ink">عمل دون اتصال:</strong> تُخزَّن بيانات المصحف والنموذج
                  في الكاش بعد أول تجهيز.
                </li>
                <li>
                  • <strong className="text-ink">لا تسجيل للميكروفون:</strong> يمرّ صوت الميكروفون
                  إلى المحرّك مباشرة ولا يُحفظ في أي مكان.
                </li>
                <li>
                  • <strong className="text-ink">تنزيلاتك بيدك:</strong> التلاوات التي تنزّلها تُخزَّن
                  محليًا وتُحذف من صفحة الاستماع، ولا تدخل النسخة الاحتياطية.
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-canvas p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Database className="size-3.5 text-brand" /> بيانات المصحف
              </p>
              <dl className="mt-2 space-y-1 text-[0.7rem]">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">الرواية</dt>
                  <dd className="text-ink">حفص عن عاصم</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">النسخة</dt>
                  <dd className="truncate text-ink">{qi.meta.version}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">السور / الآيات</dt>
                  <dd className="tabular-nums text-ink">
                    {toArabicDigits(qi.meta.surahCount)} / {toArabicDigits(qi.meta.ayahCount)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">الكلمات</dt>
                  <dd className="tabular-nums text-ink">{toArabicDigits(qi.meta.wordCount)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">الصفحات</dt>
                  <dd className="tabular-nums text-ink">{toArabicDigits(qi.meta.pageCount)}</dd>
                </div>
              </dl>
              <p className="mt-2 truncate text-[0.6rem] text-muted" title={qi.meta.ayahIndexSha256}>
                بصمة الفهرس: {qi.meta.ayahIndexSha256.slice(0, 16)}…
              </p>
            </div>

            <div className="rounded-xl bg-canvas p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Cpu className="size-3.5 text-gold" /> محرّك التلاوة
              </p>
              <p className="mt-2 text-[0.7rem] leading-6 text-muted">
                يعتمد التطبيق حصرًا على حزمة{' '}
                <code className="rounded bg-surface px-1">@tilawa/core</code> الرسمية (إصدار ٢٫١) مع
                ONNX Runtime Web، وتُشغَّل النماذج محليًا عبر WASM.
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                <Badge tone="brand">v2 · full/lite</Badge>
                <Badge tone="gold">WASM محلي</Badge>
              </div>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck className="size-4 text-success" /> الخصوصية
            </h2>
            <p className="mt-2 text-xs leading-6 text-muted">
              لا يجمع التطبيق أي بيانات شخصية ولا تحليلات. تُخزَّن محفوظاتك وخططك وإحصاءاتك محليًا فقط،
              ولا يُرسَل صوت الميكروفون إلى أي خدمة خارجية. عند طلب التفسير أو التلاوات تُرسَل أرقام
              السورة والآية فقط إلى مصدرها المعلن. التلاوات المنزّلة تبقى على جهازك ويمكن حذفها، ولا
              تدخل النسخة الاحتياطية. حذف بيانات المتصفح يمحو كل شيء، لذا استخدم النسخ الاحتياطي.
            </p>
            <Link to="/backup" className="mt-3 inline-flex text-xs font-medium text-brand">
              إدارة النسخ الاحتياطي ←
            </Link>
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <BookOpen className="size-4 text-brand" /> المصادر والتراخيص
            </h2>
            <ul className="mt-2 space-y-1.5 text-xs leading-6 text-muted">
              <li>• نصّ المصحف وفهرس الكلمات: بيانات مرجع Tilawa ref-v3.</li>
              <li>• صفحات وأجزاء وأحزاب وتخطيط المصحف: Quran.com API v4.</li>
              <li>• التلاوات الصوتية: MP3Quran.net API v4، وتُشغَّل من خوادم المصدر.</li>
              <li>
                • التفسير الميسر: مجمع الملك فهد لطباعة المصحف الشريف، عبر موسوعة القرآن الكريم
                (QuranEnc)، الإصدار 1.0.1.
              </li>
              <li>• خطوط: IBM Plex Sans Arabic وAmiri Quran (SIL OFL).</li>
              <li>• أيقونات: Lucide (ISC).</li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-3">
              <a
                href="https://quran.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-brand"
              >
                Quran.com <ExternalLink className="size-3" />
              </a>
              <a
                href="https://mp3quran.net"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-brand"
              >
                MP3Quran <ExternalLink className="size-3" />
              </a>
              <a
                href="https://quranenc.com/ar"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-brand"
              >
                QuranEnc <ExternalLink className="size-3" />
              </a>
              <a
                href="https://tilawa.dev"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-brand"
              >
                Tilawa <ExternalLink className="size-3" />
              </a>
            </div>
          </Card>

          <Card className="p-5">
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <Heart className="size-3.5 text-danger" /> صُنع لخدمة كتاب الله.
            </p>
            <p className="mt-1 text-[0.65rem] leading-5 text-muted">
              إن وجدت خطأً في النص أو ترجمة المصحف فتحقّق من المصدر الرسمي، فالتطبيق لا يعدّل النصّ ولا
              يضيف إليه.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
