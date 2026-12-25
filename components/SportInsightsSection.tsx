'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BarChart3, CalendarDays, CheckCircle2, Trophy } from 'lucide-react';
import type { TournamentBracket } from '@/lib/bracket';
import {
  computeSportInsights,
  type SportParticipantEntry,
  type SportScheduleEntry,
} from '@/lib/sport-insights';

type SportInsightsSectionProps = {
  sportSlug: string;
  sportName: string;
  isTeam: boolean;
  resultLabel?: string;
  bracket: TournamentBracket | null;
  participants: SportParticipantEntry[];
  schedules: SportScheduleEntry[];
  initialNowMs: number;
  layout?: 'full' | 'compact';
};

export default function SportInsightsSection({
  sportSlug,
  sportName,
  isTeam,
  resultLabel = 'Natija',
  bracket,
  participants,
  schedules,
  initialNowMs,
  layout = 'full',
}: SportInsightsSectionProps) {
  const [compactTab, setCompactTab] = useState<'today' | 'results' | 'stats'>('today');
  const [matchFilter, setMatchFilter] = useState<'all' | 'upcoming' | 'completed'>('all');

  const insights = useMemo(
    () =>
      computeSportInsights({
        bracket,
        participants,
        schedules,
        nowMs: initialNowMs,
      }),
    [bracket, participants, schedules, initialNowMs],
  );

  const filteredTodayMatches = useMemo(() => {
    if (matchFilter === 'completed') {
      return insights.todayMatches.filter((m) => m.status === 'COMPLETED');
    }
    if (matchFilter === 'upcoming') {
      return insights.todayMatches.filter((m) => m.status !== 'COMPLETED');
    }
    return insights.todayMatches;
  }, [insights.todayMatches, matchFilter]);

  const entityLabel = isTeam ? 'jamoa' : 'sportchi';

  return (
    <div className={`sport-insights ${layout}`}>
      <div className="sport-kpi-strip" aria-label={`${sportName} statistikasi`}>
        <div className="sport-kpi-cell">
          <span>Tasdiqlangan {entityLabel}lar</span>
          <strong className="tabular-nums">{insights.totalParticipants}</strong>
          <small>{insights.facultyBreakdown.length} ta fakultetdan</small>
        </div>
        <div className="sport-kpi-cell">
          <span>Bugungi uchrashuvlar</span>
          <strong className="tabular-nums">{insights.todayMatches.length}</strong>
          <small>
            {insights.todayMatches.length > 0
              ? `${insights.todayMatches[0].timeLabel} – ${insights.todayMatches[insights.todayMatches.length - 1].timeLabel}`
              : 'Jadval bo‘yicha'}
          </small>
        </div>
        <div className="sport-kpi-cell">
          <span>Yakunlangan natijalar</span>
          <strong className="tabular-nums">{insights.totalCompletedMatches}</strong>
          <small>{resultLabel} bo‘yicha qayd etilgan</small>
        </div>
        <div className="sport-kpi-cell">
          <span>Faol bosqich · Jarayon</span>
          <strong className="tabular-nums">
            {insights.activeStageLabel} · {insights.completionPercent}%
          </strong>
          <small className="tabular-nums">
            {insights.pendingMatchesCount} ta navbatdagi juftlik
          </small>
        </div>
      </div>

      {layout === 'compact' ? (
        <div className="sport-insights-panel">
          <div className="insights-panel-bar">
            <div className="insights-tabs" role="tablist" aria-label="Sport bo‘limlari">
              <button
                type="button"
                role="tab"
                aria-selected={compactTab === 'today'}
                className={compactTab === 'today' ? 'active' : ''}
                onClick={() => setCompactTab('today')}
              >
                <CalendarDays size={14} /> Bugungi uchrashuvlar ({insights.todayMatches.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={compactTab === 'results'}
                className={compactTab === 'results' ? 'active' : ''}
                onClick={() => setCompactTab('results')}
              >
                <Trophy size={14} /> Natijalar ({insights.totalCompletedMatches})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={compactTab === 'stats'}
                className={compactTab === 'stats' ? 'active' : ''}
                onClick={() => setCompactTab('stats')}
              >
                <BarChart3 size={14} /> Statistika va fakultetlar
              </button>
            </div>
            <Link className="text-link" href={`/sports/${sportSlug}`}>
              Batafsil sahifa <ArrowRight size={14} />
            </Link>
          </div>

          {compactTab === 'today' && (
            <div className="today-matches-grid">
              {insights.todayMatches.slice(0, 8).map((m) => (
                <div className="today-match-row" key={m.id}>
                  <div className="today-match-time tabular-nums">
                    <b>{m.timeLabel}</b>
                    <span>#{String(m.matchNumber).padStart(2, '0')}</span>
                  </div>
                  <div className="today-match-teams">
                    <div className="today-match-pair">
                      <b className={m.winner === m.teamA ? 'is-winner' : ''}>{m.teamA}</b>
                      <span className="today-vs">
                        {m.status === 'COMPLETED' && m.scoreA !== null && m.scoreB !== null
                          ? `${m.scoreA} : ${m.scoreB}`
                          : 'vs'}
                      </span>
                      <b className={m.winner === m.teamB ? 'is-winner' : ''}>{m.teamB}</b>
                    </div>
                    <small>
                      {m.venue} · {m.roundLabel}
                    </small>
                  </div>
                  <div className="today-match-state">
                    {m.status === 'COMPLETED'
                      ? 'Yakunlandi'
                      : m.status === 'LIVE_SOON'
                        ? 'Yaqinlashmoqda'
                        : 'Bugun rejada'}
                  </div>
                </div>
              ))}
              {insights.todayMatches.length === 0 && (
                <p className="muted">Bugungi kunga belgilangan uchrashuvlar topilmadi.</p>
              )}
            </div>
          )}

          {compactTab === 'results' && (
            <div className="results-list-wrap">
              {insights.completedResults.length > 0 ? (
                <div className="today-matches-grid">
                  {insights.completedResults.slice(0, 8).map((r) => (
                    <div className="today-match-row" key={r.id}>
                      <div className="today-match-time tabular-nums">
                        <b>#{String(r.matchNumber).padStart(2, '0')}</b>
                        <span>{r.roundLabel.split('·')[0].trim()}</span>
                      </div>
                      <div className="today-match-teams">
                        <div className="today-match-pair">
                          <b className={r.winner === r.a ? 'is-winner' : ''}>{r.a}</b>
                          <span className="today-score tabular-nums">
                            {r.scoreA ?? 0} : {r.scoreB ?? 0}
                          </span>
                          <b className={r.winner === r.b ? 'is-winner' : ''}>{r.b}</b>
                        </div>
                        <small>G‘olib: {r.winner}</small>
                      </div>
                      <div className="today-match-state completed">Tasdiqlangan</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="insights-empty">
                  <Trophy size={20} />
                  <div>
                    <strong>Hozircha yakunlangan natijalar yo‘q</strong>
                    <p className="muted">
                      {sportName} musobaqasi bugungi jadval bo‘yicha 36/1 bosqichidan boshlanadi. Natijalar hakam
                      tasdig‘idan so‘ng shu yerda avtomatik ko‘rinadi.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {compactTab === 'stats' && (
            <div className="faculty-stats-grid">
              {insights.facultyBreakdown.map((fac) => (
                <div className="faculty-stat-row" key={fac.faculty}>
                  <div className="faculty-stat-head">
                    <b>{fac.faculty}</b>
                    <span className="tabular-nums">
                      {fac.count} {entityLabel} · {fac.sharePercent}%
                      {fac.wins > 0 ? ` · ${fac.wins} g‘alaba` : ''}
                    </span>
                  </div>
                  <div className="faculty-bar-track">
                    <div className="faculty-bar-fill" style={{ width: `${fac.sharePercent}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="sport-insights-grid">
          <div className="detail-panel">
            <div className="panel-head-row">
              <div>
                <div className="eyebrow">BUGUNGI JADVAL</div>
                <h2>
                  Bugungi <em>uchrashuvlar</em> ({insights.todayMatches.length})
                </h2>
              </div>
              <div className="insights-tabs" role="tablist" aria-label="Uchrashuvlar filtri">
                <button
                  type="button"
                  role="tab"
                  aria-selected={matchFilter === 'all'}
                  className={matchFilter === 'all' ? 'active' : ''}
                  onClick={() => setMatchFilter('all')}
                >
                  Barchasi
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={matchFilter === 'upcoming'}
                  className={matchFilter === 'upcoming' ? 'active' : ''}
                  onClick={() => setMatchFilter('upcoming')}
                >
                  Kutilayotgan
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={matchFilter === 'completed'}
                  className={matchFilter === 'completed' ? 'active' : ''}
                  onClick={() => setMatchFilter('completed')}
                >
                  Natijali
                </button>
              </div>
            </div>

            <div className="today-matches-scroll">
              {filteredTodayMatches.map((m) => (
                <div className="today-match-row" key={m.id}>
                  <div className="today-match-time tabular-nums">
                    <b>{m.timeLabel}</b>
                    <span>#{String(m.matchNumber).padStart(2, '0')}</span>
                  </div>
                  <div className="today-match-teams">
                    <div className="today-match-pair">
                      <b className={m.winner === m.teamA ? 'is-winner' : ''}>{m.teamA}</b>
                      <span className={m.status === 'COMPLETED' ? 'today-score tabular-nums' : 'today-vs'}>
                        {m.status === 'COMPLETED' && m.scoreA !== null && m.scoreB !== null
                          ? `${m.scoreA} : ${m.scoreB}`
                          : 'vs'}
                      </span>
                      <b className={m.winner === m.teamB ? 'is-winner' : ''}>{m.teamB}</b>
                    </div>
                    <small>
                      {m.venue} · {m.roundLabel}
                    </small>
                  </div>
                  <div className={`today-match-state ${m.status === 'COMPLETED' ? 'completed' : ''}`}>
                    {m.status === 'COMPLETED'
                      ? 'Yakunlandi'
                      : m.status === 'LIVE_SOON'
                        ? 'Yaqinlashmoqda'
                        : 'Bugun rejada'}
                  </div>
                </div>
              ))}
              {filteredTodayMatches.length === 0 && (
                <p className="muted">Tanlangan holat bo‘yicha bugungi uchrashuvlar topilmadi.</p>
              )}
            </div>
          </div>

          <div className="sport-side-stack">
            <div className="detail-panel">
              <div className="panel-head-row">
                <div>
                  <div className="eyebrow">QAYD ETILGAN HISOBLAR</div>
                  <h2>
                    O‘yin <em>natijalari</em> ({insights.totalCompletedMatches})
                  </h2>
                </div>
                <span className="sport-meta-line tabular-nums">{resultLabel}</span>
              </div>

              {insights.completedResults.length > 0 ? (
                <div className="today-matches-scroll compact-scroll">
                  {insights.completedResults.map((r) => (
                    <div className="today-match-row" key={r.id}>
                      <div className="today-match-time tabular-nums">
                        <b>#{String(r.matchNumber).padStart(2, '0')}</b>
                        <span>{r.roundLabel.split('·')[0].trim()}</span>
                      </div>
                      <div className="today-match-teams">
                        <div className="today-match-pair">
                          <b className={r.winner === r.a ? 'is-winner' : ''}>{r.a}</b>
                          <span className="today-score tabular-nums">
                            {r.scoreA ?? 0} : {r.scoreB ?? 0}
                          </span>
                          <b className={r.winner === r.b ? 'is-winner' : ''}>{r.b}</b>
                        </div>
                        <small>G‘olib: {r.winner}</small>
                      </div>
                      <CheckCircle2 size={16} className="gold-text" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="insights-empty">
                  <Trophy size={20} />
                  <div>
                    <strong>Natijalar hali kiritilmagan</strong>
                    <p className="muted">
                      Turnir 36/1 bosqichidan boshlanadi. Bugungi o‘yinlar yakunlanishi bilan yakuniy {resultLabel.toLowerCase()} va g‘oliblar shu bo‘limda ko‘rinadi.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="detail-panel">
              <div className="panel-head-row">
                <div>
                  <div className="eyebrow">FAKULTETLAR STATISTIKASI</div>
                  <h2>
                    Ishtirok <em>ulushi</em>
                  </h2>
                </div>
                <span className="sport-meta-line tabular-nums">
                  {insights.totalParticipants} {entityLabel}
                </span>
              </div>

              <div className="faculty-stats-grid single-col">
                {insights.facultyBreakdown.map((fac) => (
                  <div className="faculty-stat-row" key={fac.faculty}>
                    <div className="faculty-stat-head">
                      <b>{fac.faculty}</b>
                      <span className="tabular-nums">
                        {fac.count} {entityLabel} · {fac.sharePercent}%
                        {fac.wins > 0 ? ` · ${fac.wins} g‘alaba` : ''}
                      </span>
                    </div>
                    <div className="faculty-bar-track">
                      <div className="faculty-bar-fill" style={{ width: `${fac.sharePercent}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
