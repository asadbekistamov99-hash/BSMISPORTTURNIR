import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { securePick } from '@/lib/bracket';

export async function POST(request: Request) {
  const { tournamentId } = await request.json();
  if (!tournamentId) return NextResponse.json({ error: 'tournamentId majburiy' }, { status: 400 });
  const registrations = await db.registration.findMany({ where: { tournamentId, status: 'APPROVED' }, include: { participant: true } });
  if (registrations.length < 2) return NextResponse.json({ error: 'Qur’a uchun kamida 2 ta tasdiqlangan ishtirokchi kerak' }, { status: 400 });
  const names = registrations.map((r) => `${r.participant.firstName} ${r.participant.lastName}`);
  const shuffled = securePick(names);
  const result = await db.$transaction(async (tx) => {
    const session = await tx.drawSession.create({ data: { tournamentId, snapshot: names, status: 'COMPLETED', completedAt: new Date() } });
    await tx.drawEvent.createMany({ data: shuffled.map((pickedName, sequence) => ({ sessionId: session.id, pickedName, eventType: 'PICK', sequence })) });
    await tx.tournament.update({ where: { id: tournamentId }, data: { status: 'DRAW_COMPLETED' } });
    return { session, shuffled };
  });
  return NextResponse.json(result, { status: 201 });
}
