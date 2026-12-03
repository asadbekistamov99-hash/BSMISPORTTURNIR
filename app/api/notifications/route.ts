import { NextResponse } from 'next/server';
import { listNotificationsForUser } from '@/lib/notifications';
import { getParticipantIdFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const participantId = getParticipantIdFromRequest(request);
  const items = listNotificationsForUser(participantId).map(({ participantId: _pid, ...pub }) => pub);
  return NextResponse.json({ notifications: items });
}
