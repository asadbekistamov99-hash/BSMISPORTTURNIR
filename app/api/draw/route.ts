import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { createInitialBracket, labelSameNames, securePick } from '@/lib/bracket';
import { canAccessSport } from '@/lib/admin-team';
import { pushNotification } from '@/lib/notification-store';
import { authorizeAdminAction } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await authorizeAdminAction(request, 'viewDashboard', { requireCsrf: false });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const sessions = await db.drawSession.findMany({
      include: { tournament: { include: { sport: true } }, events: { orderBy: { sequence: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
    const scoped = sessions.filter((s: any) =>
      canAccessSport(auth.actor, s.tournament?.sport?.slug || s.tournament?.sportId),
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
      orderBy: { createdAt: 'asc' },
    });
    if (registrations.length < 2) {
      return NextResponse.json({ error: 'Qur’a uchun kamida 2 ta tasdiqlangan ishtirokchi kerak' }, { status: 400 });
    }
    const entries = registrations.map((r) => ({
      id: r.participantId,
      name: `${r.participant.firstName} ${r.participant.lastName}`.trim(),
    }));
    // Kept for everyone: a later rename in the profile must not detach a person from their results.
    const labels = { ...Object.fromEntries(entries.map((e) => [e.id, e.name])), ...labelSameNames(entries) };
    const names = entries.map((e) => labels[e.id]);
    const shuffled = securePick(names);
    const bracket = { ...createInitialBracket(shuffled), labels };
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
      if (!existingTournament || existingRules.bracket) return null;

      const session = await tx.drawSession.create({
        data: { tournamentId, snapshot: names, status: 'COMPLETED', completedAt: new Date() },
      });
      await tx.drawEvent.createMany({
        data: shuffled.map((pickedName, sequence) => ({ sessionId: session.id, pickedName, sequence })),
      });
      const tournament = await tx.tournament.update({
        // Fails when another request drew or changed this tournament after the read above.
        where: { id: tournamentId, updatedAt: existingTournament.updatedAt },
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
      };
    });
    if (!result) {
      return NextResponse.json(
        { error: 'Bu turnirda qur’a allaqachon o‘tkazilgan. Yangi qur’a uchun avval turnirni qayta boshlang' },
        { status: 409 },
      );
    }

    await pushNotification({
      category: 'MATCH',
      title: `Qur’a yakunlandi: ${result.tournamentName}`,
      message: `${shuffled.length} ta ishtirokchi uchun 1-bosqich juftliklari (${firstRoundCount} ta) shakllantirildi.`,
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
  } catch (error) {
    if ((error as { code?: string })?.code === 'P2025') {
      return NextResponse.json({ error: 'Turnir hozirgina o‘zgardi. Sahifani yangilang.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Qur’a o‘tkazishda xatolik yuz berdi' }, { status: 500 });
  }
}
