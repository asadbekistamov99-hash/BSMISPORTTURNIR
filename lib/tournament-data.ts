import { db } from '@/lib/db';
import type { TournamentBracket } from '@/lib/bracket';
import { getSchedulesForSport, type ScheduledMatchWithReminders } from '@/lib/notifications';

export type EnrichedTournament = {
  id: string;
  name: string;
  sportId: string;
  status: string;
  approvedCount: number;
  bracket: TournamentBracket | null;
  sport?: { id?: string; slug: string; nameUz: string; isTeam: boolean };
};

export type PublicParticipant = {
  id: string;
  registrationId: string;
  seed: number;
  name: string;
  faculty: string;
  course: number | null;
};

/** Drafts are visible to admins only. */
export async function getEnrichedTournaments(sportSlug?: string, includeDrafts = false): Promise<EnrichedTournament[]> {
  const [tournaments, approvedRegs] = await Promise.all([
    db.tournament.findMany({
      include: { sport: true },
      orderBy: { createdAt: 'desc' },
    }),
    db.registration.findMany({
      where: { status: 'APPROVED' },
    }),
  ]);

  const filtered = tournaments.filter(
    (t: any) =>
      (includeDrafts || t.status !== 'DRAFT') &&
      (!sportSlug || t.sport?.slug === sportSlug || t.sportId === sportSlug),
  );

  const countsByTournament = new Map<string, number>();
  for (const reg of approvedRegs) {
    countsByTournament.set(reg.tournamentId, (countsByTournament.get(reg.tournamentId) ?? 0) + 1);
  }

  return filtered.map((t: any) => {
    const bracket = (t.rules as any)?.bracket as TournamentBracket | undefined;
    return {
      id: t.id,
      name: t.name,
      sportId: t.sportId,
      status: t.status,
      sport: t.sport,
      approvedCount: countsByTournament.get(t.id) ?? 0,
      bracket: bracket ?? null,
    };
  });
}

export async function getTournamentMatchesData(tournamentId: string): Promise<{
  tournament: {
    id: string;
    name: string;
    status: string;
    sport?: { slug: string; nameUz: string; isTeam: boolean };
  };
  bracket: TournamentBracket | null;
  participants: PublicParticipant[];
  schedules: ScheduledMatchWithReminders[];
} | null> {
  const [tournament, registrations] = await Promise.all([
    db.tournament.findUnique({
      where: { id: tournamentId },
      include: { sport: true },
    }),
    db.registration.findMany({
      where: { tournamentId, status: 'APPROVED' },
      include: { participant: true },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  if (!tournament) return null;

  const bracket = ((tournament.rules as any)?.bracket as TournamentBracket | undefined) ?? null;
  const participants: PublicParticipant[] = registrations.map((r: any, index: number) => ({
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

  return {
    tournament: {
      id: tournament.id,
      name: tournament.name,
      status: tournament.status,
      sport: (tournament as any).sport,
    },
    bracket,
    participants,
    schedules,
  };
}
