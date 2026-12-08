import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Plus,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, EmptyState, Progress } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Field, Input, SegmentedControl, Select } from '@/components/ui/form';
import { Modal } from '@/components/ui/overlay';
import { toast } from '@/application/stores/toast-store';
import {
  completeTask,
  createPlan,
  previewPlan,
  removePlan,
  type PlanDraftInput,
} from '@/application/services/plan-service';
import {
  listAllTasks,
  listPlans,
  updateTask,
} from '@/infrastructure/db/repositories/plans-repository';
import { WEEKDAY_NAMES, formatDateKey, todayKey } from '@/lib/date';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';
import type { PlanRecord, PlanTaskRecord } from '@/infrastructure/db/records';

interface PlanForm {
  name: string;
  startSurah: number;
  startAyah: number;
  endSurah: number;
  endAyah: number;
  startDate: string;
  durationDays: number;
  mode: 'duration' | 'daily';
  newPerDay: number;
  studyDays: number[];
}

function defaultForm(qi: ReturnType<typeof useQuran>): PlanForm {
  return {
    name: '',
    startSurah: 1,
    startAyah: 1,
    endSurah: 2,
    endAyah: qi.requireSurah(2).ayahs,
    startDate: todayKey(),
    durationDays: 30,
    mode: 'duration',
    newPerDay: 5,
    studyDays: [0, 1, 2, 3, 4],
  };
}

function CreatePlanModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qi = useQuran();
  const [form, setForm] = useState<PlanForm>(() => defaultForm(qi));
  const [busy, setBusy] = useState(false);

  const startMeta = qi.requireSurah(form.startSurah);
  const endMeta = qi.requireSurah(form.endSurah);

  const preview = useMemo(() => {
    try {
      return previewPlan(
        {
          name: form.name,
          start: { surah: form.startSurah, ayah: form.startAyah },
          end: { surah: form.endSurah, ayah: form.endAyah },
          startDate: form.startDate,
          studyDays: form.studyDays,
          durationDays: form.durationDays,
          ...(form.mode === 'daily' ? { newPerDay: form.newPerDay } : {}),
        },
        qi,
      );
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'تعذّر إنشاء المعاينة.' } as const;
    }
  }, [form, qi]);

  const toggleDay = (day: number) => {
    setForm((current) => ({
      ...current,
      studyDays: current.studyDays.includes(day)
        ? current.studyDays.filter((item) => item !== day)
        : [...current.studyDays, day].sort((a, b) => a - b),
    }));
  };

  const submit = async () => {
    if ('error' in preview) {
      toast(preview.error, 'error');
      return;
    }
    setBusy(true);
    try {
      const input: PlanDraftInput = {
        name: form.name,
        start: { surah: form.startSurah, ayah: form.startAyah },
        end: { surah: form.endSurah, ayah: form.endAyah },
        startDate: form.startDate,
        studyDays: form.studyDays,
        durationDays: form.durationDays,
        ...(form.mode === 'daily' ? { newPerDay: form.newPerDay } : {}),
      };
      await createPlan(input, qi);
      toast('أُنشئت الخطة', 'success');
      setForm(defaultForm(qi));
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تعذّر إنشاء الخطة', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="خطة حفظ ومراجعة"
      description="تُوزَّع الآيات على أيام الدراسة مع مراجعات متباعدة (يوم، ٣ أيام، ٧ أيام)."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button onClick={() => void submit()} loading={busy} disabled={'error' in preview}>
            <Plus className="size-4" /> إنشاء الخطة
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="اسم الخطة" htmlFor="plan-name" hint="اختياري — يُسمّى تلقائيًا بالنطاق">
          <Input
            id="plan-name"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="مثال: حفظ جزء عمّ"
          />
        </Field>

        <div className="grid grid-cols-4 gap-2">
          <Field label="من سورة" htmlFor="plan-start-surah">
            <Select
              id="plan-start-surah"
              value={form.startSurah}
              onChange={(event) => {
                const next = Number(event.target.value);
                setForm({
                  ...form,
                  startSurah: next,
                  startAyah: 1,
                  endSurah: Math.max(next, form.endSurah),
                });
              }}
            >
              {qi.surahs.map((surah) => (
                <option key={surah.id} value={surah.id}>
                  {surah.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="آية" htmlFor="plan-start-ayah">
            <Input
              id="plan-start-ayah"
              type="number"
              min={1}
              max={startMeta.ayahs}
              value={form.startAyah}
              onChange={(event) => setForm({ ...form, startAyah: Number(event.target.value) })}
            />
          </Field>
          <Field label="إلى سورة" htmlFor="plan-end-surah">
            <Select
              id="plan-end-surah"
              value={form.endSurah}
              onChange={(event) => {
                const next = Number(event.target.value);
                setForm({
                  ...form,
                  endSurah: next,
                  endAyah: qi.requireSurah(next).ayahs,
                });
              }}
            >
              {qi.surahs.map((surah) => (
                <option key={surah.id} value={surah.id}>
                  {surah.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="آية" htmlFor="plan-end-ayah">
            <Input
              id="plan-end-ayah"
              type="number"
              min={1}
              max={endMeta.ayahs}
              value={form.endAyah}
              onChange={(event) => setForm({ ...form, endAyah: Number(event.target.value) })}
            />
          </Field>
        </div>

        <Field label="تاريخ البداية" htmlFor="plan-start-date">
          <Input
            id="plan-start-date"
            type="date"
            value={form.startDate}
            min={todayKey()}
            onChange={(event) => setForm({ ...form, startDate: event.target.value })}
          />
        </Field>

        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-soft">طريقة التوزيع</p>
          <SegmentedControl
            label="طريقة التوزيع"
            value={form.mode}
            onChange={(mode) => setForm({ ...form, mode })}
            options={[
              { value: 'duration', label: 'مدة محدّدة' },
              { value: 'daily', label: 'آيات يوميًا' },
            ]}
          />
          {form.mode === 'duration' ? (
            <div className="mt-2">
              <Field
                label="عدد الأيام"
                htmlFor="plan-duration"
                hint="تُوزَّع الآيات على أيام الدراسة ضمن هذه المدة"
              >
                <Input
                  id="plan-duration"
                  type="number"
                  min={1}
                  max={3650}
                  value={form.durationDays}
                  onChange={(event) =>
                    setForm({ ...form, durationDays: Number(event.target.value) })
                  }
                />
              </Field>
            </div>
          ) : (
            <div className="mt-2">
              <Field
                label="آيات جديدة يوميًا"
                htmlFor="plan-daily"
                hint="المدة تُحسب تلقائيًا حتى نهاية النطاق"
              >
                <Input
                  id="plan-daily"
                  type="number"
                  min={1}
                  max={100}
                  value={form.newPerDay}
                  onChange={(event) => setForm({ ...form, newPerDay: Number(event.target.value) })}
                />
              </Field>
            </div>
          )}
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-soft">أيام الدراسة</p>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAY_NAMES.map((name, day) => {
              const active = form.studyDays.includes(day);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => toggleDay(day)}
                  aria-pressed={active}
                  className={cn(
                    'rounded-lg border px-3 py-1.5 text-xs font-medium',
                    active
                      ? 'border-brand bg-brand-soft text-brand-ink'
                      : 'border-line text-muted hover:text-ink',
                  )}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </div>

        {'error' in preview ? (
          <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{preview.error}</p>
        ) : (
          <div className="rounded-xl border border-line bg-canvas p-4">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge tone="brand">{toArabicDigits(preview.generated.totalAyahs)} آية</Badge>
              <Badge tone="gold">{toArabicDigits(preview.generated.newPerDay)} آية/يوم</Badge>
              <Badge tone="neutral">{toArabicDigits(preview.newTaskCount)} مهمة جديدة</Badge>
              <Badge tone="neutral">{toArabicDigits(preview.revisionTaskCount)} مراجعة</Badge>
              <Badge tone="info">حتى {formatDateKey(preview.generated.endDate, 'short')}</Badge>
            </div>
            <div className="mt-3 max-h-44 space-y-1 overflow-y-auto text-xs">
              {preview.days.slice(0, 7).map((day) => (
                <div key={day.date} className="flex items-start justify-between gap-2">
                  <span className="shrink-0 text-muted">{formatDateKey(day.date, 'short')}</span>
                  <span className="text-left text-ink-soft">
                    {day.tasks
                      .map(
                        (task) =>
                          `${task.type === 'new' ? 'جديد' : 'مراجعة'} ${qi.getSurahName(task.surah)} ${toArabicDigits(task.fromAyah)}–${toArabicDigits(task.toAyah)}`,
                      )
                      .join(' · ')}
                  </span>
                </div>
              ))}
              {preview.days.length > 7 ? (
                <p className="text-muted">… و{toArabicDigits(preview.days.length - 7)} يومًا آخر</p>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function PlanCard({
  plan,
  tasks,
  qi,
}: {
  plan: PlanRecord;
  tasks: PlanTaskRecord[];
  qi: ReturnType<typeof useQuran>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const completed = tasks.filter((task) => task.status === 'completed').length;
  const percent = tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0;
  const today = todayKey();
  const todayTasks = tasks.filter((task) => task.date === today);
  const nextDate = tasks.find((task) => task.status === 'pending')?.date ?? null;
  const grouped = new Map<string, PlanTaskRecord[]>();
  for (const task of tasks) {
    const list = grouped.get(task.date) ?? [];
    list.push(task);
    grouped.set(task.date, list);
  }
  const dates = Array.from(grouped.keys()).sort();

  const handleComplete = async (task: PlanTaskRecord) => {
    setBusyId(task.id);
    try {
      const result = await completeTask(task.id, qi);
      if (result) {
        toast(result.planCompleted ? 'اكتملت الخطة بالكامل!' : 'أُنجزت المهمة', 'success');
      }
    } catch {
      toast('تعذّر إنجاز المهمة', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSkip = async (task: PlanTaskRecord) => {
    setBusyId(task.id);
    try {
      await updateTask({ ...task, status: 'skipped', completedAt: null });
      toast('تم تخطّي المهمة', 'info');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-semibold text-ink">{plan.name}</h3>
              <Badge tone={plan.status === 'completed' ? 'success' : 'brand'}>
                {plan.status === 'completed' ? 'مكتملة' : `${toArabicDigits(percent)}٪`}
              </Badge>
              {todayTasks.length > 0 ? (
                <Badge tone="gold">{toArabicDigits(todayTasks.length)} مهمة اليوم</Badge>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-muted">
              {qi.getSurahName(plan.startSurah)} {toArabicDigits(plan.startAyah)} →{' '}
              {qi.getSurahName(plan.endSurah)} {toArabicDigits(plan.endAyah)} ·{' '}
              {toArabicDigits(plan.totalAyahs)} آية · من {formatDateKey(plan.startDate, 'short')}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm(`حذف خطة «${plan.name}» وكل مهامها؟`)) return;
                await removePlan(plan.id);
                toast('حُذفت الخطة', 'info');
              }}
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
              aria-label="حذف الخطة"
            >
              <Trash2 className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
              aria-label={expanded ? 'إخفاء المهام' : 'عرض المهام'}
              aria-expanded={expanded}
            >
              <ChevronDown
                className={cn('size-4 transition-transform', expanded && 'rotate-180')}
              />
            </button>
          </div>
        </div>
        <div className="mt-3">
          <Progress value={percent} tone={plan.status === 'completed' ? 'success' : 'brand'} />
          <div className="mt-1 flex justify-between text-[0.68rem] text-muted">
            <span>
              {toArabicDigits(completed)} من {toArabicDigits(tasks.length)} مهمة
            </span>
            {nextDate ? (
              <span>القادمة {formatDateKey(nextDate, 'short')}</span>
            ) : (
              <span>لا مهام متبقية</span>
            )}
          </div>
        </div>
      </div>

      {todayTasks.length > 0 ? (
        <div className="border-b border-line bg-brand-soft/30 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-brand-ink">
            <Clock3 className="size-3.5" /> مهام اليوم
          </p>
          <ul className="space-y-1.5">
            {todayTasks.map((task) => (
              <PlanTaskRow
                key={task.id}
                task={task}
                qi={qi}
                busy={busyId === task.id}
                onComplete={handleComplete}
                onSkip={handleSkip}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {expanded ? (
        <div className="max-h-80 space-y-3 overflow-y-auto p-4">
          {dates.map((date) => {
            const dayTasks = grouped.get(date) ?? [];
            const isPast = date < today;
            return (
              <div key={date}>
                <p
                  className={cn(
                    'mb-1 text-xs font-semibold',
                    date === today ? 'text-brand' : isPast ? 'text-muted' : 'text-ink-soft',
                  )}
                >
                  {formatDateKey(date, 'short')}
                  {date === today ? ' · اليوم' : ''}
                </p>
                <ul className="space-y-1">
                  {dayTasks.map((task) => (
                    <PlanTaskRow
                      key={task.id}
                      task={task}
                      qi={qi}
                      busy={busyId === task.id}
                      onComplete={handleComplete}
                      onSkip={handleSkip}
                    />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}
    </Card>
  );
}

function PlanTaskRow({
  task,
  qi,
  busy,
  onComplete,
  onSkip,
}: {
  task: PlanTaskRecord;
  qi: ReturnType<typeof useQuran>;
  busy: boolean;
  onComplete: (task: PlanTaskRecord) => Promise<void>;
  onSkip: (task: PlanTaskRecord) => Promise<void>;
}) {
  const done = task.status === 'completed';
  const skipped = task.status === 'skipped';
  return (
    <li
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs',
        done
          ? 'border-success/30 bg-success-soft/40'
          : skipped
            ? 'border-line bg-canvas opacity-60'
            : 'border-line bg-surface',
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            'shrink-0 rounded px-1.5 py-0.5 text-[0.62rem] font-semibold',
            task.type === 'new' ? 'bg-brand-soft text-brand-ink' : 'bg-gold-soft text-gold',
          )}
        >
          {task.type === 'new' ? 'جديد' : 'مراجعة'}
        </span>
        <Link
          to={`/read/surah/${task.surah}?ayah=${task.fromAyah}`}
          className="truncate font-medium text-ink hover:text-brand"
        >
          {qi.getSurahName(task.surah)} · {toArabicDigits(task.fromAyah)}–
          {toArabicDigits(task.toAyah)}
        </Link>
      </span>
      {done ? (
        <span className="inline-flex items-center gap-1 text-success">
          <CheckCircle2 className="size-3.5" /> منجزة
        </span>
      ) : skipped ? (
        <span className="text-muted">متخطّاة</span>
      ) : (
        <span className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void onComplete(task)}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-md bg-brand px-2 py-1 text-[0.68rem] font-medium text-white disabled:opacity-50"
          >
            <CheckCircle2 className="size-3" /> إنجاز
          </button>
          <button
            type="button"
            onClick={() => void onSkip(task)}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[0.68rem] text-muted hover:text-ink"
            aria-label="تخطّي المهمة"
          >
            <SkipForward className="size-3" />
          </button>
        </span>
      )}
    </li>
  );
}

export default function PlansPage() {
  const qi = useQuran();
  const [createOpen, setCreateOpen] = useState(false);

  const data = useLiveQuery(async () => {
    const [plans, tasks] = await Promise.all([listPlans(), listAllTasks()]);
    return { plans, tasks };
  }, []);

  const activePlans = data?.plans.filter((plan) => plan.status !== 'archived') ?? [];

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="خطط المراجعة"
        title="خطتك اليومية للحفظ والمراجعة"
        description="وزّع مقطعًا على أيام دراستك، مع مراجعات تلقائية بعد يوم وثلاثة وسبعة أيام. كل مهمة تُنجز تُسجّل في تقدّمك."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" /> خطة جديدة
          </Button>
        }
      />

      {!data ? (
        <div className="flex justify-center py-10 text-muted">
          <CalendarRange className="size-6 animate-pulse" />
        </div>
      ) : activePlans.length === 0 ? (
        <EmptyState
          icon={<CalendarRange className="size-8" />}
          title="لا خطط بعد"
          description="ابدأ بخطة صغيرة: سورة كاملة على شهر، أو عشر آيات أسبوعيًا."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" /> أنشئ خطة
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {activePlans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              tasks={(data.tasks ?? []).filter((task) => task.planId === plan.id)}
              qi={qi}
            />
          ))}
        </div>
      )}

      <CreatePlanModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
