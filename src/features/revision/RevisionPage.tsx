import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarClock,
  CheckCircle2,
  Eye,
  EyeOff,
  Plus,
  Repeat2,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, EmptyState, Progress } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/form';
import { Modal } from '@/components/ui/overlay';
import { AyahText } from '@/components/quran/AyahText';
import { toast } from '@/application/stores/toast-store';
import {
  ensureRevisionCard,
  gradeRevisionCard,
  setCardStatus,
} from '@/application/services/revision-service';
import {
  deleteCard,
  listActiveCards,
  listAllCards,
  listDueCards,
  listReviewLogs,
} from '@/infrastructure/db/repositories/revision-repository';
import { describeInterval, scheduleReview, type ReviewGrade } from '@/domain/revision/scheduler';
import { formatDateKey, formatRelative, todayKey } from '@/lib/date';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';
import type { RevisionCardRecord } from '@/infrastructure/db/records';

const GRADES: Array<{ grade: ReviewGrade; label: string; tone: string }> = [
  { grade: 'again', label: 'أعد', tone: 'bg-danger-soft text-danger border-danger/30' },
  { grade: 'hard', label: 'صعب', tone: 'bg-gold-soft text-gold border-gold/30' },
  { grade: 'good', label: 'جيد', tone: 'bg-brand-soft text-brand-ink border-brand/30' },
  { grade: 'easy', label: 'سهل', tone: 'bg-success-soft text-success border-success/30' },
];

function gradePreview(card: RevisionCardRecord, grade: ReviewGrade, now: Date): string {
  const scheduled = scheduleReview(
    {
      ease: card.ease,
      intervalDays: card.intervalDays,
      repetitions: card.repetitions,
      lapses: card.lapses,
    },
    grade,
    now,
  );
  return grade === 'again' ? '١٠ دقائق' : describeInterval(scheduled.intervalDays);
}

function AddCardModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qi = useQuran();
  const [surah, setSurah] = useState(1);
  const [fromAyah, setFromAyah] = useState(1);
  const [toAyah, setToAyah] = useState(3);
  const [busy, setBusy] = useState(false);
  const meta = qi.requireSurah(surah);

  const submit = async () => {
    if (fromAyah < 1 || toAyah > meta.ayahs || fromAyah > toAyah) {
      toast('نطاق الآيات غير صالح.', 'error');
      return;
    }
    setBusy(true);
    try {
      await ensureRevisionCard({
        surah,
        fromAyah,
        toAyah,
        source: 'manual',
        sourceId: null,
        dueAt: new Date().toISOString(),
      });
      toast('أُضيفت بطاقة المراجعة', 'success');
      onClose();
    } catch {
      toast('تعذّر إضافة البطاقة', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="أضف مقطعًا للمراجعة"
      description="ستدخل البطاقة قائمة المراجعة المتباعدة اليوم."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            <Plus className="size-4" /> إضافة
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        <Field label="السورة" htmlFor="rev-surah">
          <Select
            id="rev-surah"
            value={surah}
            onChange={(event) => {
              const next = Number(event.target.value);
              const nextMeta = qi.requireSurah(next);
              setSurah(next);
              setFromAyah(1);
              setToAyah(Math.min(3, nextMeta.ayahs));
            }}
          >
            {qi.surahs.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="من" htmlFor="rev-from">
          <Input
            id="rev-from"
            type="number"
            min={1}
            max={meta.ayahs}
            value={fromAyah}
            onChange={(event) => setFromAyah(Number(event.target.value))}
          />
        </Field>
        <Field label="إلى" htmlFor="rev-to">
          <Input
            id="rev-to"
            type="number"
            min={1}
            max={meta.ayahs}
            value={toAyah}
            onChange={(event) => setToAyah(Number(event.target.value))}
          />
        </Field>
      </div>
    </Modal>
  );
}

function CardReview({
  card,
  qi,
  onGraded,
}: {
  card: RevisionCardRecord;
  qi: ReturnType<typeof useQuran>;
  onGraded: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = useMemo(() => new Date(), []);

  const passage = { surah: card.surah, fromAyah: card.fromAyah, toAyah: card.toAyah };
  const ayahs = qi.getPassage(passage);

  const grade = async (value: ReviewGrade) => {
    setBusy(true);
    try {
      await gradeRevisionCard(card.id, value, new Date());
      toast(
        value === 'again'
          ? 'ستُعاد بعد قليل'
          : `المراجعة القادمة ${gradePreview(card, value, new Date())}`,
        value === 'again' ? 'info' : 'success',
      );
      setRevealed(false);
      onGraded();
    } catch {
      toast('تعذّر تسجيل المراجعة', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand">{qi.getSurahName(card.surah)}</Badge>
          <Badge tone="neutral">
            {toArabicDigits(card.fromAyah)}–{toArabicDigits(card.toAyah)}
          </Badge>
          <Badge tone="gold">
            <Repeat2 className="size-3.5" /> {toArabicDigits(card.repetitions)} مراجعة
          </Badge>
          {card.lapses > 0 ? <Badge tone="danger">{toArabicDigits(card.lapses)} تعثّر</Badge> : null}
        </div>
        <button
          type="button"
          onClick={() => setRevealed((value) => !value)}
          className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs font-medium text-ink-soft"
        >
          {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          {revealed ? 'إخفاء النص' : 'إظهار النص'}
        </button>
      </div>
      <div className="min-h-36 p-5">
        {revealed ? (
          <div className="max-h-64 overflow-y-auto">
            {ayahs.map((ayah) => (
              <AyahText key={`${ayah.s}:${ayah.a}`} ayah={ayah} className="leading-10" />
            ))}
          </div>
        ) : (
          <div className="grid min-h-28 place-content-center gap-2 text-center">
            <p className="text-sm text-muted">استرجع المقطع من حفظك ثم أظهر النص للمقارنة.</p>
            <Button variant="secondary" onClick={() => setRevealed(true)} className="mx-auto">
              <Eye className="size-4" /> أظهر المقطع
            </Button>
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-line p-3 sm:grid-cols-4">
        {GRADES.map((item) => (
          <button
            key={item.grade}
            type="button"
            disabled={busy}
            onClick={() => void grade(item.grade)}
            className={cn(
              'rounded-xl border px-2 py-2 text-center text-xs font-semibold transition-transform hover:-translate-y-0.5 disabled:opacity-50',
              item.tone,
            )}
          >
            <span className="block">{item.label}</span>
            <span className="mt-0.5 block text-[0.62rem] font-normal opacity-80">
              {gradePreview(card, item.grade, now)}
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}

export default function RevisionPage() {
  const qi = useQuran();
  const [addOpen, setAddOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const data = useLiveQuery(async () => {
    const now = new Date();
    const [due, all, active, logs] = await Promise.all([
      listDueCards(now, 30),
      listAllCards(),
      listActiveCards(),
      listReviewLogs(60),
    ]);
    const today = todayKey();
    const reviewedToday = logs.filter((log) => log.reviewedAt.slice(0, 10) === today).length;
    const upcoming = active
      .filter((card) => new Date(card.dueAt).getTime() > now.getTime())
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
      .slice(0, 6);
    return { due, all, active, logs, reviewedToday, upcoming };
  }, [refreshKey]);

  const current = data?.due[0] ?? null;
  const progress = data
    ? data.reviewedToday + data.due.length > 0
      ? Math.round((data.reviewedToday / (data.reviewedToday + data.due.length)) * 100)
      : 0
    : 0;

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="المراجعة الذكية"
        title="ثبّت محفوظك بالمراجعة المتباعدة"
        description="تُجدول المقاطع تلقائيًا وفق أجوبتك: أعد، صعب، جيد، سهل. كل مراجعة تُحفظ في سجلّك المحلي."
        actions={
          <Button onClick={() => setAddOpen(true)} variant="secondary">
            <Plus className="size-4" /> مقطع جديد
          </Button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-muted">مستحق الآن</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {toArabicDigits(data?.due.length ?? 0)}
          </p>
          <Progress value={progress} className="mt-2" />
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted">بطاقات نشطة</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {toArabicDigits(data?.active.length ?? 0)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted">راجعتها اليوم</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {toArabicDigits(data?.reviewedToday ?? 0)}
          </p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {!data ? (
            <Card className="grid place-content-center p-10 text-muted">
              <Repeat2 className="size-6 animate-pulse" />
            </Card>
          ) : current ? (
            <>
              <CardReview
                key={current.id}
                card={current}
                qi={qi}
                onGraded={() => setRefreshKey((key) => key + 1)}
              />
              {data.due.length > 1 ? (
                <p className="text-center text-xs text-muted">
                  تبقّى {toArabicDigits(data.due.length - 1)} بطاقة في قائمة اليوم
                </p>
              ) : null}
            </>
          ) : (
            <EmptyState
              icon={<CheckCircle2 className="size-8" />}
              title="لا مراجعات مستحقة الآن"
              description={
                data.upcoming[0]
                  ? `أقرب بطاقة مستحقة ${formatRelative(data.upcoming[0].dueAt)}.`
                  : 'أضف مقاطع من محفوظاتك أو أنشئ خطة حفظ لتظهر هنا تلقائيًا.'
              }
              action={
                <Button onClick={() => setAddOpen(true)}>
                  <Plus className="size-4" /> أضف مقطعًا
                </Button>
              }
            />
          )}

          {data && data.due.length === 0 && data.upcoming.length > 0 ? (
            <Card>
              <div className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-semibold text-ink">
                <CalendarClock className="size-4 text-gold" /> القادم
              </div>
              <ul className="divide-y divide-line">
                {data.upcoming.map((card) => (
                  <li
                    key={card.id}
                    className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm"
                  >
                    <span className="min-w-0 truncate text-ink">
                      {qi.getSurahName(card.surah)} · {toArabicDigits(card.fromAyah)}–
                      {toArabicDigits(card.toAyah)}
                    </span>
                    <span className="shrink-0 text-xs text-muted">
                      {formatDateKey(card.dueAt.slice(0, 10), 'short')}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <div className="border-b border-line px-4 py-3 text-sm font-semibold text-ink">
              كل البطاقات
            </div>
            <div className="max-h-96 overflow-y-auto p-2">
              {data && data.all.length > 0 ? (
                <ul className="space-y-1">
                  {data.all
                    .slice()
                    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
                    .map((card) => (
                      <li
                        key={card.id}
                        className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-canvas"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-ink">
                            {qi.getSurahName(card.surah)} · {toArabicDigits(card.fromAyah)}–
                            {toArabicDigits(card.toAyah)}
                          </p>
                          <p className="text-[0.65rem] text-muted">
                            {card.status === 'suspended'
                              ? 'موقوفة'
                              : new Date(card.dueAt) <= new Date()
                                ? 'مستحقة'
                                : formatRelative(card.dueAt)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await setCardStatus(
                                card.id,
                                card.status === 'suspended' ? 'active' : 'suspended',
                              );
                              setRefreshKey((key) => key + 1);
                            }}
                            className="grid size-7 place-items-center rounded-md text-muted hover:bg-canvas hover:text-ink"
                            aria-label={
                              card.status === 'suspended' ? 'تنشيط البطاقة' : 'إيقاف البطاقة'
                            }
                          >
                            <RotateCcw className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!window.confirm('حذف هذه البطاقة نهائيًا؟')) return;
                              await deleteCard(card.id);
                              setRefreshKey((key) => key + 1);
                            }}
                            className="grid size-7 place-items-center rounded-md text-muted hover:bg-danger-soft hover:text-danger"
                            aria-label="حذف البطاقة"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="p-4 text-center text-xs text-muted">لا بطاقات بعد.</p>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <Sparkles className="size-4 text-gold" /> كيف تعمل؟
            </h2>
            <p className="text-xs leading-6 text-muted">
              عند إتمام مقطع في خطة أو نجاحك في اختبار حفظ، تُنشأ بطاقة مراجعة تلقائيًا. كل تقييم يعدّل
              الفاصل الزمني: «أعد» يعيدها بعد ١٠ دقائق، و«سهل» يباعدها أكثر من «جيد».
            </p>
          </Card>
        </div>
      </div>

      <AddCardModal open={addOpen} onClose={() => setAddOpen(false)} />
    </div>
  );
}
