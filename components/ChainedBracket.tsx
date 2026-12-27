'use client';

import { memo, useMemo, useRef, useState } from 'react';
import { Award, Check, Maximize2, Minimize2, Shield, Trophy } from 'lucide-react';
import { buildProjectedRounds, type TournamentBracket } from '@/lib/bracket';

type ChainedBracketProps = {
  bracket: TournamentBracket | null;
  totalEntries: number;
  onPickWinner?: (matchId: string, winner: string) => void;
  disabled?: boolean;
  maxHeight?: number;
};

function getRoundBadgeTitle(entryCount: number): string {
  if (entryCount === 2) return 'Final';
  if (entryCount === 3 || entryCount === 4) return 'Yarim final';
  if (entryCount <= 9) return 'Chorak final';
  return `${entryCount}/1 bosqich`;
}

function ChainedBracketBase({
  bracket,
  totalEntries,
  onPickWinner,
  disabled = false,
  maxHeight = 720,
}: ChainedBracketProps) {
  const [compactMode, setCompactMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const dims = compactMode
    ? { cardHeight: 60, baseGap: 10, colWidth: 236, connWidth: 36, champWidth: 224 }
    : { cardHeight: 78, baseGap: 14, colWidth: 276, connWidth: 48, champWidth: 260 };

  const unit = dims.cardHeight + dims.baseGap;

  const layout = useMemo(() => {
    const rounds = buildProjectedRounds(bracket, totalEntries);
    if (!rounds.length) return null;

    const firstCount = rounds[0].matches.length;
    const totalHeight = Math.max(dims.cardHeight, firstCount * unit - dims.baseGap);

    const yCenters: number[][] = [];
    yCenters[0] = rounds[0].matches.map((_, idx) => idx * unit + dims.cardHeight / 2);

    for (let r = 1; r < rounds.length; r++) {
      const prev = yCenters[r - 1];
      yCenters[r] = rounds[r].matches.map((_, idx) => {
        const aY = prev[2 * idx] ?? dims.cardHeight / 2;
        const bY = prev[2 * idx + 1];
        return typeof bY === 'number' ? (aY + bY) / 2 : aY;
      });
    }

    const lastRoundCenters = yCenters[rounds.length - 1];
    const champY = lastRoundCenters?.[0] ?? totalHeight / 2;
    const finalMatch = rounds[rounds.length - 1]?.matches[0];
    const championName = bracket?.champion || finalMatch?.winner || null;

    let filledSlots = 0;
    let decidedMatches = 0;
    for (const r of rounds) {
      for (const m of r.matches) {
        if (m.a) filledSlots += 1;
        if (m.b) filledSlots += 1;
        if (m.winner) decidedMatches += 1;
      }
    }

    return { rounds, totalHeight, yCenters, champY, championName, filledSlots, decidedMatches };
  }, [bracket, totalEntries, dims.cardHeight, dims.baseGap, unit]);

  if (!bracket && totalEntries < 2) {
    return <p className="muted">Setka kamida 2 ta ishtirokchi tasdiqlangach ko‘rinadi.</p>;
  }
  if (!layout) return null;
  const { rounds, totalHeight, yCenters, champY, championName, decidedMatches } = layout;

  const scrollToStage = (roundIndex: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const targetLeft = roundIndex * (dims.colWidth + dims.connWidth);
    el.scrollTo({ left: Math.max(0, targetLeft - 16), behavior: 'smooth' });
  };

  return (
    <div className="chain-arena-wrap">
      <div className="chain-toolbar">
        <div className="chain-stage-jumps" aria-label="Bosqichlarga tezkor o‘tish">
          {rounds.map((round, rIdx) => {
            const isActiveRound =
              Boolean(bracket) && !championName && bracket?.rounds.length === rIdx + 1;
            const isRealRound = Boolean(bracket?.rounds[rIdx]);
            return (
              <button
                key={round.roundNumber}
                type="button"
                className={`chain-jump-btn tabular-nums ${isActiveRound ? 'active' : isRealRound ? 'ready' : ''}`}
                onClick={() => scrollToStage(rIdx)}
              >
                {round.entryCount === 2 ? 'Final' : `${round.entryCount}/1`}
              </button>
            );
          })}
          <button
            type="button"
            className={`chain-jump-btn tabular-nums ${championName ? 'active' : ''}`}
            onClick={() => scrollToStage(rounds.length)}
          >
            1 · Chempion
          </button>
        </div>

        <div className="chain-toolbar-right">
          <div className="chain-legend">
            <span>
              <i className="legend-mark pending" /> Kutilmoqda
            </span>
            <span>
              <i className="legend-mark active" /> G‘olib yo‘li
            </span>
            <span className="tabular-nums">
              <Shield size={15} className="gold-text" /> {decidedMatches} ta hal qilingan
            </span>
          </div>

          <button
            type="button"
            className="chain-density-btn"
            onClick={() => setCompactMode((v) => !v)}
            title={compactMode ? 'Katta sport ko‘rinishi' : 'Ixcham ko‘rinish'}
          >
            {compactMode ? <Maximize2 size={16} /> : <Minimize2 size={16} />}
            <span>{compactMode ? 'Katta' : 'Ixcham'}</span>
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className={`chain-scroll ${compactMode ? 'compact' : ''}`}
        style={{ maxHeight }}
      >
        <div className="chain-board">
          <div className="chain-headers">
            {rounds.map((round, rIdx) => {
              const shortStage = `${round.entryCount}/1`;
              const isActiveRound =
                Boolean(bracket) &&
                !championName &&
                bracket?.rounds.length === rIdx + 1;
              const isCompletedRound =
                Boolean(bracket?.rounds[rIdx]) &&
                (Boolean(championName) || (bracket?.rounds.length ?? 0) > rIdx + 1);

              return (
                <div key={round.roundNumber} className="chain-header-group">
                  <div
                    className={`chain-col-head ${isActiveRound ? 'active' : isCompletedRound ? 'passed' : ''}`}
                    style={{ width: dims.colWidth }}
                  >
                    <div className="chain-col-head-left">
                      <strong className="tabular-nums">{shortStage}</strong>
                      <small>{getRoundBadgeTitle(round.entryCount)}</small>
                    </div>
                    <span className="tabular-nums">
                      {round.matches.length} juftlik
                    </span>
                  </div>
                  <div style={{ width: dims.connWidth }} />
                </div>
              );
            })}
            <div
              className={`chain-col-head champ-head ${championName ? 'active' : ''}`}
              style={{ width: dims.champWidth }}
            >
              <div className="chain-col-head-left">
                <strong className="tabular-nums">1</strong>
                <small>Kubok</small>
              </div>
              <span>Chempion</span>
            </div>
          </div>

          <div className="chain-canvas" style={{ height: totalHeight }}>
            {rounds.map((round, rIdx) => {
              const prevRound = rIdx > 0 ? rounds[rIdx - 1] : null;
              const prevEntryCount = prevRound?.entryCount ?? round.entryCount * 2;
              // Earlier winners are locked: the next round is already built from them.
              const isLatestRound = bracket?.rounds.length === rIdx + 1;
              const canPickInRound = Boolean(onPickWinner) && isLatestRound && !disabled;

              return (
                <div key={round.roundNumber} className="chain-round-wrap">
                  <div className="chain-col" style={{ width: dims.colWidth, height: totalHeight }}>
                    {round.matches.map((m, mIdx) => {
                      const top = (yCenters[rIdx][mIdx] ?? dims.cardHeight / 2) - dims.cardHeight / 2;
                      const seedA = String(m.matchNumber * 2 - 1).padStart(2, '0');
                      const seedB = String(m.matchNumber * 2).padStart(2, '0');

                      const labelA =
                        m.a ||
                        (rIdx === 0
                          ? `${seedA}-o‘rin · Jamoa/Sportchi`
                          : m.isBye
                            ? 'Raqibsiz o‘tuvchi'
                            : `${prevEntryCount}/1 #${mIdx * 2 + 1} g‘olibi`);
                      const labelB = m.b
                        ? m.b
                        : m.isBye
                          ? 'BYE · Avtomatik o‘tdi'
                          : rIdx === 0
                            ? `${seedB}-o‘rin · Jamoa/Sportchi`
                            : `${prevEntryCount}/1 #${mIdx * 2 + 2} g‘olibi`;

                      const canPick = canPickInRound && !m.isBye && Boolean(m.a) && Boolean(m.b);
                      const aIsWinner = Boolean(m.winner && m.winner === m.a);
                      const bIsWinner = Boolean(m.winner && m.winner === m.b);

                      return (
                        <div
                          key={m.id}
                          className={`chain-match ${m.winner ? 'has-winner' : ''} ${m.isBye ? 'is-bye' : ''} ${m.a && m.b ? 'populated' : ''}`}
                          style={{ top, height: dims.cardHeight }}
                        >
                          {canPick ? (
                            <button
                              type="button"
                              className={`chain-slot clickable ${aIsWinner ? 'winner' : ''}`}
                              onClick={() => m.a && onPickWinner?.(m.id, m.a)}
                              title={`${m.a} ni g‘olib sifatida belgilash`}
                            >
                              <em className="chain-seed tabular-nums">
                                {rIdx === 0 ? seedA : `M${m.matchNumber}`}
                              </em>
                              <span className={!m.a ? 'placeholder' : ''}>{labelA}</span>
                              <b className="tabular-nums">
                                {aIsWinner ? <Check size={14} /> : m.isBye ? 'BYE' : m.scoreA ?? '→'}
                              </b>
                            </button>
                          ) : (
                            <div className={`chain-slot ${aIsWinner ? 'winner' : ''}`}>
                              <em className="chain-seed tabular-nums">
                                {rIdx === 0 ? seedA : `M${m.matchNumber}`}
                              </em>
                              <span className={!m.a ? 'placeholder' : ''}>{labelA}</span>
                              <b className="tabular-nums">
                                {aIsWinner ? <Check size={14} /> : m.isBye && m.a ? 'BYE' : m.scoreA ?? '—'}
                              </b>
                            </div>
                          )}

                          {canPick ? (
                            <button
                              type="button"
                              className={`chain-slot clickable ${bIsWinner ? 'winner' : ''}`}
                              onClick={() => m.b && onPickWinner?.(m.id, m.b)}
                              title={`${m.b} ni g‘olib sifatida belgilash`}
                            >
                              <em className="chain-seed tabular-nums">
                                {rIdx === 0 ? seedB : `M${m.matchNumber}`}
                              </em>
                              <span className={!m.b ? 'placeholder' : ''}>{labelB}</span>
                              <b className="tabular-nums">
                                {bIsWinner ? <Check size={14} /> : m.scoreB ?? '→'}
                              </b>
                            </button>
                          ) : (
                            <div className={`chain-slot ${bIsWinner ? 'winner' : ''}`}>
                              <em className="chain-seed tabular-nums">
                                {rIdx === 0 ? seedB : `M${m.matchNumber}`}
                              </em>
                              <span className={!m.b ? 'placeholder' : ''}>{labelB}</span>
                              <b className="tabular-nums">
                                {bIsWinner ? <Check size={14} /> : m.isBye ? '—' : m.scoreB ?? '—'}
                              </b>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {rIdx < rounds.length - 1 ? (
                    <svg
                      className="chain-connectors"
                      width={dims.connWidth}
                      height={totalHeight}
                      viewBox={`0 0 ${dims.connWidth} ${totalHeight}`}
                      aria-hidden="true"
                    >
                      {rounds[rIdx + 1].matches.map((next, nextIdx) => {
                        const targetY = yCenters[rIdx + 1][nextIdx];
                        // A fair bye can move a winner to another match, so follow the name first.
                        const feederOf = (name: string | null, fallback: number) => {
                          if (!name || round.matches[fallback]?.winner === name) return fallback;
                          const found = round.matches.findIndex((m) => m.winner === name);
                          return found >= 0 ? found : fallback;
                        };
                        const idxA = feederOf(next.a, 2 * nextIdx);
                        const idxB = feederOf(next.b, 2 * nextIdx + 1);
                        const yA = yCenters[rIdx][idxA];
                        const yB = yCenters[rIdx][idxB];
                        const midX = dims.connWidth / 2;

                        if (typeof yB !== 'number') {
                          const litA = Boolean(next.a);
                          const turnX = midX + 10;
                          return (
                            <path
                              key={`c-${rIdx}-${nextIdx}`}
                              d={yA === targetY ? `M 0 ${yA} H ${dims.connWidth}` : `M 0 ${yA} H ${turnX} V ${targetY} H ${dims.connWidth}`}
                              className={litA ? 'chain-line lit' : 'chain-line'}
                            />
                          );
                        }

                        const litA = Boolean(next.a);
                        const litB = Boolean(next.b);
                        const litOut = litA || litB;

                        return (
                          <g key={`c-${rIdx}-${nextIdx}`}>
                            <path
                              d={`M 0 ${yA} H ${midX - 4} Q ${midX} ${yA} ${midX} ${yA + (targetY > yA ? 4 : -4)} V ${targetY}`}
                              className={litA ? 'chain-line lit' : 'chain-line'}
                            />
                            <path
                              d={`M 0 ${yB} H ${midX - 4} Q ${midX} ${yB} ${midX} ${yB + (targetY > yB ? 4 : -4)} V ${targetY}`}
                              className={litB ? 'chain-line lit' : 'chain-line'}
                            />
                            <path
                              d={`M ${midX} ${targetY} H ${dims.connWidth}`}
                              className={litOut ? 'chain-line lit' : 'chain-line'}
                            />
                          </g>
                        );
                      })}
                    </svg>
                  ) : (
                    <svg
                      className="chain-connectors"
                      width={dims.connWidth}
                      height={totalHeight}
                      viewBox={`0 0 ${dims.connWidth} ${totalHeight}`}
                      aria-hidden="true"
                    >
                      <path
                        d={`M 0 ${champY} H ${dims.connWidth}`}
                        className={championName ? 'chain-line lit' : 'chain-line'}
                      />
                    </svg>
                  )}
                </div>
              );
            })}

            <div className="chain-col" style={{ width: dims.champWidth, height: totalHeight }}>
              <div
                className={`chain-champion-card ${championName ? 'crowned' : ''}`}
                style={{ top: champY - Math.max(dims.cardHeight, 92) / 2, height: Math.max(dims.cardHeight, 92) }}
              >
                <div className="chain-champ-emblem">
                  {championName ? <Trophy size={26} /> : <Award size={26} />}
                </div>
                <div>
                  <small>1 · CHEMPION KUBOGI</small>
                  <strong>{championName || 'Final g‘olibi'}</strong>
                  <span>{championName ? 'Turnir chempioni' : 'Barcha bosqichlar yakuni'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const ChainedBracket = memo(ChainedBracketBase);
export default ChainedBracket;
