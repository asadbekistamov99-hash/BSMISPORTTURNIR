import { NextResponse } from 'next/server';
import { buildReminderFeed, REMINDER_WINDOWS } from '@/lib/notifications';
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
