'use client';

import { useState } from 'react';
import type { BracketMatch } from '@/lib/bracket';

const toScore = (value: string) => (value.trim() === '' ? null : Number(value));

export default function MatchScoreCard({
  match: m,
  resultLabel,
  winnerLocked,
  busy,
  onSave,
}: {
  match: BracketMatch;
  resultLabel: string;
  /** The next round is already built from this winner, so only the score may change. */
  winnerLocked: boolean;
  busy: boolean;
  onSave: (winner: string, scoreA: number | null, scoreB: number | null) => void;
}) {
  const [scoreA, setScoreA] = useState(m.scoreA?.toString() ?? '');
  const [scoreB, setScoreB] = useState(m.scoreB?.toString() ?? '');
  const canScore = !m.isBye && Boolean(m.a) && Boolean(m.b);
  const save = (winner: string) => onSave(winner, toScore(scoreA), toScore(scoreB));

  const side = (name: string | null, score: string, setScore: (value: string) => void) => {
    const isWinner = Boolean(m.winner) && m.winner === name;
    return (
      <div className="score-row">
        <button
          type="button"
          disabled={!canScore || winnerLocked || busy}
          className={`pick-side ${isWinner ? 'picked-winner' : ''}`}
          onClick={() => name && save(name)}
        >
          <span>{name || (m.isBye ? 'Avtomatik o‘tdi' : 'TBD')}</span>
          <b>{m.winner && !isWinner ? '—' : m.isBye && !name ? '—' : 'G‘olib'}</b>
        </button>
        {canScore && (
          <input
            type="number"
            min={0}
            step="any"
            inputMode="decimal"
            className="score-input tabular-nums"
            aria-label={`${name} — ${resultLabel}`}
            placeholder="–"
            value={score}
            disabled={busy}
            onChange={(e) => setScore(e.target.value)}
          />
        )}
      </div>
    );
  };

  return (
    <div className="admin-match-card">
      <div className="admin-match-head tabular-nums">
        <span>Uchrashuv #{m.matchNumber}</span>
        <span className={`status ${m.status.toLowerCase()}`}>
          {m.isBye ? 'BYE' : m.status === 'COMPLETED' ? 'YAKUNLANDI' : 'KUTILMOQDA'}
        </span>
      </div>
      <div className="admin-match-sides">
        {side(m.a, scoreA, setScoreA)}
        {side(m.b, scoreB, setScoreB)}
        {canScore && m.winner && (
          <button type="button" className="btn outline" disabled={busy} onClick={() => m.winner && save(m.winner)}>
            Hisobni saqlash
          </button>
        )}
      </div>
    </div>
  );
}
