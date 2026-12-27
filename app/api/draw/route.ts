import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { createInitialBracket, securePick } from '@/lib/bracket';
import { canAccessSport } from '@/lib/admin-team';
import { pushNotification, syncTournamentSchedules } from '@/lib/notifications';
import { authorizeAdminAction, getAdminActorFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const actor = await getAdminActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: 'Ruxsat berilmagan' }, { status: 401 });
  }
  try {
    const sessions = await db.drawSession.findMany({
      include: { tournament: { include: { sport: true } }, events: { orderBy: { sequence: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
    const scoped = sessions.filter((s: any) =>
      canAccessSport(actor, s.tournament?.sport?.slug || s.tournament?.sportId),
    );
    return NextResponse.json(scoped);
  } catch {
    return NextResponse.json({ error: 'Qur’alar yuklanmadi' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeAdminAction(request, 'runDraw');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const { tournamentId } = await request.json();
    if (!tournamentId) return NextResponse.json({ error: 'tournamentId majburiy' }, { status: 400 });

    const targetTournament = await db.tournament.findUnique({
      where: { id: tournamentId },
      include: { sport: true },
    });
    if (!targetTournament) {
      return NextResponse.json({ error: 'Turnir topilmadi' }, { status: 404 });
    }
    const targetSportSlug = (targetTournament as any).sport?.slug || targetTournament.sportId;
    if (!canAccessSport(auth.actor, targetSportSlug)) {
      return NextResponse.json(
        { error: 'Siz faqat o‘zingizga biriktirilgan sport turlari bo‘yicha qur’a o‘tkaza olasiz' },
        { status: 403 },
      );
    }

    const registrations = await db.registration.findMany({
      where: { tournamentId, status: 'APPROVED' },
      include: { participant: true },
    });
    if (registrations.length < 2) {
      return NextResponse.json({ error: 'Qur’a uchun kamida 2 ta tasdiqlangan ishtirokchi kerak' }, { status: 400 });
    }
    const names = registrations.map((r) => `${r.participant.firstName} ${r.participant.lastName}`.trim());
    const shuffled = securePick(names);
    const bracket = createInitialBracket(shuffled);
    const firstRoundCount = bracket.rounds[0]?.matches.length ?? 0;

    const result = await db.$transaction(async (tx) => {
      const existingTournament = await tx.tournament.findUnique({
        where: { id: tournamentId },
        include: { sport: true },
      });
      const existingRules =
        existingTournament?.rules && typeof existingTournament.rules === 'object'
          ? (existingTournament.rules as Record<string, any>)
          : {};
      if (existingRules.bracket) return null;

      const session = await tx.drawSession.create({
        data: { tournamentId, snapshot: names, status: 'COMPLETED', completedAt: new Date() },
      });
      await tx.drawEvent.createMany({
        data: shuffled.map((pickedName, sequence) => ({ sessionId: session.id, pickedName, sequence })),
      });
      const tournament = await tx.tournament.update({
        where: { id: tournamentId },
        data: {
          status: bracket.champion ? 'COMPLETED' : 'IN_PROGRESS',
          rules: { ...existingRules, bracket },
        },
      });
      return {
        session,
        shuffled,
        tournamentName: tournament?.name || 'Turnir',
        sportSlug: (existingTournament as any)?.sport?.slug || '',
        sportName: (existingTournament as any)?.sport?.nameUz || 'Sport',
        isTeam: Boolean((existingTournament as any)?.sport?.isTeam),
      };
    });
    if (!result) {
      return NextResponse.json(
        { error: 'Bu turnirda qur’a allaqachon o‘tkazilgan. Yangi qur’a uchun avval turnirni qayta boshlang' },
        { status: 409 },
      );
    }

    if (bracket.rounds[0]) {
      syncTournamentSchedules({
        tournamentId,
        tournamentName: result.tournamentName,
        sportSlug: result.sportSlug || 'futbol',
        sportName: result.sportName,
        isTeam: result.isTeam,
        roundLabel: bracket.rounds[0].label,
        matches: bracket.rounds[0].matches,
      });
    }

    pushNotification({
      category: 'MATCH',
      title: `Qur’a yakunlandi: ${result.tournamentName}`,
      message: `${shuffled.length} ta ishtirokchi uchun 1-bosqich (${firstRoundCount} ta juftlik) va 1 kun / yarim kun / 1 soat / 5 daqiqalik eslatmalar shakllantirildi.`,
      href: result.sportSlug ? `/sports/${result.sportSlug}` : '#results',
      sportSlug: result.sportSlug || undefined,
    });

    try {
      await db.auditLog.create({
        data: {
          action: 'DRAW_COMPLETED',
          entityType: 'DrawSession',
          entityId: result.session.id,
          metadata: {
            actorLogin: auth.actor.login,
            actorRole: auth.actor.role,
            tournamentId,
            participantCount: shuffled.length,
            matchCount: firstRoundCount,
          },
        },
      });
    } catch {
      // Ignore audit log failures
    }
    return NextResponse.json({ session: result.session, shuffled: result.shuffled, bracket }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Qur’a o‘tkazishda xatolik yuz berdi' }, { status: 500 });
  }
}
