import type { NextRequest } from 'next/server';
import { registerAccount } from '@features/identity';
import { readJsonBody } from '@platform/json-body';
import { checkAuthRateLimit, getClientRateKey } from '@platform/rate-limit';
import { NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const rate = checkAuthRateLimit({
      key: getClientRateKey(request, 'auth-register'),
      limit: 20,
      windowMs: 60_000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many registration requests. Please wait and try again.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
      );
    }

    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) {
      return parsedBody.response;
    }
    const body = parsedBody.body;
    const result = await registerAccount(body);
    if (!result.ok) {
      return NextResponse.json(
        result.details ? { error: result.error, details: result.details } : { error: result.error },
        { status: result.status },
      );
    }

    return NextResponse.json(
      { message: result.message, user: result.user },
      { status: result.status },
    );
  }
  catch (error) {
    console.error('Registration error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
