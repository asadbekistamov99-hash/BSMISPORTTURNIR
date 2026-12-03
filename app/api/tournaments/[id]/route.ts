import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getStatusLabelUz, pushNotification } from '@/lib/notifications';
import { verifyAdminMutation } from '@/lib/session';

const ALLOWED_STATUSES = [
  'DRAFT',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'DRAW_READY',
  'DRAW_IN_PROGRESS',
  'DRAW_COMPLETED',
  'IN_PROGRESS',
  'COMPLETED',
  'ARCHIVED',
  'CANCELLED',
];

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  if (!verifyAdminMutation(request)) {
    return NextResponse.json({ error: 'Ruxsat berilmagan' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const status = typeof body?.status === 'string' ? body.status : '';
    if (!ALLOWED_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Noto‘g‘ri turnir holati' }, { status: 400 });
    }
    const updated = await db.tournament.update({
      where: { id: params.id },
      data: { status: status as any },
    });
    pushNotification({
      category: 'STATUS',
      title: `${updated.name || 'Turnir'} holati yangilandi`,
      message: `Yangi holat: ${getStatusLabelUz(status)}.`,
      href: status === 'REGISTRATION_OPEN' ? '/register' : '#matches',
    });
    try {
      await db.auditLog.create({
        data: {
          action: 'TOURNAMENT_STATUS_UPDATED',
          entityType: 'Tournament',
          entityId: params.id,
          metadata: { status },
        },
      });
    } catch {
      // Ignore audit log failures
    }
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ error: 'Turnir topilmadi' }, { status: 404 });
  }
}
