import type { TaskDto, TaskPriority, TaskStatus } from '@platform/contracts/tasks';
import { and, count, desc, eq, sql } from 'drizzle-orm';
import { db, tasks } from '@/db';

export interface CreateTaskRecordInput {
  userId: string
  title: string
  description?: string
  priority: TaskPriority
  status: TaskStatus
  position: number
}

export interface UpdateTaskRecordInput {
  userId: string
  taskId: string
  data: {
    title?: string
    description?: string
    priority?: TaskPriority
    status?: TaskStatus
    position?: number
  }
}

export async function listTasksByUser(userId: string): Promise<TaskDto[]> {
  return db
    .select()
    .from(tasks)
    .where(eq(tasks.userId, userId))
    .orderBy(desc(tasks.createdAt));
}

export async function countTasksByUser(userId: string): Promise<number> {
  const result = await db
    .select({ count: count() })
    .from(tasks)
    .where(eq(tasks.userId, userId));

  return result[0]?.count ?? 0;
}

export async function findTaskByIdForUser(params: { userId: string, taskId: string }): Promise<TaskDto | null> {
  const task = await db.query.tasks.findFirst({
    where: and(eq(tasks.id, params.taskId), eq(tasks.userId, params.userId)),
  });
  return task ?? null;
}

export async function getNextTaskPositionForUser(params: { userId: string, status: TaskStatus }): Promise<number> {
  const userTasks = await db
    .select()
    .from(tasks)
    .where(eq(tasks.userId, params.userId));

  const columnTasks = userTasks.filter(task => task.status === params.status);
  const maxPosition = Math.max(0, ...columnTasks.map(task => task.position ?? 0));
  return maxPosition + 1;
}

export interface CreateTaskWithinLimitInput extends Omit<CreateTaskRecordInput, 'position'> {
  maxTasks: number
}

export async function createTaskForUserWithinLimit(input: CreateTaskWithinLimitInput): Promise<TaskDto | null> {
  const lock = db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`task-cap:${input.userId}`}, 0))`);
  const insert = db
    .insert(tasks)
    .select(sql`
      select
        gen_random_uuid(),
        ${input.userId}::uuid,
        ${input.title},
        ${input.description ?? null},
        ${input.status},
        ${input.priority},
        (select coalesce(max(${tasks.position}), 0) + 1 from ${tasks} where ${tasks.userId} = ${input.userId}::uuid and ${tasks.status} = ${input.status}),
        now(),
        now()
      where (select count(*) from ${tasks} where ${tasks.userId} = ${input.userId}::uuid) < ${input.maxTasks}
    `)
    .returning();

  const [, created] = await db.batch([lock, insert]);
  return created[0] ?? null;
}

export async function updateTaskForUser(input: UpdateTaskRecordInput): Promise<TaskDto | null> {
  const [updated] = await db
    .update(tasks)
    .set({
      ...input.data,
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.id, input.taskId), eq(tasks.userId, input.userId)))
    .returning();

  return updated ?? null;
}

export async function deleteTaskForUser(params: { userId: string, taskId: string }): Promise<boolean> {
  const deleted = await db
    .delete(tasks)
    .where(and(eq(tasks.id, params.taskId), eq(tasks.userId, params.userId)))
    .returning({ id: tasks.id });

  return deleted.length > 0;
}
