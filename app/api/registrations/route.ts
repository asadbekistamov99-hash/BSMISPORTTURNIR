import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function POST(request: Request) {
  const body = await request.json();
  if (!body.tournamentId || !body.firstName || !body.lastName || !body.consent) return NextResponse.json({ error: 'Majburiy ma’lumotlar yoki rozilik yetishmaydi' }, { status: 400 });
  const participant = await db.participant.create({ data: { firstName: body.firstName, lastName: body.lastName, faculty: body.faculty, course: body.course, consentAt: new Date() } });
  const registration = await db.registration.create({ data: { tournamentId: body.tournamentId, participantId: participant.id } });
  return NextResponse.json(registration, { status: 201 });
}
