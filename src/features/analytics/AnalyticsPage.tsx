import { useLiveQuery } from 'dexie-react-hooks';
import { useQuran } from '@/app/providers/quran-context';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, EmptyState, Progress, Stat } from '@/components/ui/primitives';
import { ChartNoAxesColumn, Flame, GraduationCap, Repeat2, Timer } from 'lucide-react';
import {
  buildActivitySeries,
  memorizedBySurah,
  summarizeAnalytics,
} from '@/domain/analytics/summary';
import { MISTAKE_LABELS } from '@/infrastructure/db/records';
import {
  listAllSessions,
  listAllTests,
} from '@/infrastructure/db/repositories/sessions-repository';
import { listAllReviewLogs } from '@/infrastructure/db/repositories/revision-repository';
import { listActivity } from '@/infrastructure/db/repositories/activity-repository';
import { listMemorized } from '@/infrastructure/db/repositories/hifz-repository';
import { formatDateKey, formatMinutesFromSeconds, todayKey } from '@/lib/date';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';
import type { MemorizationClass } from '@/domain/types';

function ActivityChart({ series }: { series: ReturnType<typeof buildActivitySeries> }) {
  const max = Math.max(
    1,
    ...series.map(
      (point) =>
        point.readingPositions +
        point.reviewCount +
        point.testCount +
        Math.round(point.recitationSeconds / 60),
    ),
  );
  return (
    <div>
      <div className="flex h-40 items-end gap-1.5" role="img" aria-label="نشاط آخر ١٤ يومًا">
        {series.map((point) => {
          const minutes = Math.round(point.recitationSeconds / 60);
          const total = point.readingPositions + point.reviewCount + point.testCount + minutes;
          const height = total === 0 ? 3 : Math.max(6, Math.round((total / max) * 100));
          const segments = [
            { value: point.readingPositions, color: 'bg-brand' },
            { value: minutes, color: 'bg-gold' },
            { value: point.reviewCount, color: 'bg-success' },
            { value: point.testCount, color: 'bg-info' },
          ];
          return (
            <div
              key={point.date}
              className="group relative flex h-full flex-1 flex-col justify-end"
              title={`${formatDateKey(point.date, 'short')}: قراءة ${point.readingPositions} · تلاوة ${minutes} د · مراجعة ${point.reviewCount} · اختبار ${point.testCount}`}
            >
              <div className="flex w-full flex-col-reverse gap-px" style={{ height: `${height}%` }}>
                {segments.map((segment, index) =>
                  segment.value > 0 ? (
                    <div
                      key={index}
                      className={cn('w-full rounded-sm', segment.color)}
                      style={{
                        height: `${(segment.value / Math.max(1, total)) * 100}%`,
                      }}
                    />
                  ) : null,
                )}
                {total === 0 ? <div className="h-px w-full rounded-sm bg-line-strong" /> : null}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[0.65rem] text-muted">
        <span>{formatDateKey(series[0]?.date ?? todayKey(), 'short')}</span>
        <span>اليوم</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-[0.68rem] text-muted">
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm bg-brand" /> مواضع قراءة
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm bg-gold" /> دقائق تلاوة
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm bg-success" /> مراجعات
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm bg-info" /> اختبارات
        </span>
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const qi = useQuran();

  const data = useLiveQuery(async () => {
    const [sessions, tests, reviews, activity, memorized] = await Promise.all([
      listAllSessions(),
      listAllTests(),
      listAllReviewLogs(),
      listActivity(400),
      listMemorized(),
    ]);
    const series30 = buildActivitySeries(activity, 30);
    const summary = summarizeAnalytics({
      sessions,
      tests,
      reviews,
      activity,
      seriesDays: 30,
    });
    return {
      summary,
      tests,
      surahProgress: memorizedBySurah(
        memorized,
        qi.surahs.map((surah) => ({ id: surah.id, name: surah.name, ayahs: surah.ayahs })),
        8,
      ),
      memorizedCount: memorized.length,
      series14: series30.slice(-14),
    };
  }, [qi]);

  if (!data) {
    return (
      <div className="flex min-h-[40dvh] items-center justify-center text-muted">
        <ChartNoAxesColumn className="size-6 animate-pulse" />
      </div>
    );
  }

  const { summary } = data;
  const mistakeRows = (
    ['wrong_word', 'omitted_word', 'added_word', 'skipped_passage'] as MemorizationClass[]
  ).map((key) => ({ key, label: MISTAKE_LABELS[key], count: summary.mistakes[key] }));
  const totalMistakes = mistakeRows.reduce((sum, row) => sum + row.count, 0);
  const recentTests = data.tests.slice(0, 12).reverse();

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="الإحصاءات"
        title="تقدّمك الحقيقي، بلا مبالغة"
        description="كل الأرقام مستخرجة من سجلّك المحلي: جلسات التلاوة الفعلية، الاختبارات، المراجعات، ومواضع القراءة. لا نعرض إحصاءات تجريبية."
        actions={<Badge tone="gold">آخر ٣٠ يومًا</Badge>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="سلسلة النشاط"
          value={`${toArabicDigits(summary.currentStreak)} يوم`}
          icon={<Flame className="size-4" />}
          tone="gold"
        />
        <Stat
          label="زمن التلاوة"
          value={formatMinutesFromSeconds(summary.recitationSeconds)}
          icon={<Timer className="size-4" />}
        />
        <Stat
          label="متوسط الدقة"
          value={
            summary.averageAccuracy === null ? '—' : `${toArabicDigits(summary.averageAccuracy)}٪`
          }
          hint={`${toArabicDigits(summary.testCount)} اختبار`}
          icon={<GraduationCap className="size-4" />}
          tone="success"
        />
        <Stat
          label="مراجعات"
          value={toArabicDigits(summary.reviewCount)}
          icon={<Repeat2 className="size-4" />}
          tone="info"
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">نشاط الأسبوعين</h2>
            <span className="text-xs text-muted">{toArabicDigits(summary.activeDays)} يوم نشط</span>
          </div>
          <ActivityChart series={data.series14} />
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold text-ink">أنواع الأخطاء</h2>
          {totalMistakes === 0 ? (
            <p className="py-6 text-center text-sm text-muted">لا أخطاء مؤكدة مسجّلة.</p>
          ) : (
            <div className="space-y-3">
              {mistakeRows.map((row) => (
                <div key={row.key}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="text-ink-soft">{row.label}</span>
                    <span className="tabular-nums text-muted">{toArabicDigits(row.count)}</span>
                  </div>
                  <Progress value={row.count} max={totalMistakes} tone="danger" />
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 rounded-xl bg-canvas p-3 text-xs leading-6 text-muted">
            تُحتسب الأخطاء المؤكدة فقط. الأخطاء المشكوك فيها لا تُضخّم إحصاءاتك.
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">دقة الاختبارات الأخيرة</h2>
            <span className="text-xs text-muted">الأحدث يمينًا</span>
          </div>
          {recentTests.length === 0 ? (
            <EmptyState title="لا اختبارات بعد" description="ستظهر هنا دقة آخر ١٢ اختبارًا." />
          ) : (
            <>
              <div className="flex h-36 items-end gap-1.5">
                {recentTests.map((test) => (
                  <div
                    key={test.id}
                    className="flex h-full flex-1 flex-col justify-end"
                    title={`${test.accuracy}٪`}
                  >
                    <div
                      className={cn('w-full rounded-t-md', test.passed ? 'bg-success' : 'bg-gold')}
                      style={{ height: `${Math.max(4, test.accuracy)}%` }}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[0.65rem] text-muted">
                <span>أقدم</span>
                <span>أحدث</span>
              </div>
            </>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold text-ink">محفوظاتك</h2>
          <p className="text-2xl font-bold text-ink">
            {toArabicDigits(data.memorizedCount)}{' '}
            <span className="text-sm font-normal text-muted">آية</span>
          </p>
          <p className="mt-1 text-xs text-muted">
            من أصل {toArabicDigits(qi.totalAyahs)} آية في المصحف
          </p>
          <Progress
            value={data.memorizedCount}
            max={qi.totalAyahs}
            className="mt-2"
            tone="success"
          />
          <div className="mt-4 space-y-2">
            {data.surahProgress.length === 0 ? (
              <p className="text-xs text-muted">لم تُسجّل آيات محفوظة بعد.</p>
            ) : (
              data.surahProgress.map((surah) => (
                <div key={surah.surah}>
                  <div className="mb-1 flex justify-between text-[0.68rem]">
                    <span className="text-ink-soft">{surah.name}</span>
                    <span className="tabular-nums text-muted">
                      {toArabicDigits(surah.percent)}٪
                    </span>
                  </div>
                  <Progress value={surah.percent} tone="brand" className="h-1.5" />
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Card className="mt-4 p-5">
        <h2 className="mb-3 text-base font-semibold text-ink">ملخّص النشاط</h2>
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted">جلسات التلاوة</dt>
            <dd className="mt-0.5 font-semibold text-ink">
              {toArabicDigits(summary.sessionCount)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">آيات مختلفة تُليت</dt>
            <dd className="mt-0.5 font-semibold text-ink">
              {toArabicDigits(summary.uniqueAyahsRecited)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">أيام فيها نشاط</dt>
            <dd className="mt-0.5 font-semibold text-ink">{toArabicDigits(summary.activeDays)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">أخطاء مؤكدة</dt>
            <dd className="mt-0.5 font-semibold text-ink">
              {toArabicDigits(
                summary.mistakes.wrong_word +
                  summary.mistakes.omitted_word +
                  summary.mistakes.added_word +
                  summary.mistakes.skipped_passage,
              )}
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-[0.7rem] leading-5 text-muted">
          «مواضع القراءة» تعني عدد المواضع التي فتحتها أو ثبّتها التطبيق، وليست عدد الآيات المقروءة.
          «آيات مختلفة تُليت» تُحسب من الكلمات التي تعرّف عليها المحرّك فعليًا.
        </p>
      </Card>
    </div>
  );
}
