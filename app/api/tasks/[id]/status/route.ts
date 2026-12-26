import type { NextRequest } from 'next/server';
import { getAuthUserId } from '@features/identity';
import { moveUserTaskStatus } from '@features/tasks';
import { readJsonBody } from '@platform/json-body';
import { NextResponse } from 'next/server';

type Params = Promise<{ id: string }>;

export async function PATCH(request: NextRequest, { params }: { params: Params }) {
  try {
    const userId = await getAuthUserId(request);
    const { id } = await params;

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) {
      return parsedBody.response;
    }
    const body = parsedBody.body;
    const result = await moveUserTaskStatus({ userId, taskId: id, body });

    if (!result.ok) {
      return NextResponse.json(result.payload, { status: result.status });
    }

    return NextResponse.json(result.task);
  }
  catch (error) {
    console.error('Update task status error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
