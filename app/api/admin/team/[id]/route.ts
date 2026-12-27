import { NextResponse } from 'next/server';
import {
  deleteAdminStaffMember,
  isValidAdminRole,
  updateAdminStaffMember,
} from '@/lib/admin-team';
import { db } from '@/lib/db';
import { authorizeAdminAction, SERVICE_UNAVAILABLE_ERROR } from '@/lib/session';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorizeAdminAction(request, 'manageTeam');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await request.json();
    const patch = {
      fullName: typeof body?.fullName === 'string' ? body.fullName : undefined,
      role: isValidAdminRole(body?.role) ? body.role : undefined,
      permissions: body?.permissions && typeof body.permissions === 'object' ? body.permissions : undefined,
      assignedSports: body?.assignedSports !== undefined ? body.assignedSports : undefined,
      status:
        body?.status === 'ACTIVE' || body?.status === 'SUSPENDED'
          ? (body.status as 'ACTIVE' | 'SUSPENDED')
          : undefined,
      notes: typeof body?.notes === 'string' ? body.notes : undefined,
      newPassword: typeof body?.newPassword === 'string' ? body.newPassword : undefined,
    };

    const result = await updateAdminStaffMember(id, patch, auth.actor);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
    }

    try {
      const action = patch.newPassword
        ? 'ADMIN_STAFF_PASSWORD_RESET'
        : patch.status
          ? 'ADMIN_STAFF_STATUS_CHANGED'
          : 'ADMIN_STAFF_UPDATED';
      await db.auditLog.create({
        data: {
          action,
          entityType: 'AdminTeam',
          entityId: result.member.login,
          metadata: {
            actorLogin: auth.actor.login,
            actorRole: auth.actor.role,
            targetLogin: result.member.login,
            targetRole: result.member.role,
            status: result.member.status,
          },
        },
      });
    } catch {
      // Ignore audit log failures
    }

    return NextResponse.json({ member: result.member });
  } catch {
    return NextResponse.json({ error: 'Xodim ma’lumotlarini yangilashda xatolik yuz berdi' }, { status: 400 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorizeAdminAction(request, 'manageTeam');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const result = await deleteAdminStaffMember(id, auth.actor).catch(() => null);
  if (!result) {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
  }

  try {
    await db.auditLog.create({
      data: {
        action: 'ADMIN_STAFF_DELETED',
        entityType: 'AdminTeam',
        entityId: result.deletedLogin,
        metadata: {
          actorLogin: auth.actor.login,
          actorRole: auth.actor.role,
          deletedLogin: result.deletedLogin,
        },
      },
    });
  } catch {
    // Ignore audit log failures
  }

  return NextResponse.json({ ok: true, deletedLogin: result.deletedLogin });
}
