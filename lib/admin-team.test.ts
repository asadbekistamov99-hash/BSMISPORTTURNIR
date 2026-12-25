import { describe, expect, it } from 'vitest';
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
import {
  ADMIN_SESSION_COOKIE,
  authorizeAdminAction,
  signSessionToken,
  verifyAdminCredentials,
} from './session';

describe('admin team RBAC and credentials', () => {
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
      createdBy: 'superadmin',
      primaryLoginReserved: 'superadmin',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const loginOk = await verifyAdminCredentials(uniqueLogin, 'RefereePass99');
    expect(loginOk.ok).toBe(true);
    expect(loginOk.role).toBe('REFEREE');

    const token = signSessionToken(uniqueLogin);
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
      'superadmin',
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
    const deleted = await deleteAdminStaffMember(created.member.id, 'superadmin');
    expect(deleted.ok).toBe(true);
  });
});
