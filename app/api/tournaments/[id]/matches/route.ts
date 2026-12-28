import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  recordMatchWinner,
  type TournamentBracket,
} from '@/lib/bracket';
import { canAccessSport, hasPermission } from '@/lib/admin-team';
import { getSchedulesForSport, pushNotification } from '@/lib/notifications';
import { getAdminActorFromRequest, hasAdminCsrfHeaderOrOrigin } from '@/lib/session';

export const dynamic = 'force-dynamic';

const isScore = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 99999;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const tournament = await db.tournament.findUnique({
      where: { id },
      include: { sport: true },
    });
    if (!tournament) {
      return NextResponse.json({ error: 'Turnir topilmadi' }, { status: 404 });
    }

    const registrations = await db.registration.findMany({
      where: { tournamentId: id, status: 'APPROVED' },
      include: { participant: true },
      orderBy: { createdAt: 'asc' },
    });

    const bracket = ((tournament.rules as any)?.bracket as TournamentBracket | undefined) ?? null;
    const participants = registrations.map((r: any, index: number) => ({
      id: r.participantId,
      registrationId: r.id,
      seed: index + 1,
      name:
        bracket?.labels?.[r.participantId] ??
        `${r.participant?.firstName ?? ''} ${r.participant?.lastName ?? ''}`.trim(),
      faculty: r.participant?.faculty || '',
      course: r.participant?.course ?? null,
    }));

    const sportSlug = (tournament as any).sport?.slug || '';
    const schedules = sportSlug ? getSchedulesForSport(sportSlug) : [];

    return NextResponse.json({
      tournament: {
        id: tournament.id,
        name: tournament.name,
        status: tournament.status,
        sport: (tournament as any).sport,
      },
      bracket,
      participants,
      schedules,
    });
  } catch {
    return NextResponse.json({ error: 'Turnir ma’lumotlari yuklanmadi' }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!hasAdminCsrfHeaderOrOrigin(request)) {
    return NextResponse.json({ error: 'So‘rov tasdiqlanmadi (CSRF)' }, { status: 403 });
  }

  try {
    const actor = await getAdminActorFromRequest(request);
    if (!actor) {
      return NextResponse.json({ error: 'Admin sessiyasi talab qilinadi' }, { status: 401 });
    }

    const body = await request.json();
    const action = typeof body?.action === 'string' ? body.action : '';

    const requiredPermission = action === 'RESET_TOURNAMENT' ? 'runDraw' : 'scoreMatches';
    if (!hasPermission(actor, requiredPermission)) {
      return NextResponse.json({ error: 'Bu amal uchun sizda ruxsat mavjud emas' }, { status: 403 });
    }

    const tournament = await db.tournament.findUnique({
      where: { id },
      include: { sport: true },
    });
    if (!tournament) {
      return NextResponse.json({ error: 'Turnir topilmadi' }, { status: 404 });
    }

    const sportSlug = (tournament as any).sport?.slug || tournament.sportId || '';
    if (!canAccessSport(actor, sportSlug)) {
      return NextResponse.json(
        { error: 'Siz faqat o‘zingizga biriktirilgan sport turlari bo‘yicha natija kirita olasiz' },
        { status: 403 },
      );
    }

    const existingRules =
      tournament.rules && typeof tournament.rules === 'object'
        ? (tournament.rules as Record<string, any>)
        : {};

    // Fails when another admin changed the bracket after it was read, so no result is overwritten.
    const unchanged = { id, updatedAt: tournament.updatedAt };

    if (action === 'RESET_TOURNAMENT') {
      const nextRules = { ...existingRules };
      delete nextRules.bracket;
      const updated = await db.tournament.update({
        where: unchanged,
        data: { status: 'DRAW_READY', rules: nextRules },
      });

      pushNotification({
        category: 'STATUS',
        title: `${tournament.name} qayta tiklandi`,
        message: 'Turnir 0-holatga qaytarildi — tasdiqlangan ishtirokchilar yangi qur’aga tayyor.',
        href: sportSlug ? `/sports/${sportSlug}` : '#results',
      });

      try {
        await db.auditLog.create({
          data: {
            action: 'TOURNAMENT_RESET',
            entityType: 'Tournament',
            entityId: id,
            metadata: {
              actorLogin: actor.login,
              actorRole: actor.role,
              tournamentName: tournament.name,
            },
          },
        });
      } catch {
        // Ignore audit failures
      }

      return NextResponse.json({ tournament: updated, bracket: null });
    }

    const currentBracket = existingRules.bracket as TournamentBracket | undefined;
    if (!currentBracket) {
      return NextResponse.json({ error: 'Avval turnir uchun qur’a o‘tkazing' }, { status: 400 });
    }

    let nextBracket: TournamentBracket;
    if (action === 'PICK_WINNER') {
      const matchId = typeof body?.matchId === 'string' ? body.matchId : '';
      const winner = typeof body?.winner === 'string' ? body.winner : '';
      const { scoreA, scoreB } = body ?? {};
      if (!matchId || !winner) {
        return NextResponse.json({ error: 'matchId va winner majburiy' }, { status: 400 });
      }
      const match = currentBracket.rounds.flatMap((r) => r.matches).find((m) => m.id === matchId);
      if (!match || match.isBye || (winner !== match.a && winner !== match.b)) {
        return NextResponse.json({ error: 'Bunday o‘yin yoki ishtirokchi topilmadi. Sahifani yangilang.' }, { status: 400 });
      }
      if (match.roundNumber < currentBracket.rounds.length && winner !== match.winner) {
        return NextResponse.json(
          { error: 'Keyingi bosqich boshlangan: bu o‘yin g‘olibini o‘zgartirib bo‘lmaydi. Sahifani yangilang.' },
          { status: 409 },
        );
      }
      if ((scoreA ?? null) !== null || (scoreB ?? null) !== null) {
        if (!isScore(scoreA) || !isScore(scoreB)) {
          return NextResponse.json(
            { error: 'Hisob ikkala tomon uchun ham 0 yoki undan katta son bo‘lishi kerak' },
            { status: 400 },
          );
        }
        // Equal scores are fine (penalties, tie-breaks). In running the score is a time, so lower wins.
        const winnerLead = winner === match.a ? scoreA - scoreB : scoreB - scoreA;
        if (sportSlug === 'yugurish' ? winnerLead > 0 : winnerLead < 0) {
          return NextResponse.json({ error: 'Hisob tanlangan g‘olibga mos emas' }, { status: 400 });
        }
      }
      nextBracket = recordMatchWinner(currentBracket, matchId, winner, scoreA, scoreB);
    } else {
      return NextResponse.json({ error: 'Noto‘g‘ri amal' }, { status: 400 });
    }

    const nextStatus = nextBracket.champion ? 'COMPLETED' : 'IN_PROGRESS';
    const updated = await db.tournament.update({
      where: unchanged,
      data: {
        status: nextStatus as any,
        rules: { ...existingRules, bracket: nextBracket },
      },
    });

    const roundAdvanced = nextBracket.rounds.length > currentBracket.rounds.length;
    const championDecided = Boolean(nextBracket.champion) && nextBracket.champion !== currentBracket.champion;
    if (championDecided) {
      pushNotification({
        category: 'STATUS',
        title: `Chempion aniqlandi: ${tournament.name}`,
        message: `Tabriklaymiz! ${nextBracket.champion} turnir chempioni bo‘ldi.`,
        href: sportSlug ? `/sports/${sportSlug}` : '#results',
        sportSlug: sportSlug || undefined,
      });
    } else if (roundAdvanced) {
      const latestRound = nextBracket.rounds[nextBracket.rounds.length - 1];
      pushNotification({
        category: 'MATCH',
        title: `${tournament.name}: ${latestRound.label}`,
        message: `Keyingi bosqichga ${latestRound.entryCount} nafar ishtirokchi chiqdi.`,
        href: sportSlug ? `/sports/${sportSlug}` : '#results',
        sportSlug: sportSlug || undefined,
      });
    }

    try {
      await db.auditLog.create({
        data: {
          action: championDecided ? 'TOURNAMENT_COMPLETED' : 'ROUND_UPDATED',
          entityType: 'Tournament',
          entityId: id,
          metadata: {
            actorLogin: actor.login,
            actorRole: actor.role,
            currentRound: nextBracket.currentRound,
            champion: nextBracket.champion,
          },
        },
      });
    } catch {
      // Ignore audit failures
    }

    return NextResponse.json({ tournament: updated, bracket: nextBracket });
  } catch (error) {
    if ((error as { code?: string })?.code === 'P2025') {
      return NextResponse.json(
        { error: 'Turnirni hozirgina boshqa admin o‘zgartirdi. Sahifani yangilab, qayta urinib ko‘ring.' },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: 'Natijani saqlashda xatolik yuz berdi' }, { status: 500 });
  }
}
