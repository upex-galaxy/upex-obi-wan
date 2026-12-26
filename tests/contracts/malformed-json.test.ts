import * as identity from '@features/identity';
import * as tasks from '@features/tasks';
import { afterAll, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as register } from '@/app/api/auth/register/route';
import { PUT as updateTask } from '@/app/api/tasks/[id]/route';
import { PATCH as moveTask } from '@/app/api/tasks/[id]/status/route';
import { POST as createTask } from '@/app/api/tasks/route';

let authenticatedUserId: string | null = 'user-a';
const serviceCalls: string[] = [];

const spies = [
  spyOn(identity, 'getAuthUserId').mockImplementation(async () => authenticatedUserId),
  spyOn(identity, 'authenticateForToken').mockImplementation(async () => {
    serviceCalls.push('login');
    return { ok: false, status: 401, error: 'Invalid credentials' } as never;
  }),
  spyOn(identity, 'registerAccount').mockImplementation(async () => {
    serviceCalls.push('register');
    return { ok: false, status: 400, error: 'Validation failed' } as never;
  }),
  spyOn(tasks, 'createUserTask').mockImplementation(async () => {
    serviceCalls.push('create');
    return { ok: false, status: 400, payload: { error: 'Validation failed' } };
  }),
  spyOn(tasks, 'updateUserTask').mockImplementation(async () => {
    serviceCalls.push('update');
    return { ok: false, status: 400, payload: { error: 'Validation failed' } } as never;
  }),
  spyOn(tasks, 'moveUserTaskStatus').mockImplementation(async () => {
    serviceCalls.push('move');
    return { ok: false, status: 400, payload: { error: 'Validation failed' } };
  }),
];

afterAll(() => {
  for (const spy of spies) {
    spy.mockRestore();
  }
});

const idParams = { params: Promise.resolve({ id: 'task-1' }) };
let requestCounter = 0;

function jsonRequest(method: string, body: string, path: string) {
  requestCounter += 1;
  return new NextRequest(`http://localhost${path}`, {
    method,
    body,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${requestCounter}` },
  });
}

const endpoints: [string, string, (body: string) => Promise<Response>][] = [
  ['POST /api/auth/login', 'login', async body => login(jsonRequest('POST', body, '/api/auth/login'))],
  ['POST /api/auth/register', 'register', async body => register(jsonRequest('POST', body, '/api/auth/register'))],
  ['POST /api/tasks', 'create', async body => createTask(jsonRequest('POST', body, '/api/tasks'))],
  ['PUT /api/tasks/{id}', 'update', async body => updateTask(jsonRequest('PUT', body, '/api/tasks/task-1'), idParams)],
  ['PATCH /api/tasks/{id}/status', 'move', async body => moveTask(jsonRequest('PATCH', body, '/api/tasks/task-1/status'), idParams)],
];

beforeEach(() => {
  authenticatedUserId = 'user-a';
  serviceCalls.length = 0;
});

describe('malformed JSON body answers 400, never 500', () => {
  it.each(endpoints)('%s', async (_name, service, call) => {
    for (const body of ['{"email": ', 'not json', '']) {
      const response = await call(body);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'Invalid JSON body' });
    }
    expect(serviceCalls).not.toContain(service);
  });

  it.each(endpoints)('%s still reaches the service with valid JSON', async (_name, service, call) => {
    const response = await call('{}');

    expect(response.status).not.toBe(500);
    expect(serviceCalls).toContain(service);
  });

  it('keeps 401 ahead of 400 on task routes', async () => {
    authenticatedUserId = null;

    const response = await createTask(jsonRequest('POST', '{bad', '/api/tasks'));

    expect(response.status).toBe(401);
  });
});
