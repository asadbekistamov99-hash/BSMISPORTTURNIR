import { NextResponse } from 'next/server';
import { normalizeLogin } from '@/lib/admin-roles';
import { db } from '@/lib/db';
import { recordAttempt, tooManyAttempts } from '@/lib/rate-limit';
import {
  buildSessionCookieHeader,
  isAdminRequest,
  isSetupRequired,
  SERVICE_UNAVAILABLE_ERROR,
  signSessionToken,
  verifyAdminCredentials,
} from '@/lib/session';

export async function GET(request: Request) {
  try {
    const authenticated = await isAdminRequest(request);
    const setupRequired = await isSetupRequired();
    return NextResponse.json({ authenticated, setupRequired });
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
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

    const loginKey = normalizeLogin(login);
    if (await tooManyAttempts(request, 'ADMIN_LOGIN_FAILED', 10, 15, loginKey)) {
      return NextResponse.json(
        { error: 'Juda ko‘p noto‘g‘ri urinish. 15 daqiqadan keyin qayta urinib ko‘ring.' },
        { status: 429 },
      );
    }

    const verified = await verifyAdminCredentials(login, password);
    if (!verified.ok || !verified.login) {
      await recordAttempt(request, 'ADMIN_LOGIN_FAILED', loginKey);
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
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
}
