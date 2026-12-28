import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  buildSessionCookieHeader,
  claimInitialAdmin,
  hasSameOriginOrRequestedWith,
  SERVICE_UNAVAILABLE_ERROR,
  signSessionToken,
} from '@/lib/session';

export async function POST(request: Request) {
  if (!hasSameOriginOrRequestedWith(request)) {
    return NextResponse.json({ error: 'CSRF himoyasi: ruxsatsiz so‘rov' }, { status: 403 });
  }
  try {
    const body = await request.json().catch(() => null);
    const login = typeof body?.login === 'string' ? body.login : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    const result = await claimInitialAdmin(login, password);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 403 });
    }

    const cleanLogin = login.trim();
    const token = await signSessionToken(cleanLogin);
    try {
      await db.auditLog.create({
        data: {
          action: 'ADMIN_SETUP',
          entityType: 'Auth',
          entityId: cleanLogin,
          metadata: {
            actorLogin: cleanLogin,
            actorRole: 'SUPER_ADMIN',
            login: cleanLogin,
          },
        },
      });
    } catch {
      // Ignore audit log failures
    }

    const response = NextResponse.json({ ok: true, redirect: '/admin' }, { status: 201 });
    response.headers.set('Set-Cookie', buildSessionCookieHeader(request, token));
    return response;
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
}
