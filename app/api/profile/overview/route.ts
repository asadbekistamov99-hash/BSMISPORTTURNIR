import { NextResponse } from 'next/server';
import type { TournamentBracket } from '@/lib/bracket';
import { db } from '@/lib/db';
import { buildReminderFeed } from '@/lib/notifications';
import { getParticipantIdFromRequest } from '@/lib/session';

export type AthleteMatchHistoryItem = {
  id: string;
  tournamentName: string;
  sportSlug: string;
  sportName: string;
  roundLabel: string;
  matchNumber: number;
  opponent: string;
  scoreLabel: string;
  won: boolean;
};

export type FacultyAnalyticsRow = {
  faculty: string;
  shortName: string;
  participants: number;
  wins: number;
  losses: number;
  gold: number;
  silver: number;
  bronze: number;
  medals: number;
  winRate: number;
};

export type SportAnalyticsRow = {
  sportSlug: string;
  sportName: string;
  participants: number;
  completedMatches: number;
  remainingMatches: number;
  hasChampion: boolean;
  topFaculty: string;
};

function shortenFacultyName(faculty: string): string {
  const clean = faculty
    .replace(/\s*fakulteti$/i, '')
    .replace(/\s*ishi$/i, '')
    .replace(/\s*talabalar$/i, ' tal.')
    .trim();
  if (clean.length <= 15) return clean;
  return `${clean.slice(0, 14)}…`;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const primarySportParam = (url.searchParams.get('primarySport') || '').trim().toLowerCase();
    const displayNameParam = (url.searchParams.get('displayName') || '').trim();
    const participantId = getParticipantIdFromRequest(request);

    const participant = participantId
      ? await db.participant.findUnique({ where: { id: participantId } })
      : null;

    const registrations = participantId
      ? await db.registration.findMany({
          where: { participantId },
          include: { tournament: { include: { sport: true } } },
          orderBy: { createdAt: 'desc' },
        })
      : [];

    const fullName =
      participant
        ? `${participant.firstName || ''} ${participant.lastName || ''}`.trim()
        : displayNameParam;

    const [tournaments, allApprovedRegs] = await Promise.all([
      db.tournament.findMany({ include: { sport: true }, orderBy: { createdAt: 'desc' } }),
      db.registration.findMany({
        where: { status: 'APPROVED' },
        include: { participant: true, tournament: { include: { sport: true } } },
      }),
    ]);
    const allTournaments = tournaments.filter((t) => t.status !== 'DRAFT');
    const playedIn = new Set(registrations.filter((r) => r.status === 'APPROVED').map((r) => r.tournamentId));

    // Map participant display name -> faculty for each tournament (and global fallback)
    const participantFacultyByTournament = new Map<string, Map<string, string>>();
    const globalFacultyByName = new Map<string, string>();
    const facultyAccumulator = new Map<string, FacultyAnalyticsRow>();
    const facultyBySportAccumulator = new Map<string, Map<string, FacultyAnalyticsRow>>();
    const sportParticipantsCount = new Map<string, { sportName: string; count: number; faculties: Map<string, number> }>();

    const ensureFacultyRow = (
      targetMap: Map<string, FacultyAnalyticsRow>,
      facultyName: string,
    ): FacultyAnalyticsRow => {
      const normalized = (facultyName || 'Boshqa').trim() || 'Boshqa';
      const existing = targetMap.get(normalized);
      if (existing) return existing;
      const row: FacultyAnalyticsRow = {
        faculty: normalized,
        shortName: shortenFacultyName(normalized),
        participants: 0,
        wins: 0,
        losses: 0,
        gold: 0,
        silver: 0,
        bronze: 0,
        medals: 0,
        winRate: 0,
      };
      targetMap.set(normalized, row);
      return row;
    };

    for (const reg of allApprovedRegs as any[]) {
      const fac = (reg.participant?.faculty || 'Boshqa').trim() || 'Boshqa';
      const label = (reg.tournament?.rules as any)?.bracket?.labels?.[reg.participantId];
      const pName = (label || `${reg.participant?.firstName || ''} ${reg.participant?.lastName || ''}`).trim().toLowerCase();
      const sportSlug = reg.tournament?.sport?.slug || reg.tournament?.sportId || '';
      const sportName = reg.tournament?.sport?.nameUz || sportSlug || 'Sport';

      if (pName) {
        if (!participantFacultyByTournament.has(reg.tournamentId)) {
          participantFacultyByTournament.set(reg.tournamentId, new Map());
        }
        participantFacultyByTournament.get(reg.tournamentId)!.set(pName, fac);
        if (!globalFacultyByName.has(pName)) {
          globalFacultyByName.set(pName, fac);
        }
      }

      const globalRow = ensureFacultyRow(facultyAccumulator, fac);
      globalRow.participants += 1;

      if (sportSlug) {
        if (!facultyBySportAccumulator.has(sportSlug)) {
          facultyBySportAccumulator.set(sportSlug, new Map());
        }
        const sportFacRow = ensureFacultyRow(facultyBySportAccumulator.get(sportSlug)!, fac);
        sportFacRow.participants += 1;

        const spEntry = sportParticipantsCount.get(sportSlug) ?? {
          sportName,
          count: 0,
          faculties: new Map<string, number>(),
        };
        spEntry.count += 1;
        spEntry.faculties.set(fac, (spEntry.faculties.get(fac) ?? 0) + 1);
        sportParticipantsCount.set(sportSlug, spEntry);
      }
    }

    const resolveFacultyForMatchName = (tournamentId: string, name: string): string => {
      const key = name.trim().toLowerCase();
      return (
        participantFacultyByTournament.get(tournamentId)?.get(key) ||
        globalFacultyByName.get(key) ||
        'Boshqa'
      );
    };

    let winsCount = 0;
    let lossesCount = 0;
    let gold = 0;
    let silver = 0;
    let bronze = 0;
    const matchHistory: AthleteMatchHistoryItem[] = [];
    const sportStats: SportAnalyticsRow[] = [];

    for (const t of allTournaments as any[]) {
      const bracket = (t.rules as any)?.bracket as TournamentBracket | undefined;
      // Someone with the same name in a tournament this person did not play in is another person.
      const nameLower =
        participant && !playedIn.has(t.id)
          ? ''
          : ((participantId && bracket?.labels?.[participantId]) || fullName).toLowerCase();
      const sportSlug = t.sport?.slug || t.sportId || '';
      const sportName = t.sport?.nameUz || sportSlug || 'Sport';
      const sportFacMap = sportSlug ? facultyBySportAccumulator.get(sportSlug) : undefined;

      let tCompletedMatches = 0;

      if (bracket?.rounds) {
        if (bracket.champion) {
          const champFac = resolveFacultyForMatchName(t.id, bracket.champion);
          const gRow = ensureFacultyRow(facultyAccumulator, champFac);
          gRow.gold += 1;
          if (sportFacMap) {
            ensureFacultyRow(sportFacMap, champFac).gold += 1;
          }
          if (nameLower && bracket.champion.toLowerCase() === nameLower) {
            gold += 1;
          }
        }

        const lastRound = bracket.rounds[bracket.rounds.length - 1];
        const finalMatch = lastRound?.matches?.[0];
        // The latest round is the final only once there is a champion.
        if (bracket.champion && finalMatch?.winner && finalMatch.a && finalMatch.b) {
          const runnerUp =
            finalMatch.winner.toLowerCase() === finalMatch.a.toLowerCase() ? finalMatch.b : finalMatch.a;
          const silverFac = resolveFacultyForMatchName(t.id, runnerUp);
          ensureFacultyRow(facultyAccumulator, silverFac).silver += 1;
          if (sportFacMap) {
            ensureFacultyRow(sportFacMap, silverFac).silver += 1;
          }
          if (nameLower && runnerUp.toLowerCase() === nameLower) {
            silver += 1;
          }
        }

        if (bracket.champion && bracket.rounds.length >= 2) {
          const semiRound = bracket.rounds[bracket.rounds.length - 2];
          for (const m of semiRound?.matches || []) {
            if (m.status === 'COMPLETED' && m.winner && m.a && m.b) {
              const semiLoser =
                m.winner.toLowerCase() === m.a.toLowerCase() ? m.b : m.a;
              const bronzeFac = resolveFacultyForMatchName(t.id, semiLoser);
              ensureFacultyRow(facultyAccumulator, bronzeFac).bronze += 1;
              if (sportFacMap) {
                ensureFacultyRow(sportFacMap, bronzeFac).bronze += 1;
              }
              if (nameLower && semiLoser.toLowerCase() === nameLower) {
                bronze += 1;
              }
            }
          }
        }

        for (const round of bracket.rounds) {
          for (const m of round.matches) {
            if (m.isBye || m.status !== 'COMPLETED' || !m.winner || !m.a || !m.b) continue;
            tCompletedMatches += 1;

            const loser = m.winner.toLowerCase() === m.a.toLowerCase() ? m.b : m.a;
            const winFac = resolveFacultyForMatchName(t.id, m.winner);
            const loseFac = resolveFacultyForMatchName(t.id, loser);

            ensureFacultyRow(facultyAccumulator, winFac).wins += 1;
            ensureFacultyRow(facultyAccumulator, loseFac).losses += 1;
            if (sportFacMap) {
              ensureFacultyRow(sportFacMap, winFac).wins += 1;
              ensureFacultyRow(sportFacMap, loseFac).losses += 1;
            }

            if (nameLower) {
              const isA = m.a.toLowerCase() === nameLower;
              const isB = m.b.toLowerCase() === nameLower;
              if (isA || isB) {
                const won = m.winner.toLowerCase() === nameLower;
                if (won) winsCount += 1;
                else lossesCount += 1;

                const opponent = isA ? m.b : m.a;
                const scoreLabel =
                  m.scoreA !== null && m.scoreB !== null
                    ? isA
                      ? `${m.scoreA} : ${m.scoreB}`
                      : `${m.scoreB} : ${m.scoreA}`
                    : won
                      ? 'G‘alaba'
                      : 'Mag‘lubiyat';

                matchHistory.push({
                  id: `${t.id}-${m.id}`,
                  tournamentName: t.name,
                  sportSlug,
                  sportName,
                  roundLabel: round.label,
                  matchNumber: m.matchNumber,
                  opponent,
                  scoreLabel,
                  won,
                });
              }
            }
          }
        }
      }

      const tEntries = bracket?.totalEntries ?? (allApprovedRegs as any[]).filter((r) => r.tournamentId === t.id).length;
      const remainingMatches = bracket?.champion ? 0 : Math.max(0, tEntries - 1 - tCompletedMatches);
      const sportRow = sportStats.find((s) => s.sportSlug === sportSlug);
      if (sportRow) {
        sportRow.completedMatches += tCompletedMatches;
        sportRow.remainingMatches += remainingMatches;
        sportRow.hasChampion ||= Boolean(bracket?.champion);
      } else if (sportSlug) {
        const spEntry = sportParticipantsCount.get(sportSlug);
        let topFaculty = '—';
        let topCount = -1;
        if (spEntry) {
          for (const [facName, count] of Array.from(spEntry.faculties.entries())) {
            if (count > topCount) {
              topCount = count;
              topFaculty = facName;
            }
          }
        }

        sportStats.push({
          sportSlug,
          sportName,
          participants: spEntry?.count ?? 0,
          completedMatches: tCompletedMatches,
          remainingMatches,
          hasChampion: Boolean(bracket?.champion),
          topFaculty,
        });
      }
    }

    const finalizeFacultyRows = (map: Map<string, FacultyAnalyticsRow>): FacultyAnalyticsRow[] =>
      Array.from(map.values())
        .map((row) => {
          const decided = row.wins + row.losses;
          const medals = row.gold + row.silver + row.bronze;
          return {
            ...row,
            medals,
            winRate: decided > 0 ? Math.round((row.wins / decided) * 100) : 0,
          };
        })
        .sort((a, b) => b.medals - a.medals || b.wins - a.wins || b.participants - a.participants);

    const facultyStats = finalizeFacultyRows(facultyAccumulator);
    const facultyBySport: Record<string, FacultyAnalyticsRow[]> = {};
    for (const [slug, map] of Array.from(facultyBySportAccumulator.entries())) {
      facultyBySport[slug] = finalizeFacultyRows(map);
    }

    const registeredSports = Array.from(
      new Set(
        registrations
          .map((r: any) => r.tournament?.sport?.slug)
          .filter((s: unknown): s is string => typeof s === 'string' && s.length > 0),
      ),
    );
    const sportToQuery = registeredSports[0] || primarySportParam || '';

    const { schedules } = buildReminderFeed({
      participantId,
      targetName: fullName || undefined,
      sportSlug: sportToQuery || undefined,
    });

    const fallbackFeed =
      schedules.length > 0
        ? schedules
        : buildReminderFeed({
            sportSlug: sportToQuery || 'futbol',
          }).schedules;

    const totalDecided = winsCount + lossesCount;
    const winRate = totalDecided > 0 ? Math.round((winsCount / totalDecided) * 100) : 0;
    const approvedCount = registrations.filter((r: any) => r.status === 'APPROVED').length;

    return NextResponse.json({
      profile: participant
        ? {
            id: participant.id,
            firstName: participant.firstName,
            lastName: participant.lastName,
            faculty: participant.faculty || '',
            course: participant.course ?? null,
          }
        : null,
      registrations,
      stats: {
        tournamentsCount: registrations.length,
        approvedCount,
        winsCount,
        lossesCount,
        winRate,
        medals: {
          gold,
          silver,
          bronze,
          total: gold + silver + bronze,
        },
      },
      analytics: {
        facultyStats,
        facultyBySport,
        sportStats: sportStats.sort((a, b) => b.completedMatches - a.completedMatches || b.participants - a.participants),
        totalPlatformParticipants: allApprovedRegs.length,
        totalPlatformMatchesCompleted: sportStats.reduce((sum, s) => sum + s.completedMatches, 0),
        totalPlatformMedals: facultyStats.reduce((sum, f) => sum + f.medals, 0),
      },
      upcomingMatches: fallbackFeed.slice(0, 8),
      matchHistory: matchHistory.reverse().slice(0, 12),
      serverNowMs: Date.now(),
    });
  } catch {
    return NextResponse.json({ error: 'Kabinet statistikasi yuklanmadi' }, { status: 500 });
  }
}
