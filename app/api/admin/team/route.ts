import { NextResponse } from 'next/server';
import {
  ADMIN_ROLE_OPTIONS,
  createAdminStaffMember,
  isValidAdminRole,
  listAdminStaff,
  PERMISSION_LABELS,
} from '@/lib/admin-team';
import { db } from '@/lib/db';
import { authorizeAdminAction, getPrimaryAdminLogin, SERVICE_UNAVAILABLE_ERROR } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authorizeAdminAction(request, 'manageTeam', { requireCsrf: false });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const [members, primaryAdminLogin] = await Promise.all([
      listAdminStaff(),
      getPrimaryAdminLogin(),
    ]);

    return NextResponse.json({
      members,
      primaryAdminLogin,
      roleOptions: ADMIN_ROLE_OPTIONS,
      permissionLabels: PERMISSION_LABELS,
    });
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeAdminAction(request, 'manageTeam');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await request.json();
    const login = typeof body?.login === 'string' ? body.login : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const fullName = typeof body?.fullName === 'string' ? body.fullName : '';
    const role = isValidAdminRole(body?.role) ? body.role : 'ASSISTANT_ADMIN';
    const notes = typeof body?.notes === 'string' ? body.notes : '';

    const primaryAdminLogin = await getPrimaryAdminLogin();
    const created = await createAdminStaffMember({
      login,
      password,
      fullName,
      role,
      permissions: body?.permissions,
      assignedSports: body?.assignedSports,
      notes,
      actor: auth.actor,
      primaryLoginReserved: primaryAdminLogin,
    });

    if (!created.ok) {
      return NextResponse.json({ error: created.error }, { status: created.status ?? 400 });
    }

    try {
      await db.auditLog.create({
        data: {
          action: 'ADMIN_STAFF_CREATED',
          entityType: 'AdminTeam',
          entityId: created.member.login,
          metadata: {
            actorLogin: auth.actor.login,
            actorRole: auth.actor.role,
            targetLogin: created.member.login,
            targetRole: created.member.role,
            assignedSports: created.member.assignedSports,
          },
        },
      });
    } catch {
      // Ignore audit log failures
    }

    return NextResponse.json({ member: created.member }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Jamoa a’zosini yaratishda xatolik yuz berdi' }, { status: 400 });
  }
}
