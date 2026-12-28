import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { nameKey } from '@/lib/bracket';
import { canAccessSport } from '@/lib/admin-team';
import { recordAttempt, tooManyAttempts } from '@/lib/rate-limit';
import {
  authorizeAdminAction,
  buildParticipantCookieHeader,
  getParticipantIdFromRequest,
  SERVICE_UNAVAILABLE_ERROR,
  signParticipantToken,
} from '@/lib/session';

const ALREADY_REGISTERED_ERROR = 'Siz ushbu turnirga allaqachon ariza topshirgansiz';

export async function GET(request: Request) {
  const auth = await authorizeAdminAction(request, 'reviewRegistrations', { requireCsrf: false });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const registrations = await db.registration.findMany({
      include: { participant: true, tournament: { include: { sport: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const scoped = registrations.filter((reg: any) =>
      canAccessSport(auth.actor, reg.tournament?.sport?.slug || reg.tournament?.sportId),
    );
    return NextResponse.json(scoped);
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const tournamentId = typeof body?.tournamentId === 'string' ? body.tournamentId.trim() : '';
    const firstName = typeof body?.firstName === 'string' ? body.firstName.trim() : '';
    const lastName = typeof body?.lastName === 'string' ? body.lastName.trim() : '';
    const faculty = typeof body?.faculty === 'string' ? body.faculty.trim() : '';
    const course =
      body?.course !== undefined && body?.course !== null && body?.course !== ''
        ? Number(body.course)
        : undefined;

    if (!tournamentId || !firstName || !lastName || !body?.consent) {
      return NextResponse.json({ error: 'Majburiy ma’lumotlar yoki rozilik yetishmaydi' }, { status: 400 });
    }

    if ([firstName, lastName, faculty].some((text) => text.length > 80)) {
      return NextResponse.json({ error: 'Ism, familiya yoki fakultet nomi juda uzun' }, { status: 400 });
    }
    if (course !== undefined && !(Number.isInteger(course) && course >= 1 && course <= 7)) {
      return NextResponse.json({ error: 'Kurs 1 dan 7 gacha bo‘lishi kerak' }, { status: 400 });
    }

    const tournament = await db.tournament.findUnique({ where: { id: tournamentId } });
    if (!tournament) {
      return NextResponse.json({ error: 'Turnir topilmadi' }, { status: 404 });
    }
    if (tournament.status !== 'REGISTRATION_OPEN') {
      return NextResponse.json({ error: 'Bu turnirga ro‘yxatdan o‘tish ochiq emas' }, { status: 409 });
    }

    // High on purpose: a whole campus can share one IP.
    if (await tooManyAttempts(request, 'REGISTRATION_ATTEMPT', 100, 10)) {
      return NextResponse.json(
        { error: 'Juda ko‘p ariza yuborildi. 10 daqiqadan keyin qayta urinib ko‘ring.' },
        { status: 429 },
      );
    }
    await recordAttempt(request, 'REGISTRATION_ATTEMPT');

    const existingId = getParticipantIdFromRequest(request);
    let known = existingId
      ? await db.participant.findUnique({ where: { id: existingId } })
      : null;

    // One phone can be used by several people: a different name is a new person, never an edit.
    if (known && nameKey(`${known.firstName} ${known.lastName}`) !== nameKey(`${firstName} ${lastName}`)) {
      known = null;
    }

    if (known) {
      const existingReg = await db.registration.findFirst({
        where: { tournamentId, participantId: known.id },
      });
      if (existingReg) {
        return NextResponse.json({ error: ALREADY_REGISTERED_ERROR }, { status: 409 });
      }
    }

    const registration = await db.$transaction(async (tx) => {
      const participant = known
        ? await tx.participant.update({
            where: { id: known.id },
            data: { firstName, lastName, faculty: faculty || null, course: course ?? null },
          })
        : await tx.participant.create({
            data: { firstName, lastName, faculty: faculty || undefined, course, consentAt: new Date() },
          });
      return tx.registration.create({
        data: { tournamentId, participantId: participant.id, status: 'PENDING' },
      });
    });

    const response = NextResponse.json(registration, { status: 201 });
    response.headers.set(
      'Set-Cookie',
      buildParticipantCookieHeader(request, signParticipantToken(registration.participantId)),
    );
    return response;
  } catch (error) {
    // Two requests at once both pass the check above; the database keeps only the first.
    if ((error as { code?: string })?.code === 'P2002') {
      return NextResponse.json({ error: ALREADY_REGISTERED_ERROR }, { status: 409 });
    }
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
}
