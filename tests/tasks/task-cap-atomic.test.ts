import { createTaskForUserWithinLimit } from '@adapters/tasks';
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '@/db/schema';

interface CapturedQuery { query: string, params: unknown[] }

const batches: CapturedQuery[][] = [];
let insertedRows: Record<string, unknown>[] = [];

const fakeClient = Object.assign(
  (query: string, params: unknown[]) => ({ parameterizedQuery: { query, params } }),
  {
    transaction: async (queries: { parameterizedQuery: CapturedQuery }[]) => {
      batches.push(queries.map(item => item.parameterizedQuery));
      return queries.map((_item, index) => ({
        rows: index === 1 ? insertedRows : [],
        fields: [],
        rowCount: index === 1 ? insertedRows.length : 0,
      }));
    },
  },
);

void mock.module('@/db', () => ({
  tasks: schema.tasks,
  db: drizzle(fakeClient as never, { schema }),
}));

const input = {
  userId: '11111111-1111-4111-8111-111111111111',
  title: 'Write tests',
  description: 'details',
  priority: 'high' as const,
  status: 'backlog' as const,
  maxTasks: 30,
};

beforeEach(() => {
  batches.length = 0;
  insertedRows = [];
});

describe('createTaskForUserWithinLimit', () => {
  it('sends one batch: a per-user advisory transaction lock, then a conditional insert', async () => {
    insertedRows = [{ id: 'task-1', user_id: input.userId, title: input.title }];

    await createTaskForUserWithinLimit(input);

    expect(batches).toHaveLength(1);
    const [lock, insert] = batches[0] ?? [];
    expect(lock?.query).toContain('pg_advisory_xact_lock');
    expect(lock?.params).toContain(`task-cap:${input.userId}`);
    expect(insert?.query).toContain('insert into "tasks"');
    expect(insert?.query).toContain('count(*)');
    expect(insert?.query).toContain('"user_id" = ');
    expect(insert?.params).toContain(input.userId);
    expect(insert?.params).toContain(input.maxTasks);
    expect(insert?.query).toContain('returning');
  });

  it('returns null when the conditional insert wrote no row because the cap was reached', async () => {
    insertedRows = [];

    const created = await createTaskForUserWithinLimit(input);

    expect(created).toBeNull();
  });
});
