import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookMarked,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  LibraryBig,
  Plus,
  RotateCcw,
  Trash2,
  Target,
} from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, EmptyState, Progress } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/form';
import { Modal } from '@/components/ui/overlay';
import { toast } from '@/application/stores/toast-store';
import { createTrack, markManualMemorized, updateTrack } from '@/application/services/hifz-service';
import {
  deleteTrack,
  listMemorized,
  listTracks,
} from '@/infrastructure/db/repositories/hifz-repository';
import {
  formatTargetDate,
  nextUnmemorizedAyah,
  suggestDailyAyahs,
  targetDateDistance,
  trackAyahs,
  trackProgress,
} from '@/domain/hifz/progress';
import { WEEKDAY_NAMES, todayKey } from '@/lib/date';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';
import type { HifzTrackRecord } from '@/infrastructure/db/records';

interface CreateFormState {
  name: string;
  surah: number;
  fromAyah: number;
  toAyah: number;
  targetDate: string;
  studyDays: number[];
}

function defaultForm(qi: ReturnType<typeof useQuran>): CreateFormState {
  const surah = qi.requireSurah(1);
  return {
    name: '',
    surah: 1,
    fromAyah: 1,
    toAyah: Math.min(7, surah.ayahs),
    targetDate: '',
    studyDays: [0, 1, 2, 3, 4],
  };
}

function CreateTrackModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const qi = useQuran();
  const [form, setForm] = useState<CreateFormState>(() => defaultForm(qi));
  const [busy, setBusy] = useState(false);
  const surahMeta = qi.requireSurah(form.surah);
  const remaining = Math.max(0, form.toAyah - form.fromAyah + 1);
  const suggested = suggestDailyAyahs({
    remaining,
    targetDate: form.targetDate || null,
    studyDays: form.studyDays,
  });

  const toggleDay = (day: number) => {
    setForm((current) => ({
      ...current,
      studyDays: current.studyDays.includes(day)
        ? current.studyDays.filter((item) => item !== day)
        : [...current.studyDays, day].sort((a, b) => a - b),
    }));
  };

  const submit = async () => {
    if (form.fromAyah > form.toAyah) {
      toast('نهاية النطاق قبل بدايته.', 'error');
      return;
    }
    if (form.studyDays.length === 0) {
      toast('اختر يومًا واحدًا على الأقل للدراسة.', 'error');
      return;
    }
    setBusy(true);
    try {
      await createTrack(
        {
          name: form.name,
          surah: form.surah,
          fromAyah: form.fromAyah,
          toAyah: form.toAyah,
          targetDate: form.targetDate || null,
          studyDays: form.studyDays,
        },
        qi,
      );
      toast('أُنشئ هدف الحفظ', 'success');
      setForm(defaultForm(qi));
      onCreated();
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تعذّر إنشاء الهدف', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="هدف حفظ جديد"
      description="حدّد المقطع والتاريخ المستهدف، وسنحسب وتيرة يومية واقعية."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            <Plus className="size-4" /> إنشاء الهدف
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="اسم الهدف" htmlFor="hifz-name" hint="مثال: حفظ سورة الملك">
          <Input
            id="hifz-name"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder={`حفظ ${surahMeta.name}`}
          />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="السورة" htmlFor="hifz-surah">
            <Select
              id="hifz-surah"
              value={form.surah}
              onChange={(event) => {
                const next = Number(event.target.value);
                const meta = qi.requireSurah(next);
                setForm({
                  ...form,
                  surah: next,
                  fromAyah: 1,
                  toAyah: Math.min(next === 1 ? 7 : 3, meta.ayahs),
                });
              }}
            >
              {qi.surahs.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="من" htmlFor="hifz-from">
            <Input
              id="hifz-from"
              type="number"
              min={1}
              max={surahMeta.ayahs}
              value={form.fromAyah}
              onChange={(event) => setForm({ ...form, fromAyah: Number(event.target.value) })}
            />
          </Field>
          <Field label="إلى" htmlFor="hifz-to">
            <Input
              id="hifz-to"
              type="number"
              min={1}
              max={surahMeta.ayahs}
              value={form.toAyah}
              onChange={(event) => setForm({ ...form, toAyah: Number(event.target.value) })}
            />
          </Field>
        </div>
        <Field
          label="التاريخ المستهدف"
          htmlFor="hifz-target"
          hint="اتركه فارغًا لوتيرة مرنة (٣٠ يومًا)"
        >
          <Input
            id="hifz-target"
            type="date"
            value={form.targetDate}
            min={todayKey()}
            onChange={(event) => setForm({ ...form, targetDate: event.target.value })}
          />
        </Field>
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
                    'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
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
        <div className="rounded-xl bg-canvas p-3 text-xs leading-6 text-muted">
          المقطع: <strong className="text-ink">{toArabicDigits(remaining)} آية</strong> · الوتيرة
          المقترحة: <strong className="text-ink">{toArabicDigits(suggested)} آية/يوم دراسة</strong>
        </div>
      </div>
    </Modal>
  );
}

function TrackCard({
  track,
  qi,
  memorized,
}: {
  track: HifzTrackRecord;
  qi: ReturnType<typeof useQuran>;
  memorized: ReadonlyArray<{ surah: number; ayah: number }>;
}) {
  const [busy, setBusy] = useState(false);
  const progress = trackProgress(track, memorized);
  const next = nextUnmemorizedAyah(track, memorized);
  const days = targetDateDistance(track.targetDate);
  const ayahs = trackAyahs(track);
  const memorizedSet = new Set(
    memorized.filter((item) => item.surah === track.surah).map((item) => item.ayah),
  );

  const markNext = async () => {
    if (!next) return;
    setBusy(true);
    try {
      await markManualMemorized(track.surah, next, track.id);
      toast(`عُلّمت الآية ${toArabicDigits(next)} محفوظة`, 'success');
    } catch {
      toast('تعذّر تحديث الحفظ', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate font-semibold text-ink">{track.name}</h3>
            {progress.percent >= 100 ? (
              <Badge tone="success">مكتمل</Badge>
            ) : (
              <Badge tone="brand">{toArabicDigits(progress.percent)}٪</Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {qi.getSurahName(track.surah)} · {toArabicDigits(track.fromAyah)}–
            {toArabicDigits(track.toAyah)} · {toArabicDigits(track.dailyAyahs)} آية/يوم
          </p>
        </div>
        <div className="flex items-center gap-1">
          {track.status === 'completed' ? (
            <button
              type="button"
              onClick={() => void updateTrack(track.id, { status: 'active' })}
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
              aria-label="إعادة تنشيط الهدف"
            >
              <RotateCcw className="size-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`حذف هدف «${track.name}» وكل سجلات إتمامه؟`)) return;
              await deleteTrack(track.id);
              toast('حُذف الهدف', 'info');
            }}
            className="grid size-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
            aria-label="حذف الهدف"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>

      <div className="space-y-3 p-4">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="text-muted">
              {toArabicDigits(progress.memorized)} من {toArabicDigits(progress.total)} آية
            </span>
            <span className="tabular-nums text-muted">
              متبقٍ {toArabicDigits(progress.remaining)}
            </span>
          </div>
          <Progress value={progress.percent} tone={progress.percent >= 100 ? 'success' : 'brand'} />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge tone={days !== null && days < 0 ? 'danger' : 'gold'}>
            <CalendarDays className="size-3.5" />
            {track.targetDate ? formatTargetDate(track.targetDate) : 'مرن'}
          </Badge>
          {days !== null ? (
            <Badge tone={days < 0 ? 'danger' : 'neutral'}>
              {days < 0
                ? `تأخر ${toArabicDigits(Math.abs(days))} يوم`
                : days === 0
                  ? 'اليوم المستهدف'
                  : `متبقٍ ${toArabicDigits(days)} يوم`}
            </Badge>
          ) : null}
          <Badge tone="neutral">
            <Target className="size-3.5" /> {toArabicDigits(progress.percent)}٪
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          {next ? (
            <>
              <Link
                to={`/read/surah/${track.surah}?ayah=${next}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-medium text-white"
              >
                {qi.getSurahName(track.surah)} · آية {toArabicDigits(next)}
                <ChevronLeft className="size-3.5" />
              </Link>
              <Link
                to={`/test?surah=${track.surah}&from=${next}&to=${Math.min(track.toAyah, next + 2)}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs font-medium text-ink"
              >
                اختبر هذا المقطع
              </Link>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void markNext()}
                loading={busy}
                className="h-9 text-xs"
              >
                <CheckCircle2 className="size-3.5" /> علّمها محفوظة
              </Button>
            </>
          ) : (
            <Badge tone="success">
              <CheckCircle2 className="size-3.5" /> أُتمّ المقطع بالكامل
            </Badge>
          )}
        </div>

        <details className="rounded-lg border border-line">
          <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-ink-soft">
            خريطة الآيات ({toArabicDigits(ayahs.length)})
          </summary>
          <div className="flex flex-wrap gap-1 p-2">
            {ayahs.map((ayah) => {
              const done = memorizedSet.has(ayah);
              return (
                <Link
                  key={ayah}
                  to={`/read/surah/${track.surah}?ayah=${ayah}`}
                  className={cn(
                    'grid size-7 place-items-center rounded-md text-[0.65rem] font-medium tabular-nums',
                    done ? 'bg-success-soft text-success' : 'bg-canvas text-muted hover:text-ink',
                  )}
                  title={done ? 'محفوظة' : 'غير محفوظة'}
                >
                  {toArabicDigits(ayah)}
                </Link>
              );
            })}
          </div>
        </details>
      </div>
    </Card>
  );
}

export default function HifzPage() {
  const qi = useQuran();
  const [createOpen, setCreateOpen] = useState(false);

  const data = useLiveQuery(async () => {
    const [tracks, memorized] = await Promise.all([listTracks(), listMemorized()]);
    return { tracks, memorized };
  }, []);

  const activeTracks = data?.tracks.filter((track) => track.status === 'active') ?? [];
  const completedTracks = data?.tracks.filter((track) => track.status === 'completed') ?? [];
  const totalMemorized = data?.memorized.length ?? 0;

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="خطة الحفظ"
        title="أهداف الحفظ الشخصية"
        description="حدّد مقاطع للحفظ وتابع تقدّمك يومًا بيوم. تُحدَّث الآيات المحفوظة تلقائيًا من الاختبارات والخطط."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" /> هدف جديد
          </Button>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-muted">أهداف نشطة</p>
          <p className="mt-1 text-2xl font-bold text-ink">{toArabicDigits(activeTracks.length)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted">أهداف مكتملة</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {toArabicDigits(completedTracks.length)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted">آيات محفوظة</p>
          <p className="mt-1 text-2xl font-bold text-ink">{toArabicDigits(totalMemorized)}</p>
        </Card>
      </div>

      {!data ? (
        <div className="flex justify-center py-10 text-muted">
          <LibraryBig className="size-6 animate-pulse" />
        </div>
      ) : data.tracks.length === 0 ? (
        <EmptyState
          icon={<BookMarked className="size-8" />}
          title="لا أهداف حفظ بعد"
          description="أنشئ هدفًا لعشر آيات أو سورة كاملة، وسنقترح وتيرة يومية تناسب وقتك."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" /> أنشئ أول هدف
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {activeTracks.length > 0 ? (
            <section>
              <h2 className="mb-2 text-sm font-semibold text-ink">قيد العمل</h2>
              <div className="grid gap-3 xl:grid-cols-2">
                {activeTracks.map((track) => (
                  <TrackCard key={track.id} track={track} qi={qi} memorized={data.memorized} />
                ))}
              </div>
            </section>
          ) : null}
          {completedTracks.length > 0 ? (
            <section>
              <h2 className="mb-2 text-sm font-semibold text-ink">مكتملة</h2>
              <div className="grid gap-3 xl:grid-cols-2">
                {completedTracks.map((track) => (
                  <TrackCard key={track.id} track={track} qi={qi} memorized={data.memorized} />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}

      <CreateTrackModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => undefined}
      />
    </div>
  );
}
