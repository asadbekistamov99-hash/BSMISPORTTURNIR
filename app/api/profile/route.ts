import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  buildClearParticipantCookieHeader,
  buildParticipantCookieHeader,
  getParticipantIdFromRequest,
  hasSameOriginOrRequestedWith,
  signParticipantToken,
} from '@/lib/session';

export async function GET(request: Request) {
  const participantId = getParticipantIdFromRequest(request);
  if (!participantId) {
    return NextResponse.json({ profile: null, registrations: [] });
  }
  try {
    const participant = await db.participant.findUnique({ where: { id: participantId } });
    if (!participant) {
      return NextResponse.json({ profile: null, registrations: [] });
    }
    const registrations = await db.registration.findMany({
      where: { participantId },
      include: { tournament: { include: { sport: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({
      profile: {
        id: participant.id,
        firstName: participant.firstName,
        lastName: participant.lastName,
        faculty: participant.faculty || '',
        course: participant.course ?? null,
      },
      registrations,
    });
  } catch {
    return NextResponse.json({ error: 'Profil yuklanmadi' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!hasSameOriginOrRequestedWith(request)) {
    return NextResponse.json({ error: 'Ruxsat berilmagan so‘rov' }, { status: 403 });
  }
  try {
    const body = await request.json();
    const firstName = typeof body?.firstName === 'string' ? body.firstName.trim() : '';
    const lastName = typeof body?.lastName === 'string' ? body.lastName.trim() : '';
    const faculty = typeof body?.faculty === 'string' ? body.faculty.trim() : '';
    const rawCourse = body?.course;
    const course =
      rawCourse !== undefined && rawCourse !== null && rawCourse !== ''
        ? Number(rawCourse)
        : null;

    if (!firstName || !lastName) {
      return NextResponse.json({ error: 'Ism va familiyani kiriting' }, { status: 400 });
    }
    if ([firstName, lastName, faculty].some((text) => text.length > 80)) {
      return NextResponse.json({ error: 'Ism, familiya yoki fakultet nomi juda uzun' }, { status: 400 });
    }
    if (course !== null && (!Number.isInteger(course) || course < 1 || course > 7)) {
      return NextResponse.json({ error: 'Kurs 1 dan 7 gacha bo‘lishi kerak' }, { status: 400 });
    }

    const existingId = getParticipantIdFromRequest(request);
    let participant = existingId
      ? await db.participant.findUnique({ where: { id: existingId } })
      : null;

    if (participant) {
      participant = await db.participant.update({
        where: { id: participant.id },
        data: { firstName, lastName, faculty: faculty || null, course },
      });
    } else {
      participant = await db.participant.create({
        data: {
          firstName,
          lastName,
          faculty: faculty || null,
          course,
          consentAt: new Date(),
        },
      });
    }

    const registrations = await db.registration.findMany({
      where: { participantId: participant.id },
      include: { tournament: { include: { sport: true } } },
      orderBy: { createdAt: 'desc' },
    });

    const token = signParticipantToken(participant.id);
    const response = NextResponse.json({
      profile: {
        id: participant.id,
        firstName: participant.firstName,
        lastName: participant.lastName,
        faculty: participant.faculty || '',
        course: participant.course ?? null,
      },
      registrations,
    });
    response.headers.set('Set-Cookie', buildParticipantCookieHeader(request, token));
    return response;
  } catch {
    return NextResponse.json({ error: 'Profilni saqlashda xatolik yuz berdi' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!hasSameOriginOrRequestedWith(request)) {
    return NextResponse.json({ error: 'Ruxsat berilmagan so‘rov' }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true });
  response.headers.set('Set-Cookie', buildClearParticipantCookieHeader(request));
  return response;
}
