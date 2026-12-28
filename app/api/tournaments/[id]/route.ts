import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { canAccessSport } from '@/lib/admin-team';
import { pushNotification } from '@/lib/notification-store';
import { getStatusLabelUz } from '@/lib/notifications';
import { authorizeAdminAction, SERVICE_UNAVAILABLE_ERROR } from '@/lib/session';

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

const BEFORE_DRAW_STATUSES = ['DRAFT', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'DRAW_READY'];

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorizeAdminAction(request, 'manageTournaments');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const body = await request.json();
    const status = typeof body?.status === 'string' ? body.status : '';
    if (!ALLOWED_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Noto‘g‘ri turnir holati' }, { status: 400 });
    }

    const existing = await db.tournament.findUnique({
      where: { id },
      include: { sport: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Turnir topilmadi' }, { status: 404 });
    }

    const sportSlug = (existing as any).sport?.slug || existing.sportId;
    if (!canAccessSport(auth.actor, sportSlug)) {
      return NextResponse.json(
        { error: 'Siz faqat o‘zingizga biriktirilgan sport turlarini boshqara olasiz' },
        { status: 403 },
      );
    }

    if ((existing.rules as any)?.bracket && BEFORE_DRAW_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: 'Qur’a o‘tkazilgan. Bu holatga qaytarish uchun avval turnirni qayta boshlang' },
        { status: 409 },
      );
    }

    const updated = await db.tournament.update({
      // Fails when a draw or result was saved after the read above, so its status is not overwritten.
      where: { id, updatedAt: existing.updatedAt },
      data: { status: status as any },
    });
    if (status !== 'DRAFT') {
      await pushNotification({
        category: 'STATUS',
        title: `${updated.name || 'Turnir'} holati yangilandi`,
        message: `Yangi holat: ${getStatusLabelUz(status)}.`,
        href: status === 'REGISTRATION_OPEN' ? '/register' : '#matches',
      });
    }
    try {
      await db.auditLog.create({
        data: {
          action: 'TOURNAMENT_STATUS_UPDATED',
          entityType: 'Tournament',
          entityId: id,
          metadata: {
            actorLogin: auth.actor.login,
            actorRole: auth.actor.role,
            status,
          },
        },
      });
    } catch {
      // Ignore audit log failures
    }
    return NextResponse.json(updated);
  } catch (error) {
    if ((error as { code?: string })?.code === 'P2025') {
      return NextResponse.json({ error: 'Turnir hozirgina o‘zgardi. Sahifani yangilang.' }, { status: 409 });
    }
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
}
