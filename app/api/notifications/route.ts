import { NextResponse } from 'next/server';
import { loadNotifications } from '@/lib/notification-store';
import { buildReminderFeed, REMINDER_WINDOWS } from '@/lib/notifications';
import { getParticipantIdFromRequest, SERVICE_UNAVAILABLE_ERROR } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const targetName = url.searchParams.get('target')?.slice(0, 80) || '';
  const sportSlug = url.searchParams.get('sport')?.slice(0, 40) || '';
  const participantId = getParticipantIdFromRequest(request);

  const stored = await loadNotifications(participantId).catch(() => null);
  if (!stored) return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  const feed = buildReminderFeed(
    { participantId, targetName: targetName || null, sportSlug: sportSlug || null },
    stored,
  );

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
