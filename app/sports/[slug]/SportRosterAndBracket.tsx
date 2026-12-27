'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, Search, Trophy, Users } from 'lucide-react';
import { getStageSteps, type TournamentBracket } from '@/lib/bracket';
import ChainedBracket from '@/components/ChainedBracket';
import SportInsightsSection from '@/components/SportInsightsSection';
import type { SportScheduleEntry } from '@/lib/sport-insights';

type ParticipantItem = {
  id: string;
  seed: number;
  name: string;
  faculty: string;
  course: number | null;
};

type TournamentData = {
  id: string;
  name: string;
  status: string;
  sport?: { slug: string; nameUz: string; isTeam: boolean };
};

const STATUS_UZ: Record<string, string> = {
  DRAFT: 'Qoralama',
  REGISTRATION_OPEN: 'Ro‘yxat ochiq',
  REGISTRATION_CLOSED: 'Ro‘yxat yopiq',
  DRAW_READY: 'Qur’aga tayyor',
  DRAW_COMPLETED: 'Qur’a yakunlandi',
  IN_PROGRESS: 'Jarayonda',
  COMPLETED: 'Yakunlangan',
};

export default function SportRosterAndBracket({
  slug,
  sportName,
  resultLabel,
  isTeam,
  initialTournament,
  initialBracket,
  initialParticipants,
  initialSchedules,
  initialNowMs,
}: {
  slug: string;
  sportName: string;
  resultLabel: string;
  isTeam: boolean;
  initialTournament: TournamentData | null;
  initialBracket: TournamentBracket | null;
  initialParticipants: ParticipantItem[];
  initialSchedules: SportScheduleEntry[];
  initialNowMs: number;
}) {
  const [tournament] = useState<TournamentData | null>(initialTournament);
  const [bracket] = useState<TournamentBracket | null>(initialBracket);
  const [participants] = useState<ParticipantItem[]>(initialParticipants);
  const [query, setQuery] = useState('');

  const filteredParticipants = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter(
      (p) => p.name.toLowerCase().includes(q) || p.faculty.toLowerCase().includes(q),
    );
  }, [participants, query]);

  const activeEntryCount = bracket
    ? bracket.champion
      ? 1
      : (bracket.rounds[bracket.rounds.length - 1]?.entryCount ?? participants.length)
    : participants.length;

  const entryTotal = bracket?.totalEntries ?? participants.length;
  const stageSteps = getStageSteps(entryTotal);

  return (
    <div className="sport-live-wrap">
      <div className="detail-panel sport-tournament-panel">
        <div className="sport-tournament-head">
          <div>
            <div className="eyebrow">FAOL TURNIR HOLATI</div>
            <h2>{tournament?.name || 'Hozircha turnir e’lon qilinmagan'}</h2>
            <p className="sport-meta-line">
              {tournament && (
                <>
                  <span>{STATUS_UZ[tournament.status] || tournament.status}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="tabular-nums">{participants.length} tasdiqlangan {isTeam ? 'jamoa' : 'sportchi'}</span>
              {bracket?.champion && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="gold-text">Chempion: {bracket.champion}</span>
                </>
              )}
            </p>
          </div>
          <a className="btn gold" href="/#notifications">
            Xabarnoma va eslatmalar
          </a>
        </div>

        {entryTotal >= 2 && (
        <div className="stage-track" aria-label="Bosqichlar tartibi">
          {stageSteps.map((count, idx) => {
            const isCurrent = activeEntryCount === count || (count === 1 && Boolean(bracket?.champion));
            const isPassed = Boolean(bracket?.champion) ? count > 1 : activeEntryCount < count;
            return (
              <div className="stage-node-wrap" key={count}>
                <div className={`stage-node tabular-nums ${isCurrent ? 'active' : isPassed ? 'passed' : ''}`}>
                  <strong>{count === 1 ? '1' : `${count}/1`}</strong>
                  <small>{count === 1 ? 'Chempion' : count === 2 ? 'Final' : `${Math.ceil(count / 2)} juft`}</small>
                </div>
                {idx < stageSteps.length - 1 && <span className="stage-arrow">→</span>}
              </div>
            );
          })}
        </div>
        )}
      </div>

      <SportInsightsSection
        sportSlug={slug}
        sportName={sportName}
        isTeam={isTeam}
        resultLabel={resultLabel}
        bracket={bracket}
        participants={participants}
        schedules={initialSchedules}
        initialNowMs={initialNowMs}
        layout="full"
      />

      <div className="detail-panel sport-bracket-panel">
        <div className="panel-head-row">
          <div>
            <div className="eyebrow">OLIMPIYA SETKASI</div>
            <h2>Turnir <em>bosqichlari</em></h2>
          </div>
          <span className="sport-meta-line tabular-nums">
            <CalendarDays size={14} />{' '}
            {bracket ? `${bracket.rounds.length} ta bosqich faol` : 'Qur’a hali o‘tkazilmagan'}
          </span>
        </div>

        {bracket?.champion && (
          <div className="champion-banner">
            <Trophy size={22} />
            <div>
              <small>TURNIR CHEMPIONI</small>
              <strong>{bracket.champion}</strong>
            </div>
          </div>
        )}
        <ChainedBracket
          bracket={bracket}
          totalEntries={entryTotal}
          maxHeight={640}
        />
      </div>

      <div className="detail-panel sport-roster-panel">
        <div className="panel-head-row">
          <div>
            <div className="eyebrow">TASDIQLANGAN RO‘YXAT</div>
            <h2>
              {isTeam ? 'Ishtirokchi jamoalar' : 'Ishtirokchi sportchilar'}{' '}
              <span className="tabular-nums">({participants.length})</span>
            </h2>
          </div>
          <div className="roster-search">
            <Search size={14} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isTeam ? 'Jamoa yoki fakultet...' : 'Sportchi yoki fakultet...'}
            />
          </div>
        </div>

        <div className="roster-grid">
          {filteredParticipants.map((p) => (
            <div className="roster-item" key={p.id}>
              <span className="roster-seed tabular-nums">{String(p.seed).padStart(2, '0')}</span>
              <div className="roster-info">
                <b>{p.name}</b>
                <small>
                  {p.faculty}
                  {p.course ? ` · ${p.course}-kurs` : ''}
                </small>
              </div>
              <Users size={14} className="roster-icon" />
            </div>
          ))}
          {filteredParticipants.length === 0 && (
            <p className="muted">Qidiruv bo‘yicha ishtirokchi topilmadi.</p>
          )}
        </div>
      </div>
    </div>
  );
}
