import type { AyahRef } from '@/domain/types';
import type { QuranIndex } from '@/domain/quran';
import { addDaysToKey, parseDateKey, todayKey } from '@/lib/date';
import { newId } from '@/lib/id';
import type { PlanRecord, PlanTaskRecord } from '@/infrastructure/db/records';
import {
  deletePlanCascade,
  getPlan,
  getTask,
  listPendingTasksForPlan,
  listPlanTasks,
  savePlan,
  updatePlan,
  updateTask,
} from '@/infrastructure/db/repositories/plans-repository';
import { bumpActivity } from '@/infrastructure/db/repositories/activity-repository';
import { markAyahMemorized } from '@/infrastructure/db/repositories/hifz-repository';
import { ensureRevisionCard } from './revision-service';
import { generatePlan, type GeneratedPlan, type GeneratedTask } from '@/domain/plans/generator';

export interface PlanDraftInput {
  name: string;
  start: AyahRef;
  end: AyahRef;
  startDate: string;
  studyDays: number[];
  durationDays: number;
  newPerDay?: number | null;
}

export interface PlanTaskDraft {
  date: string;
  type: 'new' | 'revision';
  surah: number;
  fromAyah: number;
  toAyah: number;
  sourceDate: string | null;
}

export interface PlanPreview {
  generated: GeneratedPlan;
  days: Array<{ date: string; tasks: PlanTaskDraft[] }>;
  taskCount: number;
  newTaskCount: number;
  revisionTaskCount: number;
}

function splitRange(
  qi: QuranIndex,
  fromIndex: number,
  toIndex: number,
): Array<{ surah: number; fromAyah: number; toAyah: number }> {
  const segments: Array<{ surah: number; fromAyah: number; toAyah: number }> = [];
  let cursor = fromIndex;
  while (cursor <= toIndex) {
    const ayah = qi.getAyahAtGlobal(cursor);
    if (!ayah) throw new Error('نطاق الخطة خارج بيانات المصحف.');
    const surahMeta = qi.requireSurah(ayah.s);
    const surahEndIndex = qi.getGlobalIndex(ayah.s, surahMeta.ayahs);
    const endIndex = Math.min(toIndex, surahEndIndex);
    const endAyah = qi.getAyahAtGlobal(endIndex);
    if (!endAyah) throw new Error('نطاق الخطة خارج بيانات المصحف.');
    segments.push({ surah: ayah.s, fromAyah: ayah.a, toAyah: endAyah.a });
    cursor = endIndex + 1;
  }
  return segments;
}

function mapTask(qi: QuranIndex, task: GeneratedTask): PlanTaskDraft[] {
  return splitRange(qi, task.fromIndex, task.toIndex).map((segment) => ({
    date: task.date,
    type: task.type,
    surah: segment.surah,
    fromAyah: segment.fromAyah,
    toAyah: segment.toAyah,
    sourceDate: task.sourceDate,
  }));
}

export function previewPlan(input: PlanDraftInput, qi: QuranIndex): PlanPreview {
  if (input.start.surah > input.end.surah) {
    throw new Error('نهاية النطاق قبل بدايته.');
  }
  if (input.start.surah === input.end.surah && input.start.ayah > input.end.ayah) {
    throw new Error('نهاية النطاق قبل بدايته.');
  }
  const startIndex = qi.getGlobalIndex(input.start.surah, input.start.ayah);
  const endIndex = qi.getGlobalIndex(input.end.surah, input.end.ayah);
  const generated = generatePlan({
    startIndex,
    endIndex,
    startDate: input.startDate,
    studyDays: input.studyDays,
    durationDays: input.durationDays,
    ...(input.newPerDay ? { newPerDay: input.newPerDay } : {}),
  });

  const days = generated.days.map((day) => ({
    date: day.date,
    tasks: day.tasks.flatMap((task) => mapTask(qi, task)),
  }));
  const taskCount = days.reduce((sum, day) => sum + day.tasks.length, 0);
  const newTaskCount = days.reduce(
    (sum, day) => sum + day.tasks.filter((task) => task.type === 'new').length,
    0,
  );

  return {
    generated,
    days,
    taskCount,
    newTaskCount,
    revisionTaskCount: taskCount - newTaskCount,
  };
}

export async function createPlan(input: PlanDraftInput, qi: QuranIndex): Promise<PlanRecord> {
  const preview = previewPlan(input, qi);
  const planId = newId();
  const now = new Date().toISOString();
  const plan: PlanRecord = {
    id: planId,
    name:
      input.name.trim() ||
      qi.getPassageLabel({
        surah: input.start.surah,
        fromAyah: input.start.ayah,
        toAyah: input.end.surah === input.start.surah ? input.end.ayah : input.start.ayah,
      }),
    startSurah: input.start.surah,
    startAyah: input.start.ayah,
    endSurah: input.end.surah,
    endAyah: input.end.ayah,
    startDate: input.startDate,
    studyDays: Array.from(new Set(input.studyDays)).sort((a, b) => a - b),
    newPerDay: preview.generated.newPerDay,
    totalAyahs: preview.generated.totalAyahs,
    createdAt: now,
    status: 'active',
  };

  const tasks: PlanTaskRecord[] = preview.days.flatMap((day) =>
    day.tasks.map((task) => ({
      id: `${planId}:${task.date}:${task.type}:${task.surah}:${task.fromAyah}`,
      planId,
      date: task.date,
      type: task.type,
      surah: task.surah,
      fromAyah: task.fromAyah,
      toAyah: task.toAyah,
      sourceDate: task.sourceDate,
      status: 'pending',
      completedAt: null,
    })),
  );

  await savePlan(plan, tasks);
  return plan;
}

export async function completeTask(
  taskId: string,
  qi: QuranIndex,
  now = new Date(),
): Promise<{ task: PlanTaskRecord; planCompleted: boolean } | null> {
  const task = await getTask(taskId);
  if (!task) return null;
  if (task.status === 'completed') {
    const plan = await getPlan(task.planId);
    return { task, planCompleted: plan?.status === 'completed' };
  }

  const completedAt = now.toISOString();
  const updated: PlanTaskRecord = { ...task, status: 'completed', completedAt };
  await updateTask(updated);

  const ayahs = qi.getPassage({
    surah: task.surah,
    fromAyah: task.fromAyah,
    toAyah: task.toAyah,
  });

  if (task.type === 'new') {
    for (const ayah of ayahs) {
      await markAyahMemorized({
        id: `${ayah.s}:${ayah.a}`,
        surah: ayah.s,
        ayah: ayah.a,
        trackId: null,
        source: 'plan',
        memorizedAt: completedAt,
      });
    }
    await ensureRevisionCard({
      surah: task.surah,
      fromAyah: task.fromAyah,
      toAyah: task.toAyah,
      source: 'plan',
      sourceId: task.id,
      dueAt: initialDueForPlan(now),
    });
  }

  await bumpActivity(todayKey(now), { studyCount: 1 });

  const pending = await listPendingTasksForPlan(task.planId);
  const plan = await getPlan(task.planId);
  let planCompleted = false;
  if (plan && pending.length === 0) {
    planCompleted = true;
    await updatePlan({ ...plan, status: 'completed' });
  }
  return { task: updated, planCompleted };
}

function initialDueForPlan(now: Date): string {
  const date = parseDateKey(addDaysToKey(todayKey(now), 1));
  date.setHours(0, 0, 0, 0);
  return date.toISOString();
}

export async function removePlan(planId: string): Promise<void> {
  await deletePlanCascade(planId);
}

export async function listTasks(planId: string): Promise<PlanTaskRecord[]> {
  return listPlanTasks(planId);
}
