import { NextResponse } from 'next/server';
import { nameKey } from '@/lib/bracket';
import { db } from '@/lib/db';
import { verifyFirebaseIdToken } from '@/lib/firebase-token';
import {
  buildParticipantCookieHeader,
  getParticipantIdFromRequest,
  hasSameOriginOrRequestedWith,
  signParticipantToken,
} from '@/lib/session';

function splitName(fullName: string, email: string): { firstName: string; lastName: string } {
  const cleaned = fullName.trim();
  if (cleaned) {
    const parts = cleaned.split(/\s+/);
    return {
      firstName: parts[0].slice(0, 60),
      lastName: (parts.slice(1).join(' ') || 'BSMI').slice(0, 60),
    };
  }
  const prefix = (email.split('@')[0] || 'Sportchi').slice(0, 60);
  return { firstName: prefix, lastName: 'BSMI' };
}

export async function POST(request: Request) {
  if (!hasSameOriginOrRequestedWith(request)) {
    return NextResponse.json({ error: 'Ruxsat berilmagan so‘rov' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const idToken = typeof body?.idToken === 'string' ? body.idToken.trim() : '';
    if (!idToken) {
      return NextResponse.json({ error: 'Google token topilmadi' }, { status: 400 });
    }

    const decoded = await verifyFirebaseIdToken(idToken);
    if (!decoded) {
      return NextResponse.json({ error: 'Google autentifikatsiya tokeni tasdiqlanmadi' }, { status: 401 });
    }

    const { firstName: defaultFirst, lastName: defaultLast } = splitName(decoded.name, decoded.email);
    const firstName =
      typeof body?.firstName === 'string' && body.firstName.trim()
        ? body.firstName.trim().slice(0, 60)
        : defaultFirst;
    const lastName =
      typeof body?.lastName === 'string' && body.lastName.trim()
        ? body.lastName.trim().slice(0, 60)
        : defaultLast;
    const faculty =
      typeof body?.faculty === 'string' && body.faculty.trim()
        ? body.faculty.trim().slice(0, 120)
        : undefined;
    const rawCourse = body?.course;
    const course =
      typeof rawCourse === 'number' && Number.isInteger(rawCourse) && rawCourse >= 1 && rawCourse <= 7
        ? rawCourse
        : undefined;

    const participant = await db.$transaction(async (tx) => {
      // Participant.userId needs a User row. Updating it also locks it, so parallel sign-ins create one participant.
      const name = `${firstName} ${lastName}`;
      await tx.user.upsert({
        where: { id: decoded.uid },
        update: { name },
        create: { id: decoded.uid, email: `firebase:${decoded.uid}`, name },
      });
      const existing = await tx.participant.findFirst({ where: { userId: decoded.uid } });
      if (!existing) {
        // Someone who applied on this device before signing in keeps those applications.
        const cookieId = getParticipantIdFromRequest(request);
        const earlier = cookieId ? await tx.participant.findUnique({ where: { id: cookieId } }) : null;
        if (earlier && !earlier.userId && nameKey(`${earlier.firstName} ${earlier.lastName}`) === nameKey(name)) {
          return tx.participant.update({
            where: { id: earlier.id },
            data: {
              userId: decoded.uid,
              ...(faculty !== undefined ? { faculty } : {}),
              ...(course !== undefined ? { course } : {}),
            },
          });
        }
        return tx.participant.create({
          data: {
            userId: decoded.uid,
            firstName,
            lastName,
            faculty: faculty ?? null,
            course: course ?? null,
            consentAt: new Date(),
          },
        });
      }
      if (faculty === undefined && course === undefined) return existing;
      return tx.participant.update({
        where: { id: existing.id },
        data: {
          firstName,
          lastName,
          ...(faculty !== undefined ? { faculty } : {}),
          ...(course !== undefined ? { course } : {}),
        },
      });
    });

    const registrations = await db.registration.findMany({
      where: { participantId: participant.id },
      include: { tournament: { include: { sport: true } } },
      orderBy: { createdAt: 'desc' },
    });

    const token = signParticipantToken(participant.id);
    const response = NextResponse.json({
      googleUser: {
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name || `${participant.firstName} ${participant.lastName}`.trim(),
        picture: decoded.picture,
      },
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
    return NextResponse.json({ error: 'Google orqali kirishda xatolik yuz berdi' }, { status: 500 });
  }
}
