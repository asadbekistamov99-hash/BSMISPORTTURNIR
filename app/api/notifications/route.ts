import { NextResponse } from 'next/server';
import {
  buildReminderFeed,
  pushNotification,
  REMINDER_WINDOWS,
} from '@/lib/notifications';
import { getParticipantIdFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const targetName = url.searchParams.get('target')?.slice(0, 80) || '';
  const sportSlug = url.searchParams.get('sport')?.slice(0, 40) || '';
  const participantId = getParticipantIdFromRequest(request);

  const feed = buildReminderFeed({
    participantId,
    targetName: targetName || null,
    sportSlug: sportSlug || null,
  });

  const publicNotifications = feed.notifications.map(({ participantId: _pid, ...pub }) => pub);

  return NextResponse.json({
    notifications: publicNotifications,
    schedules: feed.schedules,
    windows: REMINDER_WINDOWS.map(({ key, label, shortLabel, offsetMs }) => ({
      key,
      label,
      shortLabel,
      offsetMs,
    })),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const targetName = typeof body?.targetName === 'string' ? body.targetName.trim().slice(0, 80) : '';
    const sportSlug = typeof body?.sportSlug === 'string' ? body.sportSlug.trim().slice(0, 40) : '';

    if (!targetName || targetName.length < 2) {
      return NextResponse.json({ error: 'Jamoa yoki o‘yinchi nomini tanlang' }, { status: 400 });
    }

    const created = pushNotification({
      category: 'MATCH',
      title: `Eslatma yoqildi: ${targetName}`,
      message: `${targetName} uchun barcha uchrashuvlardan 1 kun, yarim kun, 1 soat va 5 daqiqa oldin avtomatik xabar berish faollashtirildi.`,
      href: sportSlug ? `/sports/${sportSlug}` : '#notifications',
      targetName,
      sportSlug: sportSlug || undefined,
    });

    return NextResponse.json({ notification: created }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Xabarnoma sozlamasi saqlanmadi' }, { status: 400 });
  }
}
