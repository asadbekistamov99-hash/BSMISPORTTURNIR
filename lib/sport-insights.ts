import type { TournamentBracket } from '@/lib/bracket';

export type SportScheduleEntry = {
  id: string;
  tournamentId: string;
  tournamentName: string;
  sportSlug: string;
  sportName: string;
  isTeam: boolean;
  roundLabel: string;
  matchNumber: number;
  teamA: string;
  teamB: string;
  venue: string;
  scheduledAt: string;
};

export type SportParticipantEntry = {
  id: string;
  seed: number;
  name: string;
  faculty: string;
  course: number | null;
};

export type CompletedMatchItem = {
  id: string;
  roundNumber: number;
  roundLabel: string;
  matchNumber: number;
  a: string;
  b: string;
  scoreA: number | null;
  scoreB: number | null;
  winner: string;
};

export type TodayMatchRow = {
  id: string;
  matchNumber: number;
  roundLabel: string;
  teamA: string;
  teamB: string;
  venue: string;
  scheduledAt: string;
  timeLabel: string;
  status: 'COMPLETED' | 'LIVE_SOON' | 'SCHEDULED';
  scoreA: number | null;
  scoreB: number | null;
  winner: string | null;
};

export type FacultyBreakdownItem = {
  faculty: string;
  count: number;
  sharePercent: number;
  wins: number;
};

export type SportInsights = {
  totalParticipants: number;
  todayMatches: TodayMatchRow[];
  completedResults: CompletedMatchItem[];
  totalCompletedMatches: number;
  totalByeCount: number;
  activeStageLabel: string;
  activeRoundMatchesCount: number;
  pendingMatchesCount: number;
  completionPercent: number;
  facultyBreakdown: FacultyBreakdownItem[];
  topFacultyName: string;
};

const UZ_OFFSET_MS = 5 * 60 * 60 * 1000;

export function formatUzTime(iso: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return '--:--';
  const uz = new Date(ms + UZ_OFFSET_MS);
  return `${String(uz.getUTCHours()).padStart(2, '0')}:${String(uz.getUTCMinutes()).padStart(2, '0')}`;
}

export function formatUzDateShort(iso: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return '';
  const uz = new Date(ms + UZ_OFFSET_MS);
  return `${String(uz.getUTCDate()).padStart(2, '0')}.${String(uz.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function isSameUzDay(iso: string, nowMs: number): boolean {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return false;
  const a = new Date(ms + UZ_OFFSET_MS);
  const b = new Date(nowMs + UZ_OFFSET_MS);
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

export function computeSportInsights({
  bracket,
  participants,
  schedules,
  nowMs,
}: {
  bracket: TournamentBracket | null;
  participants: SportParticipantEntry[];
  schedules: SportScheduleEntry[];
  nowMs: number;
}): SportInsights {
  const completedResults: CompletedMatchItem[] = [];
  let totalByeCount = 0;
  let totalPlayedOrPendingMatches = 0;

  if (bracket?.rounds) {
    for (const round of bracket.rounds) {
      for (const m of round.matches) {
        if (m.isBye) {
          totalByeCount += 1;
          continue;
        }
        totalPlayedOrPendingMatches += 1;
        if (m.status === 'COMPLETED' && m.winner && m.a && m.b) {
          completedResults.push({
            id: m.id,
            roundNumber: round.roundNumber,
            roundLabel: round.label,
            matchNumber: m.matchNumber,
            a: m.a,
            b: m.b,
            scoreA: m.scoreA,
            scoreB: m.scoreB,
            winner: m.winner,
          });
        }
      }
    }
  }

  const latestRound = bracket?.rounds?.[bracket.rounds.length - 1];
  const pendingInLatest = latestRound
    ? latestRound.matches.filter((m) => !m.isBye && m.status !== 'COMPLETED').length
    : Math.floor(participants.length / 2);

  const resultLookup = new Map<string, CompletedMatchItem>();
  for (const res of completedResults) {
    const k1 = `${res.a.toLowerCase()}::${res.b.toLowerCase()}`;
    const k2 = `${res.b.toLowerCase()}::${res.a.toLowerCase()}`;
    resultLookup.set(k1, res);
    resultLookup.set(k2, res);
  }

  const todayRaw = schedules
    .filter((s) => isSameUzDay(s.scheduledAt, nowMs))
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());

  const todaySource = todayRaw.length > 0 ? todayRaw : schedules.slice(0, 12);

  const todayMatches: TodayMatchRow[] = todaySource.map((s) => {
    const matchedResult = resultLookup.get(`${s.teamA.toLowerCase()}::${s.teamB.toLowerCase()}`);
    const matchMs = new Date(s.scheduledAt).getTime();
    const diffMs = matchMs - nowMs;
    const isSoon = diffMs > -15 * 60 * 1000 && diffMs <= 60 * 60 * 1000;

    let scoreA: number | null = null;
    let scoreB: number | null = null;
    if (matchedResult) {
      const sameOrder = matchedResult.a.toLowerCase() === s.teamA.toLowerCase();
      scoreA = sameOrder ? matchedResult.scoreA : matchedResult.scoreB;
      scoreB = sameOrder ? matchedResult.scoreB : matchedResult.scoreA;
    }

    return {
      id: s.id,
      matchNumber: s.matchNumber,
      roundLabel: s.roundLabel,
      teamA: s.teamA,
      teamB: s.teamB,
      venue: s.venue,
      scheduledAt: s.scheduledAt,
      timeLabel: formatUzTime(s.scheduledAt),
      status: matchedResult ? 'COMPLETED' : isSoon ? 'LIVE_SOON' : 'SCHEDULED',
      scoreA,
      scoreB,
      winner: matchedResult?.winner ?? null,
    };
  });

  const winsByParticipant = new Map<string, number>();
  for (const r of completedResults) {
    winsByParticipant.set(r.winner, (winsByParticipant.get(r.winner) ?? 0) + 1);
  }

  const facultyMap = new Map<string, { count: number; wins: number }>();
  for (const p of participants) {
    const fac = (p.faculty || 'Boshqa').trim();
    const prev = facultyMap.get(fac) ?? { count: 0, wins: 0 };
    facultyMap.set(fac, {
      count: prev.count + 1,
      wins: prev.wins + (winsByParticipant.get(p.name) ?? 0),
    });
  }

  const totalCount = Math.max(1, participants.length);
  const facultyBreakdown: FacultyBreakdownItem[] = Array.from(facultyMap.entries())
    .map(([faculty, val]) => ({
      faculty,
      count: val.count,
      sharePercent: Math.round((val.count / totalCount) * 100),
      wins: val.wins,
    }))
    .sort((a, b) => b.count - a.count || b.wins - a.wins);

  const totalBracketTarget = Math.max(1, participants.length - 1);
  const completionPercent = bracket?.champion
    ? 100
    : Math.min(99, Math.round((completedResults.length / totalBracketTarget) * 100));

  const activeStageLabel = bracket?.champion
    ? 'Yakunlandi'
    : latestRound
      ? `${latestRound.entryCount}/1`
      : `${participants.length || 36}/1`;

  return {
    totalParticipants: participants.length,
    todayMatches,
    completedResults: completedResults.slice().reverse(),
    totalCompletedMatches: completedResults.length,
    totalByeCount,
    activeStageLabel,
    activeRoundMatchesCount: totalPlayedOrPendingMatches || Math.ceil((participants.length || 36) / 2),
    pendingMatchesCount: pendingInLatest,
    completionPercent,
    facultyBreakdown,
    topFacultyName: facultyBreakdown[0]?.faculty || '—',
  };
}
