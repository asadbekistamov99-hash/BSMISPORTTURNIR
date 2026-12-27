import { describe, expect, it } from 'vitest';
import {
  buildProjectedRounds,
  createInitialBracket,
  getStageSteps,
  labelSameNames,
  makeBracket,
  recordMatchWinner,
  simulateCurrentRound,
} from './bracket';

describe('single elimination bracket', () => {
  it('pads non-power-of-two participants with byes', () => {
    const slots = makeBracket(['a', 'b', 'c', 'd', 'e']);
    expect(slots).toHaveLength(4);
    expect(slots.flatMap((s) => [s.a, s.b]).filter(Boolean)).toHaveLength(5);
  });

  it('returns no bracket for empty input', () => expect(makeBracket([])).toEqual([]));

  it('builds projected 36/1 -> 18/1 -> 9/1 -> 5/1 -> 3/1 -> 2/1 chain and advances to champion', () => {
    const projected = buildProjectedRounds(null, 36);
    expect(projected.map((r) => r.entryCount)).toEqual([36, 18, 9, 5, 3, 2]);
    expect(projected[0].label).toContain('36/1');
    expect(projected[1].label).toContain('18/1');

    const names = Array.from({ length: 36 }, (_, i) => `Jamoa-${i + 1}`);
    let bracket = createInitialBracket(names);
    for (let step = 0; step < 6; step++) {
      bracket = simulateCurrentRound(bracket);
    }
    expect(bracket.champion).toBeTruthy();
    expect(bracket.rounds.map((r) => r.entryCount)).toEqual([36, 18, 9, 5, 3, 2]);
  });

  it('gives a bye only to someone with the fewest byes so far', () => {
    for (let size = 2; size <= 70; size++) {
      const names = Array.from({ length: size }, (_, i) => `p${i}`);
      // Worst case first: whoever had a bye keeps winning. Then the last and the first side always win.
      for (const rule of ['bye', 'last', 'first']) {
        const byes = new Map(names.map((n) => [n, 0]));
        let bracket = createInitialBracket(names);
        let played = 0;
        while (true) {
          const round = bracket.rounds[bracket.rounds.length - 1];
          const entered = round.matches.flatMap((m) => [m.a, m.b]).filter((n): n is string => Boolean(n));
          expect(new Set(entered).size).toBe(round.entryCount);
          const skipped = round.matches.find((m) => m.isBye)?.a;
          if (skipped) {
            expect(byes.get(skipped)).toBe(Math.min(...entered.map((n) => byes.get(n)!)));
            byes.set(skipped, byes.get(skipped)! + 1);
          }
          for (const m of round.matches.filter((x) => !x.isBye)) {
            const bWins = rule === 'last' || (rule === 'bye' && byes.get(m.b!)! > byes.get(m.a!)!);
            bracket = recordMatchWinner(bracket, m.id, bWins ? m.b! : m.a!);
            played++;
          }
          if (bracket.champion) break;
        }
        expect(played).toBe(size - 1);
        expect(Math.max(...Array.from(byes.values()))).toBeLessThanOrEqual(2);
      }
    }
  });

  it('does not announce who skips the next round before this one ends', () => {
    const bracket = recordMatchWinner(createInitialBracket(['a', 'b', 'c', 'd', 'e']), 'r1-m1', 'a');
    expect(buildProjectedRounds(bracket, 5)[1].matches.flatMap((m) => [m.a, m.b])).toEqual([null, null, null, null]);
  });

  it('never invents a score', () => {
    const [match, bye] = createInitialBracket(['a', 'b', 'c']).rounds[0].matches;
    expect(bye).toMatchObject({ winner: 'c', scoreA: null, scoreB: null });

    const pick = (...score: number[]) =>
      recordMatchWinner(createInitialBracket(['a', 'b', 'c']), match.id, 'b', ...score).rounds[0].matches[0];
    expect(pick()).toMatchObject({ winner: 'b', status: 'COMPLETED', scoreA: null, scoreB: null });
    expect(pick(0, 3)).toMatchObject({ winner: 'b', scoreA: 0, scoreB: 3 });

    const scored = recordMatchWinner(createInitialBracket(['a', 'b', 'c', 'd']), match.id, 'b', 0, 3);
    const again = (winner: string, ...score: null[]) =>
      recordMatchWinner(scored, match.id, winner, ...score).rounds[0].matches[0];
    expect(again('b')).toMatchObject({ scoreA: 0, scoreB: 3 });
    expect(again('b', null, null)).toMatchObject({ scoreA: null, scoreB: null });
    expect(again('a')).toMatchObject({ winner: 'a', scoreA: null, scoreB: null });
  });

  it('locks the winner of an earlier round but still lets its score change', () => {
    let bracket = createInitialBracket(['a', 'b', 'c', 'd']);
    bracket = recordMatchWinner(bracket, 'r1-m1', 'b');
    bracket = recordMatchWinner(bracket, 'r1-m1', 'a');
    expect(bracket.rounds[0].matches[0].winner).toBe('a');
    bracket = recordMatchWinner(bracket, 'r1-m2', 'c');
    expect(bracket.rounds).toHaveLength(2);

    expect(recordMatchWinner(bracket, 'r1-m1', 'b', 0, 1)).toEqual(bracket);
    const scored = recordMatchWinner(bracket, 'r1-m1', 'a', 2, 1);
    expect(scored.rounds[0].matches[0]).toMatchObject({ winner: 'a', scoreA: 2, scoreB: 1 });
    expect(scored.rounds[1]).toEqual(bracket.rounds[1]);
  });

  it('labels only people who share a name, and never reuses a taken name', () => {
    const names = ['Ali Valiyev', 'Vali Aliyev', ' ali  valiyev', 'Ali Valiyev (1)'];
    const labels = labelSameNames(names.map((name, i) => ({ id: String(i), name })));
    expect(labels).toEqual({ 0: 'Ali Valiyev (2)', 2: ' ali  valiyev (3)' });
  });

  it('derives stage steps from the real number of entries', () => {
    expect(getStageSteps(36)).toEqual([36, 18, 9, 5, 3, 2, 1]);
    expect(getStageSteps(7)).toEqual([7, 4, 2, 1]);
    expect(getStageSteps(1)).toEqual([1]);
    expect(getStageSteps(0)).toEqual([0]);
  });
});

