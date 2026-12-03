import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getStatusLabelUz, pushNotification } from '@/lib/notifications';
import { verifyAdminMutation } from '@/lib/session';

export async function GET() {
  try {
    const tournaments = await db.tournament.findMany({
      include: { sport: true },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(tournaments);
  } catch {
    return NextResponse.json({ error: 'Database ulanmagan' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!verifyAdminMutation(request)) {
    return NextResponse.json({ error: 'Ruxsat berilmagan' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const sportKey = typeof body?.sportId === 'string' ? body.sportId.trim() : '';
    const status =
      typeof body?.status === 'string' &&
      ['DRAFT', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'IN_PROGRESS', 'COMPLETED'].includes(body.status)
        ? body.status
        : 'REGISTRATION_OPEN';

    if (!name || !sportKey) {
      return NextResponse.json({ error: 'Nomi va sport turi majburiy' }, { status: 400 });
    }

    const sport =
      (await db.sport.findFirst({ where: { slug: sportKey } })) ??
      (await db.sport.findFirst({ where: { id: sportKey } }));

    if (!sport) {
      return NextResponse.json({ error: 'Sport turi topilmadi' }, { status: 400 });
    }

    const tournament = await db.tournament.create({
      data: {
        name,
        sportId: sport.id,
        status: status as any,
        rules: body.rules ?? {},
      },
      include: { sport: true },
    });

    pushNotification({
      category: 'STATUS',
      title: `Yangi turnir: ${tournament.name}`,
      message: `${sport.nameUz} bo‘yicha turnir yaratildi (${getStatusLabelUz(status)}).`,
      href: status === 'REGISTRATION_OPEN' ? '/register' : '#matches',
    });

    try {
      await db.auditLog.create({
        data: {
          action: 'TOURNAMENT_CREATED',
          entityType: 'Tournament',
          entityId: tournament.id,
          metadata: { name: tournament.name, sport: sport.nameUz, status },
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
