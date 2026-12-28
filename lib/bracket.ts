export type BracketSlot = { a: string | null; b: string | null; bye?: boolean };

export type BracketMatch = {
  id: string;
  roundNumber: number;
  matchNumber: number;
  a: string | null;
  b: string | null;
  scoreA: number | null;
  scoreB: number | null;
  winner: string | null;
  isBye: boolean;
  status: 'PENDING' | 'COMPLETED';
};

export type BracketRound = {
  roundNumber: number;
  label: string;
  entryCount: number;
  matches: BracketMatch[];
};

export type TournamentBracket = {
  totalEntries: number;
  currentRound: number;
  champion: string | null;
  rounds: BracketRound[];
  /** Participant id -> name used in the matches. Older draws have only the people who share a name. */
  labels?: Record<string, string>;
};

/** Same person's name typed with other letter case or spacing gives the same key. */
export function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Matches store names, so people who share one get "Name (1)", "Name (2)" in the given order. */
export function labelSameNames(entries: { id: string; name: string }[]): Record<string, string> {
  const counts = new Map<string, number>();
  for (const { name } of entries) counts.set(nameKey(name), (counts.get(nameKey(name)) ?? 0) + 1);
  const taken = new Set(counts.keys());
  const labels: Record<string, string> = {};
  for (const { id, name } of entries) {
    if (counts.get(nameKey(name)) === 1) continue;
    let n = 1;
    while (taken.has(nameKey(`${name} (${n})`))) n++;
    labels[id] = `${name} (${n})`;
    taken.add(nameKey(labels[id]));
  }
  return labels;
}

export function makeBracket(names: string[]): BracketSlot[] {
  if (!names.length) return [];
  const size = 2 ** Math.ceil(Math.log2(names.length));
  const padded = [...names, ...Array(size - names.length).fill(null)];
  const slots: BracketSlot[] = [];
  for (let i = 0; i < padded.length; i += 2) slots.push({ a: padded[i], b: padded[i + 1], bye: !padded[i] || !padded[i + 1] });
  return slots;
}

export function securePick<T>(items: T[], randomValues: Uint32Array = crypto.getRandomValues(new Uint32Array(items.length))): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomValues[i] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function getRoundLabel(entryCount: number, _roundNumber?: number): string {
  if (entryCount === 2) return '2/1 · Final';
  if (entryCount === 1) return '1 · Chempion';
  const pairs = Math.floor(entryCount / 2);
  const hasBye = entryCount % 2 === 1;
  return `${entryCount}/1 · ${pairs} juftlik${hasBye ? ' + 1 BYE' : ''}`;
}

export function buildRoundMatches(names: string[], roundNumber: number): BracketRound {
  const matches: BracketMatch[] = [];
  let matchNumber = 1;
  for (let i = 0; i < names.length; i += 2) {
    const a = names[i] ?? null;
    const b = names[i + 1] ?? null;
    const isBye = Boolean(a && !b);
    matches.push({
      id: `r${roundNumber}-m${matchNumber}`,
      roundNumber,
      matchNumber,
      a,
      b,
      scoreA: null,
      scoreB: null,
      winner: isBye ? a : null,
      isBye,
      status: isBye ? 'COMPLETED' : 'PENDING',
    });
    matchNumber++;
  }
  return {
    roundNumber,
    label: getRoundLabel(names.length, roundNumber),
    entryCount: names.length,
    matches,
  };
}

export function createInitialBracket(shuffledNames: string[]): TournamentBracket {
  const firstRound = buildRoundMatches(shuffledNames, 1);
  return {
    totalEntries: shuffledNames.length,
    currentRound: 1,
    champion: shuffledNames.length === 1 ? shuffledNames[0] : null,
    rounds: [firstRound],
  };
}

/** Entry counts per stage down to the champion, e.g. 5 -> [5, 3, 2, 1]. */
export function getStageSteps(totalEntries: number): number[] {
  const steps = [totalEntries];
  while (steps[steps.length - 1] > 1) steps.push(Math.ceil(steps[steps.length - 1] / 2));
  return steps;
}

export function buildProjectedRounds(
  bracket: TournamentBracket | null,
  totalEntries: number,
): BracketRound[] {
  const count = Math.max(2, bracket?.totalEntries || totalEntries);
  const rounds: BracketRound[] = [];

  if (bracket?.rounds?.[0]) {
    rounds.push({
      ...bracket.rounds[0],
      label: getRoundLabel(bracket.rounds[0].entryCount, 1),
      matches: bracket.rounds[0].matches.map((m) => ({ ...m })),
    });
  } else {
    const matchCount = Math.ceil(count / 2);
    const emptyMatches: BracketMatch[] = [];
    for (let i = 0; i < matchCount; i++) {
      const isBye = count % 2 === 1 && i === matchCount - 1;
      emptyMatches.push({
        id: `r1-m${i + 1}`,
        roundNumber: 1,
        matchNumber: i + 1,
        a: null,
        b: null,
        scoreA: null,
        scoreB: null,
        winner: null,
        isBye,
        status: 'PENDING',
      });
    }
    rounds.push({
      roundNumber: 1,
      label: getRoundLabel(count, 1),
      entryCount: count,
      matches: emptyMatches,
    });
  }

  let roundIndex = 1;
  while (rounds[rounds.length - 1].matches.length > 1) {
    const prev = rounds[rounds.length - 1];
    const roundNumber = roundIndex + 1;
    const existing = bracket?.rounds?.[roundIndex];
    const nextEntryCount = prev.matches.length;
    const nextMatchCount = Math.ceil(nextEntryCount / 2);

    if (existing) {
      rounds.push({
        ...existing,
        label: getRoundLabel(existing.entryCount, roundNumber),
        matches: existing.matches.map((m) => ({ ...m })),
      });
    } else {
      const projectedMatches: BracketMatch[] = [];
      for (let i = 0; i < nextMatchCount; i++) {
        const feederA = prev.matches[2 * i];
        const feederB = prev.matches[2 * i + 1];
        const isBye = !feederB;
        // Who skips an odd round is known only when the round before it ends.
        const known = nextEntryCount % 2 === 0;
        const a = known ? (feederA?.winner ?? null) : null;
        const b = known ? (feederB?.winner ?? null) : null;
        projectedMatches.push({
          id: `r${roundNumber}-m${i + 1}`,
          roundNumber,
          matchNumber: i + 1,
          a,
          b,
          scoreA: null,
          scoreB: null,
          winner: isBye ? a : null,
          isBye,
          status: 'PENDING',
        });
      }
      rounds.push({
        roundNumber,
        label: getRoundLabel(nextEntryCount, roundNumber),
        entryCount: nextEntryCount,
        matches: projectedMatches,
      });
    }
    roundIndex++;
  }

  return rounds;
}

/** The last name of an odd round skips it, so put there someone who has skipped the fewest rounds. */
function giveByeFairly(names: string[], rounds: BracketRound[]): string[] {
  if (names.length % 2 === 0) return names;
  const byes = (name: string) => rounds.filter((r) => r.matches.some((m) => m.isBye && m.a === name)).length;
  const out = [...names];
  const last = out.length - 1;
  let pick = last;
  for (let i = last - 1; i >= 0; i--) if (byes(out[i]) < byes(out[pick])) pick = i;
  [out[pick], out[last]] = [out[last], out[pick]];
  return out;
}

export function advanceBracketIfReady(bracket: TournamentBracket): TournamentBracket {
  const cloned: TournamentBracket = {
    ...bracket,
    rounds: bracket.rounds.map((r) => ({
      ...r,
      matches: r.matches.map((m) => ({ ...m })),
    })),
  };

  const activeRound = cloned.rounds[cloned.rounds.length - 1];
  if (!activeRound) return cloned;

  const allCompleted = activeRound.matches.every((m) => m.status === 'COMPLETED' && Boolean(m.winner));
  if (!allCompleted) return cloned;

  const winners = activeRound.matches.map((m) => m.winner).filter((w): w is string => Boolean(w));
  if (winners.length === 1) {
    cloned.champion = winners[0];
    return cloned;
  }

  if (winners.length > 1) {
    const nextRoundNumber = activeRound.roundNumber + 1;
    const nextRound = buildRoundMatches(giveByeFairly(winners, cloned.rounds), nextRoundNumber);
    cloned.rounds.push(nextRound);
    cloned.currentRound = nextRoundNumber;
  }

  return cloned;
}

/**
 * An omitted score keeps the stored one while the winner stays the same; null clears it.
 * Winners of earlier rounds are locked: the next round is already built from them.
 */
export function recordMatchWinner(
  bracket: TournamentBracket,
  matchId: string,
  winner: string,
  scoreA?: number | null,
  scoreB?: number | null,
): TournamentBracket {
  const cloned: TournamentBracket = {
    ...bracket,
    rounds: bracket.rounds.map((r, idx) => ({
      ...r,
      matches: r.matches.map((m) => {
        if (m.id !== matchId || m.isBye) return { ...m };
        if (winner !== m.a && winner !== m.b) return { ...m };
        const sameWinner = winner === m.winner;
        if (!sameWinner && idx !== bracket.rounds.length - 1) return { ...m };
        return {
          ...m,
          winner,
          scoreA: scoreA === undefined && sameWinner ? m.scoreA : (scoreA ?? null),
          scoreB: scoreB === undefined && sameWinner ? m.scoreB : (scoreB ?? null),
          status: 'COMPLETED',
        };
      }),
    })),
  };
  return advanceBracketIfReady(cloned);
}

/** Random winners for the unsaved public draw demo only; never use it for a real tournament. */
export function simulateCurrentRound(bracket: TournamentBracket): TournamentBracket {
  const cloned: TournamentBracket = {
    ...bracket,
    rounds: bracket.rounds.map((r, idx) => {
      if (idx !== bracket.rounds.length - 1) {
        return { ...r, matches: r.matches.map((m) => ({ ...m })) };
      }
      const rand = crypto.getRandomValues(new Uint32Array(r.matches.length));
      return {
        ...r,
        matches: r.matches.map((m, mIdx) => {
          if (m.status === 'COMPLETED' || m.isBye || !m.a || !m.b) {
            return { ...m };
          }
          return {
            ...m,
            winner: rand[mIdx] % 2 === 0 ? m.a : m.b,
            status: 'COMPLETED',
          };
        }),
      };
    }),
  };

  return advanceBracketIfReady(cloned);
}
