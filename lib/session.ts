import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { db } from './db';

import {
  canAccessSport,
  DEFAULT_ROLE_PERMISSIONS,
  findAdminStaffByLogin,
  hasPermission,
  MIN_PASSWORD_LENGTH,
  normalizeLogin,
  recordStaffLogin,
  verifyStaffPasswordHash,
  type AdminActor,
  type AdminPermissionKey,
  type AdminRole,
} from './admin-team';

export const ADMIN_SESSION_COOKIE = 'bsmi_admin_session';

export const SERVICE_UNAVAILABLE_ERROR = 'Hozir ma’lumotlar bazasi javob bermayapti. Birozdan keyin urinib ko‘ring.';

type ClaimedAdmin = {
  login: string;
  passwordHash: string;
};

const globalForAuth = globalThis as unknown as {
  bsmiAuthSecret?: string;
  bsmiClaimedAdmin?: ClaimedAdmin;
};

export function getAuthSecret(): string {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  if (!globalForAuth.bsmiAuthSecret) {
    globalForAuth.bsmiAuthSecret = randomBytes(32).toString('hex');
  }
  return globalForAuth.bsmiAuthSecret;
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hex] = parts;
  if (!salt || !hex) return false;
  try {
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(hex, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safeEqualText(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

export function hasEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_LOGIN && process.env.ADMIN_PASSWORD);
}

export async function getPrimaryAdminLogin(): Promise<string | null> {
  if (hasEnvAdminConfigured()) return process.env.ADMIN_LOGIN!.trim();
  const claimed = await getClaimedAdmin();
  return claimed?.login ?? null;
}

export async function getClaimedAdmin(): Promise<ClaimedAdmin | null> {
  if (hasEnvAdminConfigured()) return null;
  if (globalForAuth.bsmiClaimedAdmin) return globalForAuth.bsmiClaimedAdmin;
  // A database error must not look like "no admin yet": that would open first-admin setup to anyone.
  const user = await db.user.findFirst({ where: { role: 'SUPER_ADMIN' }, orderBy: { createdAt: 'asc' } });
  if (!user?.email || !user.passwordHash) return null;
  globalForAuth.bsmiClaimedAdmin = { login: user.email, passwordHash: user.passwordHash };
  return globalForAuth.bsmiClaimedAdmin;
}

export async function isSetupRequired(): Promise<boolean> {
  if (hasEnvAdminConfigured()) return false;
  const claimed = await getClaimedAdmin();
  return !claimed;
}

export async function claimInitialAdmin(login: string, password: string): Promise<{ ok: boolean; error?: string }> {
  if (hasEnvAdminConfigured()) {
    return { ok: false, error: 'Admin allaqachon muhit o‘zgaruvchilari orqali sozlangan' };
  }
  if (await getClaimedAdmin()) {
    return { ok: false, error: 'Admin hisobi allaqachon yaratilgan' };
  }
  const cleanLogin = login.trim();
  if (cleanLogin.length < 3 || password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: 'Login kamida 3 ta, parol kamida 10 ta belgidan iborat bo‘lishi kerak' };
  }
  const passwordHash = hashPassword(password);
  await db.user.create({
    data: {
      email: cleanLogin,
      name: 'BSMI Bosh Admin',
      passwordHash,
      role: 'SUPER_ADMIN',
    },
  });
  globalForAuth.bsmiClaimedAdmin = { login: cleanLogin, passwordHash };
  return { ok: true };
}

export async function verifyAdminCredentials(
  login: string,
  password: string,
): Promise<{ ok: boolean; login?: string; role?: AdminRole; fullName?: string; error?: string }> {
  const cleanLogin = login.trim();
  const envLogin = process.env.ADMIN_LOGIN;
  const envPassword = process.env.ADMIN_PASSWORD;

  if (envLogin && envPassword && safeEqualText(normalizeLogin(cleanLogin), normalizeLogin(envLogin))) {
    if (safeEqualText(password, envPassword)) {
      return { ok: true, login: envLogin, role: 'SUPER_ADMIN', fullName: 'Bosh admin' };
    }
    return { ok: false, error: 'Login yoki parol noto‘g‘ri' };
  }

  const claimed = await getClaimedAdmin();
  if (claimed && safeEqualText(normalizeLogin(cleanLogin), normalizeLogin(claimed.login))) {
    if (verifyPasswordHash(password, claimed.passwordHash)) {
      return { ok: true, login: claimed.login, role: 'SUPER_ADMIN', fullName: 'Bosh admin' };
    }
    return { ok: false, error: 'Login yoki parol noto‘g‘ri' };
  }

  const staff = await findAdminStaffByLogin(cleanLogin);
  if (staff) {
    if (!verifyStaffPasswordHash(password, staff.passwordHash)) {
      return { ok: false, error: 'Login yoki parol noto‘g‘ri' };
    }
    if (staff.status !== 'ACTIVE') {
      return {
        ok: false,
        error: 'Sizning admin kirishingiz vaqtincha bloklangan. Bosh adminga murojaat qiling.',
      };
    }
    await recordStaffLogin(staff.login);
    return { ok: true, login: staff.login, role: staff.role, fullName: staff.fullName };
  }

  return { ok: false, error: 'Login yoki parol noto‘g‘ri' };
}

const ADMIN_SESSION_SECONDS = 60 * 60 * 8;

// The credential is part of the signature, so changing a password ends every older session.
function signSessionPayload(payload: string, credential: string): string {
  return createHmac('sha256', getAuthSecret()).update(`admin:${payload}:${credential}`).digest('hex');
}

export async function signSessionToken(login: string): Promise<string> {
  const account = await findAdminAccount(login);
  if (!account) throw new Error('Admin account not found');
  const expiresAt = Date.now() + ADMIN_SESSION_SECONDS * 1000;
  const payload = `${Buffer.from(login, 'utf8').toString('base64url')}.${expiresAt}`;
  return `${payload}.${signSessionPayload(payload, account.credential)}`;
}

export async function getAdminActorFromToken(token: string | undefined | null): Promise<AdminActor | null> {
  const parts = token?.split('.') ?? [];
  if (parts.length !== 3) return null;
  const [encodedLogin, expiresAt, sig] = parts;
  if (!(Number(expiresAt) > Date.now())) return null;

  const account = await findAdminAccount(Buffer.from(encodedLogin, 'base64url').toString('utf8'));
  if (!account) return null;
  if (!safeEqualText(sig, signSessionPayload(`${encodedLogin}.${expiresAt}`, account.credential))) return null;
  return account.actor;
}

async function findAdminAccount(login: string): Promise<{ actor: AdminActor; credential: string } | null> {
  const envLogin = process.env.ADMIN_LOGIN;
  const envPassword = process.env.ADMIN_PASSWORD;
  if (envLogin && envPassword && safeEqualText(normalizeLogin(login), normalizeLogin(envLogin))) {
    const actor: AdminActor = {
      id: 'primary-super-admin',
      login: envLogin,
      fullName: 'Bosh admin',
      role: 'SUPER_ADMIN',
      permissions: { ...DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN },
      assignedSports: [],
      status: 'ACTIVE',
      isPrimarySuperAdmin: true,
    };
    return { actor, credential: envPassword };
  }

  const claimed = await getClaimedAdmin();
  if (claimed && safeEqualText(normalizeLogin(login), normalizeLogin(claimed.login))) {
    const actor: AdminActor = {
      id: 'primary-super-admin',
      login: claimed.login,
      fullName: 'Bosh admin',
      role: 'SUPER_ADMIN',
      permissions: { ...DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN },
      assignedSports: [],
      status: 'ACTIVE',
      isPrimarySuperAdmin: true,
    };
    return { actor, credential: claimed.passwordHash };
  }

  const staff = await findAdminStaffByLogin(login);
  if (!staff || staff.status !== 'ACTIVE') return null;

  const actor: AdminActor = {
    id: staff.id,
    login: staff.login,
    fullName: staff.fullName,
    role: staff.role,
    permissions: staff.permissions,
    assignedSports: staff.assignedSports,
    status: staff.status,
    isPrimarySuperAdmin: false,
  };
  return { actor, credential: staff.passwordHash };
}

export async function getAdminActorFromRequest(request: Request): Promise<AdminActor | null> {
  const token = extractSessionCookie(request);
  return getAdminActorFromToken(token);
}

export function extractSessionCookie(request: Request): string | null {
  const raw = request.headers.get('cookie');
  if (!raw) return null;
  const match = raw.match(/(?:^|;\s*)bsmi_admin_session=([^;]+)/);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export async function isAdminRequest(request: Request): Promise<boolean> {
  const actor = await getAdminActorFromRequest(request);
  return actor !== null;
}

export function hasAdminCsrfHeaderOrOrigin(request: Request): boolean {
  const xRequestedWith = request.headers.get('x-requested-with');
  if (xRequestedWith === 'XMLHttpRequest') return true;
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export async function verifyAdminMutation(request: Request): Promise<boolean> {
  if (!hasAdminCsrfHeaderOrOrigin(request)) return false;
  return isAdminRequest(request);
}

export async function authorizeAdminAction(
  request: Request,
  permission: AdminPermissionKey,
  options?: { sportSlug?: string | null; requireCsrf?: boolean },
): Promise<{ ok: true; actor: AdminActor } | { ok: false; status: 401 | 403 | 503; error: string }> {
  const requireCsrf = options?.requireCsrf ?? request.method !== 'GET';
  if (requireCsrf && !hasAdminCsrfHeaderOrOrigin(request)) {
    return { ok: false, status: 403, error: 'So‘rov tasdiqlanmadi (CSRF)' };
  }
  let actor: AdminActor | null;
  try {
    actor = await getAdminActorFromRequest(request);
  } catch {
    return { ok: false, status: 503, error: SERVICE_UNAVAILABLE_ERROR };
  }
  if (!actor) {
    return { ok: false, status: 401, error: 'Admin sessiyasi talab qilinadi' };
  }
  if (!hasPermission(actor, permission)) {
    return { ok: false, status: 403, error: 'Bu amal uchun sizda ruxsat mavjud emas' };
  }
  if (options?.sportSlug && !canAccessSport(actor, options.sportSlug)) {
    return {
      ok: false,
      status: 403,
      error: 'Siz faqat o‘zingizga biriktirilgan sport turlarida amal bajara olasiz',
    };
  }
  return { ok: true, actor };
}

export function buildSessionCookieHeader(request: Request, token: string, maxAgeSeconds = ADMIN_SESSION_SECONDS): string {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const isHttps = forwardedProto === 'https' || request.url.startsWith('https://') || process.env.NODE_ENV === 'production';
  const encoded = encodeURIComponent(token);
  if (isHttps) {
    return `${ADMIN_SESSION_COOKIE}=${encoded}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;
  }
  return `${ADMIN_SESSION_COOKIE}=${encoded}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax`;
}

export function buildClearSessionCookieHeader(request: Request): string {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const isHttps = forwardedProto === 'https' || request.url.startsWith('https://') || process.env.NODE_ENV === 'production';
  if (isHttps) {
    return `${ADMIN_SESSION_COOKIE}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None; Partitioned`;
  }
  return `${ADMIN_SESSION_COOKIE}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax`;
}

export const PARTICIPANT_SESSION_COOKIE = 'bsmi_participant_session';

export function hasSameOriginOrRequestedWith(request: Request): boolean {
  if (request.headers.get('x-requested-with') === 'XMLHttpRequest') return true;
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function signParticipantToken(participantId: string): string {
  const sig = createHmac('sha256', getAuthSecret()).update(`p:${participantId}`).digest('hex');
  return `${Buffer.from(participantId, 'utf8').toString('base64url')}.${sig}`;
}

export function verifyParticipantToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encodedId = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encodedId || !sig) return null;

  let participantId: string;
  try {
    participantId = Buffer.from(encodedId, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  if (!participantId) return null;

  const expectedSig = createHmac('sha256', getAuthSecret()).update(`p:${participantId}`).digest('hex');
  if (!safeEqualText(sig, expectedSig)) return null;
  return participantId;
}

export function getParticipantIdFromRequest(request: Request): string | null {
  const raw = request.headers.get('cookie');
  if (!raw) return null;
  const match = raw.match(/(?:^|;\s*)bsmi_participant_session=([^;]+)/);
  if (!match?.[1]) return null;
  try {
    return verifyParticipantToken(decodeURIComponent(match[1]));
  } catch {
    return verifyParticipantToken(match[1]);
  }
}

export function buildParticipantCookieHeader(request: Request, token: string, maxAgeSeconds = 60 * 60 * 24 * 30): string {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const isHttps = forwardedProto === 'https' || request.url.startsWith('https://') || process.env.NODE_ENV === 'production';
  const encoded = encodeURIComponent(token);
  if (isHttps) {
    return `${PARTICIPANT_SESSION_COOKIE}=${encoded}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;
  }
  return `${PARTICIPANT_SESSION_COOKIE}=${encoded}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax`;
}

export function buildClearParticipantCookieHeader(request: Request): string {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const isHttps = forwardedProto === 'https' || request.url.startsWith('https://') || process.env.NODE_ENV === 'production';
  if (isHttps) {
    return `${PARTICIPANT_SESSION_COOKIE}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None; Partitioned`;
  }
  return `${PARTICIPANT_SESSION_COOKIE}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax`;
}
