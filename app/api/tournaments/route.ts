import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { pushNotification } from '@/lib/notification-store';
import { getStatusLabelUz } from '@/lib/notifications';
import { canAccessSport } from '@/lib/admin-team';
import { authorizeAdminAction, getAdminActorFromRequest, SERVICE_UNAVAILABLE_ERROR } from '@/lib/session';
import { getEnrichedTournaments } from '@/lib/tournament-data';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sportSlug = url.searchParams.get('sport')?.trim();

    const isAdmin = Boolean(await getAdminActorFromRequest(request));
    return NextResponse.json(await getEnrichedTournaments(sportSlug, isAdmin));
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeAdminAction(request, 'manageTournaments');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const body = await request.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const sportKey = typeof body?.sportId === 'string' ? body.sportId.trim() : '';
    const status =
      typeof body?.status === 'string' &&
      ['DRAFT', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'DRAW_READY', 'IN_PROGRESS', 'COMPLETED'].includes(
        body.status,
      )
        ? body.status
        : 'REGISTRATION_OPEN';

    if (!name || !sportKey) {
      return NextResponse.json({ error: 'Nomi va sport turi majburiy' }, { status: 400 });
    }

    if (name.length > 120) {
      return NextResponse.json({ error: 'Turnir nomi 120 ta belgidan oshmasin' }, { status: 400 });
    }

    const sport =
      (await db.sport.findFirst({ where: { slug: sportKey } })) ??
      (await db.sport.findFirst({ where: { id: sportKey } }));

    if (!sport) {
      return NextResponse.json({ error: 'Sport turi topilmadi' }, { status: 400 });
    }

    if (!canAccessSport(auth.actor, sport.slug)) {
      return NextResponse.json(
        { error: 'Siz faqat o‘zingizga biriktirilgan sport turlari bo‘yicha turnir yarata olasiz' },
        { status: 403 },
      );
    }

    const tournament = await db.tournament.create({
      data: {
        name,
        sportId: sport.id,
        status: status as any,
        // Never taken from the request: rules hold the bracket, which only the draw may create.
        rules: {},
      },
      include: { sport: true },
    });

    if (status !== 'DRAFT') {
      await pushNotification({
        category: 'STATUS',
        title: `Yangi turnir: ${tournament.name}`,
        message: `${sport.nameUz} bo‘yicha turnir yaratildi (${getStatusLabelUz(status)}).`,
        href: `/sports/${sport.slug}`,
      });
    }

    try {
      await db.auditLog.create({
        data: {
          action: 'TOURNAMENT_CREATED',
          entityType: 'Tournament',
          entityId: tournament.id,
          metadata: {
            actorLogin: auth.actor.login,
            actorRole: auth.actor.role,
            name: tournament.name,
            sport: sport.nameUz,
            status,
          },
        },
      });
    } catch {
      // Ignore audit log failures
    }

    return NextResponse.json(tournament, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Turnir yaratilmadi' }, { status: 503 });
  }
}
