import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ROLE_PERMISSIONS,
  canAccessSport,
  createAdminStaffMember,
  deleteAdminStaffMember,
  hasPermission,
  hashStaffPassword,
  sanitizeAssignedSports,
  sanitizePermissions,
  updateAdminStaffMember,
  verifyStaffPasswordHash,
  type AdminActor,
} from './admin-team';
import { POST as setupAdmin } from '@/app/api/auth/setup/route';
import { db } from './db';
import {
  ADMIN_SESSION_COOKIE,
  authorizeAdminAction,
  getAdminActorFromToken,
  signSessionToken,
  verifyAdminCredentials,
} from './session';

const superAdmin: AdminActor = {
  id: 'primary-super-admin',
  login: 'superadmin',
  fullName: 'Bosh admin',
  role: 'SUPER_ADMIN',
  permissions: { ...DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN },
  assignedSports: [],
  status: 'ACTIVE',
  isPrimarySuperAdmin: true,
};

describe('admin team RBAC and credentials', () => {
  it('refuses first-admin setup requests sent from another site', async () => {
    const response = await setupAdmin(
      new Request('http://localhost/api/auth/setup', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
        body: JSON.stringify({ login: 'attacker', password: 'a-long-password' }),
      }),
    );
    expect(response.status).toBe(403);
    expect(await db.user.findMany({ where: { email: 'attacker' } })).toEqual([]);
  });

  it('applies role permission defaults and allows per-member overrides', () => {
    const refereePerms = sanitizePermissions('REFEREE', { reviewRegistrations: true, manageTeam: false });
    expect(refereePerms.scoreMatches).toBe(true);
    expect(refereePerms.reviewRegistrations).toBe(true);
    expect(refereePerms.manageTeam).toBe(false);
    expect(DEFAULT_ROLE_PERMISSIONS.REPORTER.viewReports).toBe(true);
    expect(DEFAULT_ROLE_PERMISSIONS.REPORTER.scoreMatches).toBe(false);
  });

  it('enforces sport scoping and active status checks', () => {
    const scopedReferee: AdminActor = {
      id: 'staff-1',
      login: 'hakam.futbol',
      fullName: 'Hakam Futbol',
      role: 'REFEREE',
      permissions: { ...DEFAULT_ROLE_PERMISSIONS.REFEREE },
      assignedSports: sanitizeAssignedSports(['futbol', 'invalid-sport', 'futbol']),
      status: 'ACTIVE',
      isPrimarySuperAdmin: false,
    };

    expect(scopedReferee.assignedSports).toEqual(['futbol']);
    expect(canAccessSport(scopedReferee, 'futbol')).toBe(true);
    expect(canAccessSport(scopedReferee, 'voleybol')).toBe(false);
    expect(hasPermission(scopedReferee, 'scoreMatches')).toBe(true);
    expect(hasPermission(scopedReferee, 'manageTeam')).toBe(false);

    const suspended: AdminActor = { ...scopedReferee, status: 'SUSPENDED' };
    expect(hasPermission(suspended, 'scoreMatches')).toBe(false);
  });

  it('hashes and verifies staff passwords with scrypt', () => {
    const hash = hashStaffPassword('SecretPass123');
    expect(hash).toContain(':');
    expect(verifyStaffPasswordHash('SecretPass123', hash)).toBe(true);
    expect(verifyStaffPasswordHash('WrongPass123', hash)).toBe(false);
  });

  it('creates, authenticates, authorizes by role & sport scope, suspends, and deletes staff', async () => {
    const uniqueLogin = `hakam.test.${Date.now()}`;
    const created = await createAdminStaffMember({
      login: uniqueLogin,
      password: 'RefereePass99',
      fullName: 'Test Hakam',
      role: 'REFEREE',
      assignedSports: ['futbol'],
      actor: superAdmin,
      primaryLoginReserved: 'superadmin',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const loginOk = await verifyAdminCredentials(uniqueLogin, 'RefereePass99');
    expect(loginOk.ok).toBe(true);
    expect(loginOk.role).toBe('REFEREE');

    const token = await signSessionToken(uniqueLogin);
    const makeReq = (method = 'POST', withCsrf = true) =>
      new Request('http://127.0.0.1:3000/api/test', {
        method,
        headers: {
          cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
          ...(withCsrf ? { 'X-Requested-With': 'XMLHttpRequest' } : {}),
        },
      });

    // Missing CSRF should return 403
    const noCsrf = await authorizeAdminAction(makeReq('POST', false), 'scoreMatches', { sportSlug: 'futbol' });
    expect(noCsrf.ok).toBe(false);
    if (!noCsrf.ok) expect(noCsrf.status).toBe(403);

    // Allowed permission + assigned sport -> ok
    const allowed = await authorizeAdminAction(makeReq('POST', true), 'scoreMatches', { sportSlug: 'futbol' });
    expect(allowed.ok).toBe(true);

    // Unassigned sport -> 403
    const wrongSport = await authorizeAdminAction(makeReq('POST', true), 'scoreMatches', { sportSlug: 'voleybol' });
    expect(wrongSport.ok).toBe(false);
    if (!wrongSport.ok) expect(wrongSport.status).toBe(403);

    // Unpermitted action (manageTeam) -> 403
    const unpermitted = await authorizeAdminAction(makeReq('POST', true), 'manageTeam');
    expect(unpermitted.ok).toBe(false);
    if (!unpermitted.ok) expect(unpermitted.status).toBe(403);

    // Suspend member -> blocks login & active session
    const suspended = await updateAdminStaffMember(
      created.member.id,
      { status: 'SUSPENDED' },
      superAdmin,
    );
    expect(suspended.ok).toBe(true);

    const blockedLogin = await verifyAdminCredentials(uniqueLogin, 'RefereePass99');
    expect(blockedLogin.ok).toBe(false);

    const blockedSession = await authorizeAdminAction(makeReq('POST', true), 'scoreMatches', {
      sportSlug: 'futbol',
    });
    expect(blockedSession.ok).toBe(false);
    if (!blockedSession.ok) expect(blockedSession.status).toBe(401);

    // Clean up
    const deleted = await deleteAdminStaffMember(created.member.id, superAdmin);
    expect(deleted.ok).toBe(true);
  });

  it('ends old sessions on password change and on expiry', async () => {
    const login = `session.test.${Date.now()}`;
    const created = await createAdminStaffMember({
      login,
      password: 'FirstPass11',
      fullName: 'Test Sessiya',
      role: 'REPORTER',
      actor: superAdmin,
    });
    if (!created.ok) throw new Error(created.error);

    const oldToken = await signSessionToken(login);
    await updateAdminStaffMember(created.member.id, { notes: 'edited' }, superAdmin);
    expect((await getAdminActorFromToken(oldToken))?.login).toBe(login);

    await updateAdminStaffMember(created.member.id, { newPassword: 'SecondPass22' }, superAdmin);
    expect(await getAdminActorFromToken(oldToken)).toBeNull();

    const newToken = await signSessionToken(login);
    expect((await getAdminActorFromToken(newToken))?.login).toBe(login);
    const [name, expiresAt, sig] = newToken.split('.');
    expect(await getAdminActorFromToken(`${name}.${Number(expiresAt) + 1}.${sig}`)).toBeNull();

    vi.useFakeTimers({ now: Number(expiresAt) + 1, toFake: ['Date'] });
    try {
      expect(await getAdminActorFromToken(newToken)).toBeNull();
    } finally {
      vi.useRealTimers();
    }

    // Password changed by another server instance: only the database knows about it.
    await db.user.update({ where: { email: login }, data: { passwordHash: hashStaffPassword('ThirdPass33') } });
    expect(await getAdminActorFromToken(newToken)).toBeNull();
    expect((await verifyAdminCredentials(login, 'SecondPass22')).ok).toBe(false);

    await deleteAdminStaffMember(created.member.id, superAdmin);
  });

  it('keeps a team manager from gaining or granting more access than they hold', async () => {
    const add = async (name: string, role: AdminActor['role'], permissions = {}, assignedSports: string[] = []) => {
      const created = await createAdminStaffMember({
        login: `${name}.${Date.now()}`,
        password: 'StaffPass11',
        fullName: 'Test Xodim',
        role,
        permissions,
        assignedSports,
        actor: superAdmin,
      });
      if (!created.ok) throw new Error(created.error);
      return created.member;
    };
    const boss = await add('boss', 'SUPER_ADMIN');
    const auditor = await add('auditor', 'REPORTER', {}, ['futbol']);
    const allSports = await add('allsports', 'REFEREE');
    const referee = await add('referee', 'REFEREE', {}, ['futbol']);
    const manager = await add('manager', 'SPORT_COORDINATOR', { manageTeam: true }, ['futbol']);
    const actor: AdminActor = { ...manager, isPrimarySuperAdmin: false };
    const denied = { ok: false, status: 403 };

    // Themselves
    expect(await updateAdminStaffMember(manager.id, { role: 'SUPER_ADMIN' }, actor)).toMatchObject(denied);
    expect(await updateAdminStaffMember(manager.id, { permissions: { manageTeam: true, viewAudit: true } }, actor)).toMatchObject(denied);
    expect(await updateAdminStaffMember(manager.id, { assignedSports: [] }, actor)).toMatchObject(denied);

    // Through someone else's account
    expect(await updateAdminStaffMember(referee.id, { role: 'SUPER_ADMIN' }, actor)).toMatchObject(denied);
    for (const target of [boss, auditor, allSports]) {
      expect(await updateAdminStaffMember(target.id, { newPassword: 'Takeover11' }, actor)).toMatchObject(denied);
      expect(await deleteAdminStaffMember(target.id, actor)).toMatchObject(denied);
    }

    // Through a new account
    const fresh = { login: `fresh.${Date.now()}`, password: 'StaffPass11', fullName: 'Yangi Xodim', actor };
    expect(await createAdminStaffMember({ ...fresh, role: 'SUPER_ADMIN', assignedSports: ['futbol'] })).toMatchObject(denied);
    expect(await createAdminStaffMember({ ...fresh, role: 'REFEREE', assignedSports: ['voleybol'] })).toMatchObject(denied);
    expect(await createAdminStaffMember({ ...fresh, role: 'REFEREE' })).toMatchObject(denied);

    // Ordinary work still goes through, including the unchanged fields the edit form sends
    const { role, permissions, assignedSports } = manager;
    const own = await updateAdminStaffMember(manager.id, { fullName: 'Yangi Ism', role, permissions, assignedSports }, actor);
    expect(own.ok).toBe(true);
    expect((await updateAdminStaffMember(referee.id, { newPassword: 'ResetPass11' }, actor)).ok).toBe(true);
    const made = await createAdminStaffMember({ ...fresh, role: 'REFEREE', assignedSports: ['futbol'] });
    if (!made.ok) throw new Error(made.error);
    expect((await deleteAdminStaffMember(made.member.id, actor)).ok).toBe(true);

    for (const m of [boss, auditor, allSports, referee, manager]) {
      expect((await deleteAdminStaffMember(m.id, superAdmin)).ok).toBe(true);
    }
  });

  it('ties the primary admin session to the configured password', async () => {
    vi.stubEnv('ADMIN_LOGIN', 'primary.test');
    vi.stubEnv('ADMIN_PASSWORD', 'before-change');
    try {
      const token = await signSessionToken('primary.test');
      expect((await getAdminActorFromToken(token))?.isPrimarySuperAdmin).toBe(true);
      vi.stubEnv('ADMIN_PASSWORD', 'after-change');
      expect(await getAdminActorFromToken(token)).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
