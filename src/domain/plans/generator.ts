/**
 * Deterministic memorization plan generator.
 *
 * Works entirely on global ayah indices (0-based, mushaf order) so a plan can
 * cross surah boundaries without special cases. Dates are local YYYY-MM-DD keys.
 */
import { addDaysToKey, parseDateKey, weekdayOf } from '@/lib/date';

export type PlanTaskType = 'new' | 'revision';

export interface GeneratedTask {
  date: string;
  type: PlanTaskType;
  fromIndex: number;
  toIndex: number;
  sourceDate: string | null;
}

export interface GeneratedPlanDay {
  date: string;
  tasks: GeneratedTask[];
}

export interface GeneratePlanInput {
  startIndex: number;
  endIndex: number;
  startDate: string;
  studyDays: readonly number[];
  /** Calendar days allowed for the plan. Ignored when `newPerDay` is set. */
  durationDays?: number;
  /** Override the daily new portion; the plan then runs until the range is covered. */
  newPerDay?: number;
  revisionOffsets?: readonly number[];
}

export interface GeneratedPlan {
  days: GeneratedPlanDay[];
  totalAyahs: number;
  newPerDay: number;
  studyDayCount: number;
  startDate: string;
  endDate: string;
  revisionOffsets: readonly number[];
}

export const DEFAULT_REVISION_OFFSETS = [1, 3, 7] as const;

function normalizeStudyDays(studyDays: readonly number[]): number[] {
  const unique = Array.from(new Set(studyDays.map((day) => Math.trunc(day))));
  const valid = unique.filter((day) => day >= 0 && day <= 6).sort((a, b) => a - b);
  if (valid.length === 0) throw new Error('اختر يومًا واحدًا على الأقل للدراسة.');
  return valid;
}

function assertDateKey(key: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(parseDateKey(key).getTime())) {
    throw new Error('تاريخ البداية غير صالح.');
  }
}

export function generatePlan(input: GeneratePlanInput): GeneratedPlan {
  const { startIndex, endIndex, startDate } = input;
  assertDateKey(startDate);

  if (!Number.isInteger(startIndex) || !Number.isInteger(endIndex)) {
    throw new Error('نطاق الآيات غير صالح.');
  }
  if (startIndex < 0 || endIndex < startIndex) {
    throw new Error('نطاق الآيات غير صالح.');
  }

  const totalAyahs = endIndex - startIndex + 1;
  const studyDays = normalizeStudyDays(input.studyDays);
  const revisionOffsets = Array.from(input.revisionOffsets ?? DEFAULT_REVISION_OFFSETS)
    .filter((offset) => Number.isInteger(offset) && offset > 0)
    .sort((a, b) => a - b);

  const maxDays = 3700;
  const eligibleDates: string[] = [];
  const collect = (count: number | null) => {
    let cursor = startDate;
    for (
      let scanned = 0;
      scanned < maxDays && (count === null || eligibleDates.length < count);
      scanned += 1
    ) {
      if (studyDays.includes(weekdayOf(cursor))) eligibleDates.push(cursor);
      cursor = addDaysToKey(cursor, 1);
    }
  };

  if (input.newPerDay !== undefined) {
    if (!Number.isInteger(input.newPerDay) || input.newPerDay < 1) {
      throw new Error('عدد الآيات اليومي غير صالح.');
    }
    const neededStudyDays = Math.ceil(totalAyahs / input.newPerDay);
    collect(neededStudyDays);
    if (eligibleDates.length < neededStudyDays) {
      throw new Error('تعذّر إنشاء خطة ضمن الحد الأقصى للمدة.');
    }
  } else {
    const durationDays = input.durationDays ?? 30;
    if (!Number.isInteger(durationDays) || durationDays < 1) {
      throw new Error('مدة الخطة غير صالحة.');
    }
    let cursor = startDate;
    for (let day = 0; day < durationDays; day += 1) {
      if (studyDays.includes(weekdayOf(cursor))) eligibleDates.push(cursor);
      cursor = addDaysToKey(cursor, 1);
    }
    if (eligibleDates.length === 0) {
      throw new Error('لا يوجد يوم دراسة ضمن المدة المحددة.');
    }
  }

  const newPerDay = input.newPerDay ?? Math.ceil(totalAyahs / eligibleDates.length);
  const portions: Array<{ date: string; fromIndex: number; toIndex: number }> = [];
  let cursorIndex = startIndex;
  for (const date of eligibleDates) {
    if (cursorIndex > endIndex) break;
    const toIndex = Math.min(endIndex, cursorIndex + newPerDay - 1);
    portions.push({ date, fromIndex: cursorIndex, toIndex });
    cursorIndex = toIndex + 1;
  }
  if (portions.length === 0) throw new Error('لم يتم إنشاء أي مهمة للخطة.');

  const days = new Map<string, GeneratedPlanDay>();
  const getDay = (date: string): GeneratedPlanDay => {
    const existing = days.get(date);
    if (existing) return existing;
    const created: GeneratedPlanDay = { date, tasks: [] };
    days.set(date, created);
    return created;
  };

  portions.forEach((portion, index) => {
    getDay(portion.date).tasks.push({
      date: portion.date,
      type: 'new',
      fromIndex: portion.fromIndex,
      toIndex: portion.toIndex,
      sourceDate: null,
    });

    for (const offset of revisionOffsets) {
      const source = portions[index - offset];
      if (!source) continue;
      getDay(portion.date).tasks.push({
        date: portion.date,
        type: 'revision',
        fromIndex: source.fromIndex,
        toIndex: source.toIndex,
        sourceDate: source.date,
      });
    }
  });

  const orderedDays = Array.from(days.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => ({
      ...day,
      tasks: day.tasks.slice().sort((a, b) => {
        if (a.type !== b.type) return a.type === 'new' ? -1 : 1;
        return a.fromIndex - b.fromIndex;
      }),
    }));

  return {
    days: orderedDays,
    totalAyahs,
    newPerDay,
    studyDayCount: portions.length,
    startDate,
    endDate: orderedDays[orderedDays.length - 1]?.date ?? startDate,
    revisionOffsets,
  };
}

/** The first pending task date for a plan, used by dashboard and plan detail. */
export function firstTaskDate(days: readonly GeneratedPlanDay[], fromDate: string): string | null {
  return days.find((day) => day.date >= fromDate)?.date ?? null;
}
