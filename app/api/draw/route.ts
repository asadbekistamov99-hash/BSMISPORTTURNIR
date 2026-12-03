import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { securePick } from '@/lib/bracket';
import { pushNotification } from '@/lib/notifications';
import { isAdminRequest, verifyAdminMutation } from '@/lib/session';

export async function GET(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: 'Ruxsat berilmagan' }, { status: 401 });
  }
  try {
    const sessions = await db.drawSession.findMany({
      include: { tournament: true, events: { orderBy: { sequence: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(sessions);
  } catch {
    return NextResponse.json({ error: 'Qur’alar yuklanmadi' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifyAdminMutation(request)) {
    return NextResponse.json({ error: 'Ruxsat berilmagan' }, { status: 401 });
  }
  try {
    const { tournamentId } = await request.json();
    if (!tournamentId) return NextResponse.json({ error: 'tournamentId majburiy' }, { status: 400 });
    const registrations = await db.registration.findMany({
      where: { tournamentId, status: 'APPROVED' },
      include: { participant: true },
    });
    if (registrations.length < 2) {
      return NextResponse.json({ error: 'Qur’a uchun kamida 2 ta tasdiqlangan ishtirokchi kerak' }, { status: 400 });
    }
    const names = registrations.map((r) => `${r.participant.firstName} ${r.participant.lastName}`);
    const shuffled = securePick(names);
    const result = await db.$transaction(async (tx) => {
      const session = await tx.drawSession.create({
        data: { tournamentId, snapshot: names, status: 'COMPLETED', completedAt: new Date() },
      });
      await tx.drawEvent.createMany({
        data: shuffled.map((pickedName, sequence) => ({ sessionId: session.id, pickedName, sequence })),
      });
      const tournament = await tx.tournament.update({ where: { id: tournamentId }, data: { status: 'DRAW_COMPLETED' } });
      return { session, shuffled, tournamentName: tournament?.name || 'Turnir' };
    });

    pushNotification({
      category: 'MATCH',
      title: `Yangi uchrashuvlar jadvali: ${result.tournamentName}`,
      message: `Qur’a yakunlandi — ${shuffled.length} nafar ishtirokchi uchun juftliklar shakllantirildi.`,
      href: '#results',
    });

    try {
      await db.auditLog.create({
        data: {
          action: 'DRAW_COMPLETED',
          entityType: 'DrawSession',
          entityId: result.session.id,
          metadata: { tournamentId, participantCount: shuffled.length },
        },
      });
    } catch {
      // Ignore audit log failures
    }
    return NextResponse.json({ session: result.session, shuffled: result.shuffled }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Qur’a o‘tkazishda xatolik yuz berdi' }, { status: 500 });
  }
}
