import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { canAccessSport } from '@/lib/admin-team';
import { pushNotification } from '@/lib/notification-store';
import { getStatusLabelUz } from '@/lib/notifications';
import { authorizeAdminAction, SERVICE_UNAVAILABLE_ERROR } from '@/lib/session';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorizeAdminAction(request, 'reviewRegistrations');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const body = await request.json();
    if (!['APPROVED', 'REJECTED', 'NEEDS_CORRECTION'].includes(body.status)) {
      return NextResponse.json({ error: 'Noto‘g‘ri status' }, { status: 400 });
    }

    const existing = await db.registration.findUnique({
      where: { id },
      include: { tournament: { include: { sport: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Ro‘yxatdan o‘tish topilmadi' }, { status: 404 });
    }

    const sportSlug = (existing as any).tournament?.sport?.slug || (existing as any).tournament?.sportId;
    if (!canAccessSport(auth.actor, sportSlug)) {
      return NextResponse.json(
        { error: 'Siz faqat o‘zingizga biriktirilgan sport turlari arizalarini ko‘rib chiqa olasiz' },
        { status: 403 },
      );
    }

    // The bracket holds everyone approved at the draw, so that list must not change under it.
    if (
      (existing as any).tournament?.rules?.bracket &&
      body.status !== existing.status &&
      [body.status, existing.status].includes('APPROVED')
    ) {
      return NextResponse.json(
        { error: 'Qur’a o‘tkazilgan: ishtirokchilar ro‘yxatini o‘zgartirish uchun avval turnirni qayta boshlang' },
        { status: 409 },
      );
    }

    const registration = await db.registration.update({
      where: { id },
      data: { status: body.status },
    });
    if (registration.participantId) {
      const label =
        body.status === 'APPROVED'
          ? 'Arizangiz tasdiqlandi'
          : body.status === 'REJECTED'
            ? 'Arizangiz rad etildi'
            : 'Arizangizga tuzatish kiritish kerak';
      await pushNotification({
        category: 'REGISTRATION',
        title: label,
        message: `Ariza holati: ${getStatusLabelUz(body.status)}. Batafsil ma’lumotni profilingizda ko‘rishingiz mumkin.`,
        href: '#profile',
        participantId: registration.participantId,
      });
    }
    try {
      await db.auditLog.create({
        data: {
          action: `REGISTRATION_${body.status}`,
          entityType: 'Registration',
          entityId: id,
          metadata: {
            actorLogin: auth.actor.login,
            actorRole: auth.actor.role,
            status: body.status,
          },
        },
      });
    } catch {
      // Ignore audit log failures
    }
    return NextResponse.json(registration);
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
}
