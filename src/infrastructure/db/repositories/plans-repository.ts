import { db } from '../db';
import type { PlanRecord, PlanTaskRecord } from '../records';

export async function listPlans(): Promise<PlanRecord[]> {
  return db.plans.orderBy('createdAt').reverse().toArray();
}

export async function getPlan(id: string): Promise<PlanRecord | undefined> {
  return db.plans.get(id);
}

export async function savePlan(plan: PlanRecord, tasks: PlanTaskRecord[]): Promise<void> {
  await db.transaction('rw', db.plans, db.planTasks, async () => {
    await db.plans.put(plan);
    await db.planTasks.bulkPut(tasks);
  });
}

export async function updatePlan(plan: PlanRecord): Promise<void> {
  await db.plans.put(plan);
}

export async function listPlanTasks(planId: string): Promise<PlanTaskRecord[]> {
  return db.planTasks.where('planId').equals(planId).sortBy('date');
}

export async function listAllTasks(): Promise<PlanTaskRecord[]> {
  return db.planTasks.toArray();
}

export async function listTasksByDate(date: string): Promise<PlanTaskRecord[]> {
  const tasks = await db.planTasks.where('date').equals(date).toArray();
  const rank = { new: 0, revision: 1 } as const;
  return tasks.sort(
    (a, b) =>
      rank[a.type] - rank[b.type] || a.planId.localeCompare(b.planId) || a.fromAyah - b.fromAyah,
  );
}

export async function listPendingTasksForPlan(planId: string): Promise<PlanTaskRecord[]> {
  return db.planTasks.where('[planId+status]').equals([planId, 'pending']).toArray();
}

export async function getTask(id: string): Promise<PlanTaskRecord | undefined> {
  return db.planTasks.get(id);
}

export async function updateTask(task: PlanTaskRecord): Promise<void> {
  await db.planTasks.put(task);
}

export async function deletePlanCascade(planId: string): Promise<void> {
  await db.transaction('rw', db.plans, db.planTasks, async () => {
    await db.plans.delete(planId);
    await db.planTasks.where('planId').equals(planId).delete();
  });
}

export async function countPendingTasksForDate(date: string): Promise<number> {
  return db.planTasks
    .where('date')
    .equals(date)
    .filter((task) => task.status === 'pending')
    .count();
}
