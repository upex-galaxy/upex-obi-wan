import type { SQL } from 'drizzle-orm';
import {
  createUserTask,
  deleteUserTask,
  getUserTask,
  listUserTasks,
  MAX_TASKS_PER_USER,
  moveUserTaskStatus,
  updateUserTask,
} from '@features/tasks';
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '@/db/schema';

const dialect = new PgDialect();
const owner = { userId: 'user-a', taskId: 'task-1' };
const conditions: SQL[] = [];
const inserted: Record<string, unknown>[] = [];
let storedCount = 0;
let capReachedDuringInsert = false;

function rows(condition: SQL, result: unknown[]) {
  conditions.push(condition);
  return Object.assign([...result], {
    orderBy: async () => result,
    returning: async () => result,
  });
}

void mock.module('@/db', () => ({
  tasks: schema.tasks,
  db: {
    select: (fields?: unknown) => ({
      from: () => ({
        where: (condition: SQL) => rows(condition, fields ? [{ count: storedCount }] : []),
      }),
    }),
    query: {
      tasks: {
        findFirst: async ({ where }: { where: SQL }) => {
          conditions.push(where);
          return { id: 'task-1' };
        },
      },
    },
    execute: () => ({ kind: 'lock' }),
    insert: () => ({
      select: (query: SQL) => ({ returning: () => ({ kind: 'insert', query }) }),
    }),
    batch: async (items: { kind: string, query?: SQL }[]) => {
      const insert = items.find(item => item.kind === 'insert');
      if (!insert?.query || capReachedDuringInsert) {
        return [[], []];
      }
      conditions.push(insert.query);
      const { params } = dialect.sqlToQuery(insert.query);
      const row = { userId: params.find(param => param === owner.userId) };
      inserted.push(row);
      return [[], [row]];
    },
    update: () => ({
      set: () => ({ where: (condition: SQL) => rows(condition, [{ id: 'task-1' }]) }),
    }),
    delete: () => ({ where: (condition: SQL) => rows(condition, [{ id: 'task-1' }]) }),
  },
}));

beforeEach(() => {
  conditions.length = 0;
  inserted.length = 0;
  storedCount = 0;
  capReachedDuringInsert = false;
});

describe('task queries are scoped to the signed-in user', () => {
  const operations: [string, () => Promise<unknown>][] = [
    ['list', async () => listUserTasks(owner.userId)],
    ['read', async () => getUserTask(owner)],
    ['update', async () => updateUserTask({ ...owner, body: { title: 'Renamed' } })],
    ['move', async () => moveUserTaskStatus({ ...owner, body: { status: 'done' } })],
    ['delete', async () => deleteUserTask(owner)],
    ['create', async () => createUserTask({ userId: owner.userId, body: { title: 'New' } })],
  ];

  it.each(operations)('%s filters every query by user id', async (_name, run) => {
    await run();

    expect(conditions.length).toBeGreaterThan(0);
    for (const condition of conditions) {
      const query = dialect.sqlToQuery(condition);
      expect(query.sql).toContain('"user_id" = ');
      expect(query.params).toContain(owner.userId);
    }
  });
});

describe('task limit per user', () => {
  it('is 30 tasks', () => {
    expect(MAX_TASKS_PER_USER).toBe(30);
  });

  it('creates the last task allowed', async () => {
    storedCount = MAX_TASKS_PER_USER - 1;

    const result = await createUserTask({ userId: owner.userId, body: { title: 'Last one' } });

    expect(result.status).toBe(201);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.userId).toBe(owner.userId);
  });

  it('rejects the next one with 429 and writes nothing', async () => {
    storedCount = MAX_TASKS_PER_USER;

    const result = await createUserTask({ userId: owner.userId, body: { title: 'One too many' } });

    expect(result).toMatchObject({
      ok: false,
      status: 429,
      payload: { currentCount: MAX_TASKS_PER_USER, maxAllowed: MAX_TASKS_PER_USER },
    });
    expect(inserted).toHaveLength(0);
  });

  it('rejects with 429 when the cap is reached between the check and the insert', async () => {
    storedCount = MAX_TASKS_PER_USER - 1;
    capReachedDuringInsert = true;

    const result = await createUserTask({ userId: owner.userId, body: { title: 'Lost the race' } });

    expect(result).toMatchObject({ ok: false, status: 429, payload: { maxAllowed: MAX_TASKS_PER_USER } });
    expect(inserted).toHaveLength(0);
  });
});
