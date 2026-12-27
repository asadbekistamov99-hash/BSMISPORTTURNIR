import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { db } from './db';
import {
  ADMIN_ROLE_OPTIONS,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_LABELS,
  canAccessSport,
  canManageAccess,
  countEnabledPermissions,
  getRoleLabelUz,
  hasPermission,
  isValidAdminRole,
  normalizeLogin,
  sanitizeAssignedSports,
  sanitizePermissions,
  type AdminActor,
  type AdminPermissionKey,
  type AdminPermissions,
  type AdminRole,
  type AdminStaffMember,
  type AdminStaffStatus,
  type PublicAdminStaffMember,
} from './admin-roles';

export {
  ADMIN_ROLE_OPTIONS,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_LABELS,
  canAccessSport,
  canManageAccess,
  countEnabledPermissions,
  getRoleLabelUz,
  hasPermission,
  isValidAdminRole,
  normalizeLogin,
  sanitizeAssignedSports,
  sanitizePermissions,
};

export type {
  AdminActor,
  AdminPermissionKey,
  AdminPermissions,
  AdminRole,
  AdminStaffMember,
  AdminStaffStatus,
  PublicAdminStaffMember,
};

type InternalStaffEntry = AdminStaffMember & {
  passwordHash: string;
};

const ACCESS_DENIED = {
  ok: false,
  status: 403,
  error: 'O‘zingizda yo‘q huquqni bera olmaysiz va sizdan yuqori huquqli xodimni o‘zgartira olmaysiz',
} as const;

const STAFF_CONFIG_ENTITY_TYPE = 'AdminStaffConfig';

const globalForStaff = globalThis as unknown as {
  bsmiStaffMap?: Map<string, InternalStaffEntry>;
};

function getStaffMap(): Map<string, InternalStaffEntry> {
  if (!globalForStaff.bsmiStaffMap) {
    globalForStaff.bsmiStaffMap = new Map<string, InternalStaffEntry>();
  }
  return globalForStaff.bsmiStaffMap;
}

export function hashStaffPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyStaffPasswordHash(password: string, storedHash: string): boolean {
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

function mapAdminRoleToPrismaRole(role: AdminRole): 'SUPER_ADMIN' | 'SPORT_ADMIN' | 'REFEREE' {
  if (role === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  if (role === 'REFEREE') return 'REFEREE';
  return 'SPORT_ADMIN';
}

function toPublicMember(entry: InternalStaffEntry): AdminStaffMember {
  const { passwordHash: _ignored, ...pub } = entry;
  return pub;
}

// Reads on every call: another server instance may have reset a password or suspended someone.
// shortcut: scans all staff config logs, move staff config to its own table if they reach thousands.
async function hydrateStaffFromDb(): Promise<void> {
  const map = getStaffMap();
  try {
    const [users, configLogs] = await Promise.all([
      db.user.findMany({ orderBy: { createdAt: 'asc' } }),
      db.auditLog.findMany({
        where: { entityType: STAFF_CONFIG_ENTITY_TYPE },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const configByLogin = new Map<string, any>();
    for (const log of configLogs) {
      if (log.entityId && log.metadata && typeof log.metadata === 'object') {
        configByLogin.set(normalizeLogin(String(log.entityId)), log.metadata);
      }
    }

    for (const [login, cfg] of Array.from(configByLogin)) {
      if (cfg.deleted === true) map.delete(login);
    }

    for (const user of users) {
      const login = normalizeLogin(String(user.email || ''));
      if (!login || !user.passwordHash) continue;
      const cfg = configByLogin.get(login);
      if (!cfg || cfg.deleted === true) continue;
      const role: AdminRole = isValidAdminRole(cfg.role) ? cfg.role : 'ASSISTANT_ADMIN';
      map.set(login, {
        id: String(cfg.id || user.id),
        login,
        fullName: String(cfg.fullName || user.name || login),
        role,
        permissions: sanitizePermissions(role, cfg.permissions),
        assignedSports: sanitizeAssignedSports(cfg.assignedSports),
        status: cfg.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
        notes: typeof cfg.notes === 'string' ? cfg.notes : '',
        createdBy: typeof cfg.createdBy === 'string' ? cfg.createdBy : 'Bosh admin',
        createdAt: String(cfg.createdAt || new Date(user.createdAt || Date.now()).toISOString()),
        updatedAt: String(cfg.updatedAt || new Date(user.updatedAt || Date.now()).toISOString()),
        lastLoginAt: typeof cfg.lastLoginAt === 'string' ? cfg.lastLoginAt : null,
        passwordHash: String(user.passwordHash),
      });
    }
  } catch {
    // Keep current in-memory map if DB cannot be queried
  }
}

async function persistStaffConfigSnapshot(entry: InternalStaffEntry, deleted = false): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        action: deleted ? 'STAFF_PROFILE_DELETED' : 'STAFF_PROFILE_UPSERT',
        entityType: STAFF_CONFIG_ENTITY_TYPE,
        entityId: entry.login,
        metadata: {
          id: entry.id,
          login: entry.login,
          fullName: entry.fullName,
          role: entry.role,
          permissions: entry.permissions,
          assignedSports: entry.assignedSports,
          status: entry.status,
          notes: entry.notes || '',
          createdBy: entry.createdBy,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt,
          lastLoginAt: entry.lastLoginAt || null,
          deleted,
        },
      },
    });
  } catch {
    // Ignore DB persistence errors in fallback mode
  }
}

export async function listAdminStaff(): Promise<AdminStaffMember[]> {
  await hydrateStaffFromDb();
  return Array.from(getStaffMap().values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(toPublicMember);
}

export async function findAdminStaffByLogin(login: string): Promise<InternalStaffEntry | null> {
  await hydrateStaffFromDb();
  return getStaffMap().get(normalizeLogin(login)) ?? null;
}

export async function findAdminStaffById(id: string): Promise<InternalStaffEntry | null> {
  await hydrateStaffFromDb();
  for (const entry of Array.from(getStaffMap().values())) {
    if (entry.id === id) return entry;
  }
  return null;
}

export async function createAdminStaffMember(input: {
  login: string;
  password: string;
  fullName: string;
  role: AdminRole;
  permissions?: Partial<Record<string, unknown>>;
  assignedSports?: unknown;
  notes?: string;
  actor: AdminActor;
  primaryLoginReserved?: string | null;
}): Promise<{ ok: true; member: AdminStaffMember } | { ok: false; error: string; status?: 403 }> {
  await hydrateStaffFromDb();
  const cleanLogin = normalizeLogin(input.login);
  const fullName = input.fullName.trim().slice(0, 80);
  const notes = (input.notes || '').trim().slice(0, 200);

  if (!/^[a-z0-9._@-]{3,48}$/.test(cleanLogin)) {
    return {
      ok: false,
      error: 'Login 3–48 ta belgidan (harf, raqam, nuqta, _ yoki -) iborat bo‘lishi kerak',
    };
  }
  if (fullName.length < 2) {
    return { ok: false, error: 'Xodim ism-familiyasini kiriting (kamida 2 belgi)' };
  }
  if (input.password.length < 6 || input.password.length > 72) {
    return { ok: false, error: 'Parol 6 tadan 72 tagacha belgidan iborat bo‘lishi kerak' };
  }
  if (input.primaryLoginReserved && normalizeLogin(input.primaryLoginReserved) === cleanLogin) {
    return { ok: false, error: 'Bu login asosiy Bosh admin tomonidan band qilingan' };
  }

  const map = getStaffMap();
  if (map.has(cleanLogin)) {
    return { ok: false, error: 'Bu login bilan jamoa a’zosi allaqachon mavjud' };
  }

  const nowIso = new Date().toISOString();
  const passwordHash = hashStaffPassword(input.password);
  const role: AdminRole = isValidAdminRole(input.role) ? input.role : 'ASSISTANT_ADMIN';
  const permissions = sanitizePermissions(role, input.permissions);
  const assignedSports = sanitizeAssignedSports(input.assignedSports);
  if (!canManageAccess(input.actor, { role, permissions, assignedSports })) return ACCESS_DENIED;
  const id = `staff-${randomBytes(6).toString('hex')}`;

  try {
    await db.user.upsert({
      where: { email: cleanLogin },
      create: {
        email: cleanLogin,
        name: fullName,
        passwordHash,
        role: mapAdminRoleToPrismaRole(role),
      },
      update: {
        name: fullName,
        passwordHash,
        role: mapAdminRoleToPrismaRole(role),
      },
    });
  } catch {
    // Continue with in-memory map if db.user upsert fails
  }

  const entry: InternalStaffEntry = {
    id,
    login: cleanLogin,
    fullName,
    role,
    permissions,
    assignedSports,
    status: 'ACTIVE',
    notes,
    createdBy: input.actor.login,
    createdAt: nowIso,
    updatedAt: nowIso,
    lastLoginAt: null,
    passwordHash,
  };

  map.set(cleanLogin, entry);
  await persistStaffConfigSnapshot(entry, false);
  return { ok: true, member: toPublicMember(entry) };
}

export async function updateAdminStaffMember(
  id: string,
  patch: {
    fullName?: string;
    role?: AdminRole;
    permissions?: Partial<Record<string, unknown>>;
    assignedSports?: unknown;
    status?: AdminStaffStatus;
    notes?: string;
    newPassword?: string;
  },
  actor: AdminActor,
): Promise<{ ok: true; member: AdminStaffMember } | { ok: false; error: string; status?: 403 }> {
  await hydrateStaffFromDb();
  const existing = await findAdminStaffById(id);
  if (!existing) {
    return { ok: false, error: 'Jamoa a’zosi topilmadi' };
  }

  if (!canManageAccess(actor, existing)) return ACCESS_DENIED;

  const isSelf = normalizeLogin(actor.login) === existing.login;
  const nextRole: AdminRole = isValidAdminRole(patch.role) ? patch.role : existing.role;
  const nextStatus: AdminStaffStatus =
    patch.status === 'SUSPENDED' || patch.status === 'ACTIVE' ? patch.status : existing.status;

  if (isSelf && nextStatus === 'SUSPENDED') {
    return { ok: false, error: 'O‘z hisobingizni bloklay olmaysiz' };
  }

  const nextPermissions = patch.permissions
    ? sanitizePermissions(nextRole, patch.permissions)
    : existing.permissions;

  if (isSelf && !nextPermissions.manageTeam) {
    return { ok: false, error: 'O‘zingizdan jamoani boshqarish huquqini olib tashlay olmaysiz' };
  }

  const nextFullName =
    typeof patch.fullName === 'string' && patch.fullName.trim().length >= 2
      ? patch.fullName.trim().slice(0, 80)
      : existing.fullName;

  const nextSports =
    patch.assignedSports !== undefined
      ? sanitizeAssignedSports(patch.assignedSports)
      : existing.assignedSports;

  if (!canManageAccess(actor, { role: nextRole, permissions: nextPermissions, assignedSports: nextSports })) {
    return ACCESS_DENIED;
  }

  const nextNotes =
    typeof patch.notes === 'string' ? patch.notes.trim().slice(0, 200) : existing.notes || '';

  let nextPasswordHash = existing.passwordHash;
  if (typeof patch.newPassword === 'string' && patch.newPassword.length > 0) {
    if (patch.newPassword.length < 6 || patch.newPassword.length > 72) {
      return { ok: false, error: 'Yangi parol 6 tadan 72 tagacha belgidan iborat bo‘lishi kerak' };
    }
    nextPasswordHash = hashStaffPassword(patch.newPassword);
  }

  const updated: InternalStaffEntry = {
    ...existing,
    fullName: nextFullName,
    role: nextRole,
    permissions: nextPermissions,
    assignedSports: nextSports,
    status: nextStatus,
    notes: nextNotes,
    passwordHash: nextPasswordHash,
    updatedAt: new Date().toISOString(),
  };

  try {
    await db.user.update({
      where: { email: updated.login },
      data: {
        name: updated.fullName,
        passwordHash: updated.passwordHash,
        role: mapAdminRoleToPrismaRole(updated.role),
      },
    });
  } catch {
    // Ignore DB update failures
  }

  getStaffMap().set(updated.login, updated);
  await persistStaffConfigSnapshot(updated, false);
  return { ok: true, member: toPublicMember(updated) };
}

export async function recordStaffLogin(login: string): Promise<void> {
  const existing = await findAdminStaffByLogin(login);
  if (!existing) return;
  const updated: InternalStaffEntry = {
    ...existing,
    lastLoginAt: new Date().toISOString(),
  };
  getStaffMap().set(updated.login, updated);
  await persistStaffConfigSnapshot(updated, false);
}

export async function deleteAdminStaffMember(
  id: string,
  actor: AdminActor,
): Promise<{ ok: true; deletedLogin: string } | { ok: false; error: string; status?: 403 }> {
  await hydrateStaffFromDb();
  const existing = await findAdminStaffById(id);
  if (!existing) {
    return { ok: false, error: 'Jamoa a’zosi topilmadi' };
  }
  if (!canManageAccess(actor, existing)) return ACCESS_DENIED;
  if (normalizeLogin(actor.login) === existing.login) {
    return { ok: false, error: 'O‘z hisobingizni o‘chira olmaysiz' };
  }

  getStaffMap().delete(existing.login);
  await persistStaffConfigSnapshot(existing, true);
  try {
    await db.user.delete({ where: { email: existing.login } });
  } catch {
    // Ignore DB delete error if user has relations
  }
  return { ok: true, deletedLogin: existing.login };
}
