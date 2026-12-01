import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';

export function apiError(code: string, message: string, status: number, details?: unknown) {
  return NextResponse.json({ success: false, error: { code, message, requestId: randomUUID(), ...(details ? { details } : {}) } }, { status });
}
