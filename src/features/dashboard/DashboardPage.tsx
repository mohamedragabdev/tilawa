import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  CalendarCheck2,
  ChartNoAxesColumn,
  Clock3,
  Flame,
  GraduationCap,
  Loader2,
  Mic,
  Repeat2,
  Sparkles,
  Target,
} from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, EmptyState, Progress, Stat } from '@/components/ui/primitives';
import { formatDateKey, formatHijri, formatRelative, todayKey } from '@/lib/date';
import { toArabicDigits } from '@/domain/quran/arabic';
import { summarizeAnalytics } from '@/domain/analytics/summary';
import { trackProgress } from '@/domain/hifz/progress';
import { mistakesByAyah } from '@/domain/mistakes';
import { getLastReading } from '@/infrastructure/db/repositories/reading-repository';
import { listTasksByDate } from '@/infrastructure/db/repositories/plans-repository';
import { countDueCards } from '@/infrastructure/db/repositories/revision-repository';
import {
  countMemorized,
  listActiveTracks,
  listMemorized,
} from '@/infrastructure/db/repositories/hifz-repository';
import {
  listAllSessions,
  listAllTests,
} from '@/infrastructure/db/repositories/sessions-repository';
import { listActivity } from '@/infrastructure/db/repositories/activity-repository';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'طاب سُحورك';
  if (hour < 12) return 'صباح الخير';
  if (hour < 17) return 'طاب نهارك';
  if (hour < 20) return 'مساء الخير';
  return 'طاب مساؤك';
}

export default function DashboardPage() {
  const qi = useQuran();
  const today = todayKey();

  const data = useLiveQuery(async () => {
    const [
      lastReading,
      tasks,
      dueCards,
      memorizedCount,
      tracks,
      memorizedList,
      sessions,
      tests,
      activity,
    ] = await Promise.all([
      getLastReading(),
      listTasksByDate(today),
      countDueCards(),
      countMemorized(),
      listActiveTracks(),
      listMemorized(),
      listAllSessions(),
      listAllTests(),
      listActivity(120),
    ]);
    const summary = summarizeAnalytics({ sessions, tests, reviews: [], activity });
    const recentMistakes = tests
      .slice(0, 12)
      .flatMap((test) => test.mistakes)
      .filter((mistake) => mistake.state === 'confirmed');
    return {
      lastReading,
      tasks,
      dueCards,
      memorizedCount,
      tracks: tracks.map((track) => ({ track, progress: trackProgress(track, memorizedList) })),
      summary,
      weak: mistakesByAyah(recentMistakes, 4),
      tests: tests.slice(0, 3),
    };
  }, [today]);

  if (!data) {
    return (
      <div className="flex min-h-[50dvh] items-center justify-center">
        <Loader2 className="size-7 animate-spin text-muted" />
      </div>
    );
  }

  const lastSurah = data.lastReading ? qi.getSurah(data.lastReading.surah) : null;
  const pendingTasks = data.tasks.filter((task) => task.status === 'pending');
  const newTasks = pendingTasks.filter((task) => task.type === 'new').length;
  const revisionTasks = pendingTasks.filter((task) => task.type === 'revision').length;
  const hasDailyWork = data.dueCards > 0 || pendingTasks.length > 0 || data.tracks.length > 0;

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={formatHijri()}
        title={`${greeting()}، حيّاك الله`}
        description={`اليوم ${formatDateKey(today)} — هذا ملخّص حفظك ومراجعتك على هذا الجهاز.`}
        actions={
          <Link
            to="/live"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-medium text-white shadow-soft"
          >
            <Mic className="size-4" />
            ابدأ تلاوة
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="سلسلة النشاط"
          value={`${toArabicDigits(data.summary.currentStreak)} يوم`}
          hint="أيام متتالية فيها نشاط"
          icon={<Flame className="size-4" />}
          tone="gold"
        />
        <Stat
          label="مراجعة مستحقة"
          value={toArabicDigits(data.dueCards)}
          hint={data.dueCards > 0 ? 'مقاطع جاهزة للمراجعة' : 'لا شيء مستحق الآن'}
          icon={<Repeat2 className="size-4" />}
          tone={data.dueCards > 0 ? 'brand' : 'info'}
        />
        <Stat
          label="آيات محفوظة"
          value={toArabicDigits(data.memorizedCount)}
          hint="مسجّلة عبر الاختبارات أو الخطط"
          icon={<BookMarked className="size-4" />}
        />
        <Stat
          label="متوسط الدقة"
          value={
            data.summary.averageAccuracy === null
              ? '—'
              : `${toArabicDigits(data.summary.averageAccuracy)}٪`
          }
          hint={
            data.summary.testCount > 0
              ? `من ${toArabicDigits(data.summary.testCount)} اختبار`
              : 'بعد أول اختبار'
          }
          icon={<GraduationCap className="size-4" />}
          tone="success"
        />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <h2 className="text-base font-semibold text-ink">متابعة القراءة</h2>
              <Link to="/read" className="text-xs font-medium text-brand">
                كل المصحف
              </Link>
            </div>
            {data.lastReading && lastSurah ? (
              <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="flex items-center gap-3">
                  <span className="grid size-12 place-items-center rounded-xl bg-brand-soft text-brand-ink">
                    <BookOpen className="size-5" />
                  </span>
                  <div>
                    <p className="font-semibold text-ink">
                      سورة {lastSurah.name}{' '}
                      <span className="text-sm font-normal text-muted">
                        · الآية {toArabicDigits(data.lastReading.ayah)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      صفحة {toArabicDigits(data.lastReading.page)} ·{' '}
                      {formatRelative(data.lastReading.updatedAt)}
                    </p>
                  </div>
                </div>
                <Link
                  to={`/read/surah/${data.lastReading.surah}?ayah=${data.lastReading.ayah}`}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-medium text-white"
                >
                  تابع
                  <ArrowLeft className="size-4" />
                </Link>
              </div>
            ) : (
              <div className="p-5">
                <EmptyState
                  icon={<BookOpen className="size-7" />}
                  title="لم تبدأ القراءة بعد"
                  description="افتح المصحف وابدأ بسورة الفاتحة. سنتذكّر موضعك تلقائيًا."
                  action={
                    <Link
                      to="/read/surah/1"
                      className="inline-flex h-10 items-center rounded-xl bg-brand px-4 text-sm font-medium text-white"
                    >
                      ابدأ القراءة
                    </Link>
                  }
                />
              </div>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <h2 className="text-base font-semibold text-ink">مهام اليوم</h2>
              <Badge tone={hasDailyWork ? 'brand' : 'neutral'}>
                {toArabicDigits(pendingTasks.length + data.dueCards)} مهمة
              </Badge>
            </div>
            <div className="p-4">
              {pendingTasks.length > 0 ? (
                <ul className="space-y-2">
                  {pendingTasks.slice(0, 5).map((task) => {
                    const name = qi.getSurahName(task.surah);
                    return (
                      <li
                        key={task.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className={
                              task.type === 'new'
                                ? 'grid size-8 place-items-center rounded-lg bg-brand-soft text-brand-ink'
                                : 'grid size-8 place-items-center rounded-lg bg-gold-soft text-gold'
                            }
                          >
                            {task.type === 'new' ? (
                              <Sparkles className="size-4" />
                            ) : (
                              <Repeat2 className="size-4" />
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-ink">
                              {task.type === 'new' ? 'حفظ جديد' : 'مراجعة'} · {name}
                            </span>
                            <span className="block text-xs text-muted">
                              الآيات {toArabicDigits(task.fromAyah)}–{toArabicDigits(task.toAyah)}
                            </span>
                          </span>
                        </span>
                        <Link
                          to={`/read/surah/${task.surah}?ayah=${task.fromAyah}`}
                          className="shrink-0 text-xs font-medium text-brand"
                        >
                          فتح
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="py-3 text-center text-sm text-muted">
                  لا مهام خطط اليوم. خططك القادمة تظهر هنا تلقائيًا.
                </p>
              )}

              <div className="mt-3 grid grid-cols-3 gap-2">
                <Link
                  to="/revision"
                  className="rounded-xl border border-line p-3 text-center hover:border-brand/50"
                >
                  <Repeat2 className="mx-auto size-4 text-brand" />
                  <span className="mt-1 block text-xs font-medium text-ink">مراجعة</span>
                  <span className="block text-[0.65rem] text-muted">
                    {toArabicDigits(data.dueCards)} مستحق
                  </span>
                </Link>
                <Link
                  to="/plans"
                  className="rounded-xl border border-line p-3 text-center hover:border-brand/50"
                >
                  <CalendarCheck2 className="mx-auto size-4 text-gold" />
                  <span className="mt-1 block text-xs font-medium text-ink">خطط</span>
                  <span className="block text-[0.65rem] text-muted">
                    +{toArabicDigits(newTasks)} جديد
                  </span>
                </Link>
                <Link
                  to="/test"
                  className="rounded-xl border border-line p-3 text-center hover:border-brand/50"
                >
                  <GraduationCap className="mx-auto size-4 text-success" />
                  <span className="mt-1 block text-xs font-medium text-ink">اختبر</span>
                  <span className="block text-[0.65rem] text-muted">حفظك الآن</span>
                </Link>
              </div>
              {revisionTasks > 0 ? (
                <p className="mt-3 text-xs text-muted">
                  لديك {toArabicDigits(revisionTasks)} مهمة مراجعة مخططة اليوم ضمن الخطط.
                </p>
              ) : null}
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <div className="border-b border-line px-5 py-3">
              <h2 className="text-base font-semibold text-ink">أهداف الحفظ</h2>
            </div>
            <div className="space-y-3 p-4">
              {data.tracks.length === 0 ? (
                <p className="py-2 text-center text-sm text-muted">لا أهداف نشطة.</p>
              ) : (
                data.tracks.slice(0, 3).map(({ track, progress }) => (
                  <div key={track.id}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="truncate font-medium text-ink">{track.name}</span>
                      <span className="tabular-nums text-muted">
                        {toArabicDigits(progress.percent)}٪
                      </span>
                    </div>
                    <Progress value={progress.percent} />
                    <p className="mt-1 text-[0.68rem] text-muted">
                      {toArabicDigits(progress.memorized)} من {toArabicDigits(progress.total)} آية
                    </p>
                  </div>
                ))
              )}
              <Link to="/hifz" className="block text-center text-xs font-medium text-brand">
                إدارة الأهداف
              </Link>
            </div>
          </Card>

          <Card>
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <h2 className="text-base font-semibold text-ink">مقاطع تحتاج مراجعة</h2>
              <ChartNoAxesColumn className="size-4 text-muted" />
            </div>
            <div className="p-4">
              {data.weak.length === 0 ? (
                <p className="py-2 text-center text-sm text-muted">لا أخطاء مؤكدة حديثًا. أحسنت.</p>
              ) : (
                <ul className="space-y-1.5">
                  {data.weak.map((item) => (
                    <li key={`${item.surah}:${item.ayah}`}>
                      <Link
                        to={`/read/surah/${item.surah}?ayah=${item.ayah}`}
                        className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm hover:bg-canvas"
                      >
                        <span className="truncate text-ink">
                          {qi.getSurahName(item.surah)} · {toArabicDigits(item.ayah)}
                        </span>
                        <Badge tone="danger">{toArabicDigits(item.count)} خطأ</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <Target className="size-4 text-gold" />
              لمحة سريعة
            </div>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">جلسات التلاوة</dt>
                <dd className="font-medium text-ink">
                  {toArabicDigits(data.summary.sessionCount)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">زمن التلاوة</dt>
                <dd className="font-medium text-ink">
                  {toArabicDigits(Math.round(data.summary.recitationSeconds / 60))} دقيقة
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">آيات مختلفة تُليت</dt>
                <dd className="font-medium text-ink">
                  {toArabicDigits(data.summary.uniqueAyahsRecited)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="flex items-center gap-1 text-muted">
                  <Clock3 className="size-3.5" /> آخر اختبار
                </dt>
                <dd className="font-medium text-ink">
                  {data.tests[0] ? `${toArabicDigits(data.tests[0].accuracy)}٪` : '—'}
                </dd>
              </div>
            </dl>
            <Link to="/progress" className="mt-3 block text-center text-xs font-medium text-brand">
              كل الإحصاءات
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
