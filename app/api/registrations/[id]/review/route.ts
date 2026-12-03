import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { pushNotification } from '@/lib/notifications';
import { verifyAdminMutation } from '@/lib/session';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  if (!verifyAdminMutation(request)) {
    return NextResponse.json({ error: 'Ruxsat berilmagan' }, { status: 401 });
  }
  try {
    const body = await request.json();
    if (!['APPROVED', 'REJECTED', 'NEEDS_CORRECTION'].includes(body.status)) {
      return NextResponse.json({ error: 'Noto‘g‘ri status' }, { status: 400 });
    }
    const registration = await db.registration.update({
      where: { id: params.id },
      data: { status: body.status },
    });
    if (registration.participantId) {
      const label =
        body.status === 'APPROVED'
          ? 'Arizangiz tasdiqlandi'
          : body.status === 'REJECTED'
            ? 'Arizangiz rad etildi'
            : 'Arizangizga tuzatish kiritish kerak';
      pushNotification({
        category: 'REGISTRATION',
        title: label,
        message: `Ariza holati: ${body.status}. Batafsil ma’lumotni profilingizda ko‘rishingiz mumkin.`,
        href: '#profile',
        participantId: registration.participantId,
      });
    }
    try {
      await db.auditLog.create({
        data: {
          action: `REGISTRATION_${body.status}`,
          entityType: 'Registration',
          entityId: params.id,
          metadata: { status: body.status },
        },
      });
    } catch {
      // Ignore audit log failures
    }
    return NextResponse.json(registration);
  } catch {
    return NextResponse.json({ error: 'Ro‘yxatdan o‘tish topilmadi' }, { status: 404 });
  }
}
