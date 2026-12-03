import { NextResponse } from 'next/server';
import { buildClearSessionCookieHeader } from '@/lib/session';

export function POST(request: Request) {
  const response = NextResponse.json({ ok: true });
  response.headers.set('Set-Cookie', buildClearSessionCookieHeader(request));
  return response;
}
