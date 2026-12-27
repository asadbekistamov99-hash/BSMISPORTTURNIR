import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  buildSessionCookieHeader,
  isAdminRequest,
  isSetupRequired,
  signSessionToken,
  verifyAdminCredentials,
} from '@/lib/session';

export async function GET(request: Request) {
  const authenticated = await isAdminRequest(request);
  const setupRequired = await isSetupRequired();
  return NextResponse.json({ authenticated, setupRequired });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const login = typeof body?.login === 'string' ? body.login : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!login.trim() || !password) {
      return NextResponse.json({ error: 'Login va parolni kiriting' }, { status: 400 });
    }

    if (await isSetupRequired()) {
      return NextResponse.json(
        { error: 'Avval birinchi admin hisobini yarating', setupRequired: true },
        { status: 409 },
      );
    }

    const verified = await verifyAdminCredentials(login, password);
    if (!verified.ok || !verified.login) {
      return NextResponse.json({ error: verified.error || 'Login yoki parol noto‘g‘ri' }, { status: 401 });
    }

    const token = await signSessionToken(verified.login);
    try {
      await db.auditLog.create({
        data: {
          action: 'ADMIN_LOGIN',
          entityType: 'Auth',
          entityId: verified.login,
          metadata: {
            actorLogin: verified.login,
            actorRole: verified.role || 'SUPER_ADMIN',
            fullName: verified.fullName || verified.login,
          },
        },
      });
    } catch {
      // Ignore audit log failures
    }

    const response = NextResponse.json({
      ok: true,
      redirect: '/admin',
      role: verified.role || 'SUPER_ADMIN',
      fullName: verified.fullName || verified.login,
    });
    response.headers.set('Set-Cookie', buildSessionCookieHeader(request, token));
    return response;
  } catch {
    return NextResponse.json({ error: 'Kirishda xatolik yuz berdi' }, { status: 400 });
  }
}
