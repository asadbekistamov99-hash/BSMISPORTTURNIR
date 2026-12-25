'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Filter, PieChart as PieChartIcon, RotateCcw, Trophy } from 'lucide-react';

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

export type AthleteAnalyticsPayload = {
  facultyStats: FacultyAnalyticsRow[];
  facultyBySport: Record<string, FacultyAnalyticsRow[]>;
  sportStats: SportAnalyticsRow[];
  totalPlatformParticipants: number;
  totalPlatformMatchesCompleted: number;
  totalPlatformMedals: number;
};

type PersonalStatsInput = {
  tournamentsCount: number;
  approvedCount: number;
  winsCount: number;
  lossesCount: number;
  gold: number;
  silver: number;
  bronze: number;
  customAchievementsCount: number;
  earnedBadgesCount: number;
};

type FacultyMetric = 'participants' | 'wins' | 'medals';
type AchievementChartMode = 'facultyShare' | 'personal';
type SportChartMode = 'participants' | 'matches';

type Props = {
  analytics: AthleteAnalyticsPayload | null;
  loading: boolean;
  userFaculty: string;
  personalStats: PersonalStatsInput;
};

const PALETTE = ['#d4af37', '#60a5fa', '#49d987', '#f59e0b', '#a78bfa', '#38bdf8', '#fb7185', '#cbd5e1'];

const METRIC_META: Record<FacultyMetric, { label: string; color: string; unit: string }> = {
  participants: { label: 'Ishtirokchilar', color: '#60a5fa', unit: 'nafar' },
  wins: { label: 'G‘alabalar', color: '#49d987', unit: 'ta' },
  medals: { label: 'Medallar', color: '#d4af37', unit: 'ta' },
};

function normalizeFacultyMatch(a: string, b: string): boolean {
  const cleanA = a.toLowerCase().replace(/fakulteti|ishi|talabalar/g, '').trim();
  const cleanB = b.toLowerCase().replace(/fakulteti|ishi|talabalar/g, '').trim();
  if (!cleanA || !cleanB) return false;
  return cleanA === cleanB || cleanA.includes(cleanB) || cleanB.includes(cleanA);
}

type TooltipPayloadItem = {
  name?: string;
  value?: number;
  color?: string;
  payload?: Record<string, unknown>;
};

function FacultyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as unknown as FacultyAnalyticsRow | undefined;
  if (!row) return null;

  return (
    <div className="analytics-tooltip">
      <strong>{row.faculty}</strong>
      <div className="analytics-tooltip-rows">
        <div>
          <span>Ishtirokchilar</span>
          <b className="tabular-nums">{row.participants}</b>
        </div>
        <div>
          <span>G‘alabalar / Mag‘lubiyatlar</span>
          <b className="tabular-nums">
            {row.wins} / {row.losses}
          </b>
        </div>
        <div>
          <span>G‘alaba foizi</span>
          <b className="tabular-nums">{row.winRate}%</b>
        </div>
        <div>
          <span>Medallar (O / K / B)</span>
          <b className="tabular-nums">
            {row.gold} / {row.silver} / {row.bronze}
          </b>
        </div>
      </div>
    </div>
  );
}

function GenericTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const firstPayload = payload[0]?.payload;
  const displayTitle =
    (typeof firstPayload?.fullLabel === 'string' && firstPayload.fullLabel) ||
    (typeof firstPayload?.faculty === 'string' && firstPayload.faculty) ||
    (typeof firstPayload?.sportName === 'string' && firstPayload.sportName) ||
    label ||
    '';

  return (
    <div className="analytics-tooltip">
      {displayTitle && <strong>{displayTitle}</strong>}
      <div className="analytics-tooltip-rows">
        {payload.map((entry, idx) => (
          <div key={`${entry.name || 'val'}-${idx}`}>
            <span>
              <i style={{ background: entry.color || '#d4af37' }} />
              {entry.name || 'Qiymat'}
            </span>
            <b className="tabular-nums">{entry.value ?? 0}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AthleteAnalyticsCharts({
  analytics,
  loading,
  userFaculty,
  personalStats,
}: Props) {
  const [mounted, setMounted] = useState(false);
  const [selectedSport, setSelectedSport] = useState<string>('ALL');
  const [metric, setMetric] = useState<FacultyMetric>('participants');
  const [achievementMode, setAchievementMode] = useState<AchievementChartMode>('facultyShare');
  const [sportMode, setSportMode] = useState<SportChartMode>('participants');
  const [selectedFaculty, setSelectedFaculty] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const activeSportLabel = useMemo(() => {
    if (selectedSport === 'ALL') return 'Barcha sport turlari';
    return analytics?.sportStats.find((s) => s.sportSlug === selectedSport)?.sportName || selectedSport;
  }, [analytics?.sportStats, selectedSport]);

  const rawFacultyRows = useMemo(() => {
    if (!analytics) return [];
    if (selectedSport === 'ALL') return analytics.facultyStats;
    return analytics.facultyBySport[selectedSport] ?? [];
  }, [analytics, selectedSport]);

  const facultyChartData = useMemo(() => {
    return [...rawFacultyRows].sort(
      (a, b) => b[metric] - a[metric] || b.participants - a.participants || a.faculty.localeCompare(b.faculty),
    );
  }, [rawFacultyRows, metric]);

  const hasAnyMetricValue = useMemo(
    () => facultyChartData.some((row) => row[metric] > 0),
    [facultyChartData, metric],
  );

  const selectedFacultyRow = useMemo(() => {
    if (!selectedFaculty) return null;
    return facultyChartData.find((r) => r.faculty === selectedFaculty) ?? null;
  }, [facultyChartData, selectedFaculty]);

  const shareByMedals = useMemo(
    () => rawFacultyRows.some((r) => r.medals > 0),
    [rawFacultyRows],
  );

  const donutData = useMemo(() => {
    const key: 'medals' | 'participants' = shareByMedals ? 'medals' : 'participants';
    return [...rawFacultyRows]
      .filter((r) => r[key] > 0)
      .sort((a, b) => b[key] - a[key])
      .map((row) => ({
        name: row.shortName,
        faculty: row.faculty,
        value: row[key],
      }));
  }, [rawFacultyRows, shareByMedals]);

  const personalChartData = useMemo(
    () => [
      { label: 'Arizalar', fullLabel: 'Turnir arizalari', value: personalStats.tournamentsCount, fill: '#60a5fa' },
      { label: 'Tasdiq.', fullLabel: 'Tasdiqlangan arizalar', value: personalStats.approvedCount, fill: '#38bdf8' },
      { label: 'G‘alaba', fullLabel: 'Tasdiqlangan g‘alabalar', value: personalStats.winsCount, fill: '#49d987' },
      { label: 'Oltin', fullLabel: 'Oltin medal (1-o‘rin)', value: personalStats.gold, fill: '#d4af37' },
      { label: 'Kumush', fullLabel: 'Kumush medal (2-o‘rin)', value: personalStats.silver, fill: '#cbd5e1' },
      { label: 'Bronza', fullLabel: 'Bronza medal (3-o‘rin)', value: personalStats.bronze, fill: '#d97706' },
      { label: 'Yutuq', fullLabel: 'Shaxsiy yutuqlar', value: personalStats.customAchievementsCount, fill: '#f4d77d' },
      { label: 'Nishon', fullLabel: 'Olingan nishonlar', value: personalStats.earnedBadgesCount, fill: '#a78bfa' },
    ],
    [personalStats],
  );

  const sportChartData = useMemo(() => {
    if (!analytics?.sportStats) return [];
    return analytics.sportStats.map((s) => ({
      ...s,
      shortSport: s.sportName.length > 13 ? `${s.sportName.slice(0, 12)}…` : s.sportName,
    }));
  }, [analytics?.sportStats]);

  const handleResetFilters = () => {
    setSelectedSport('ALL');
    setSelectedFaculty(null);
    setMetric('participants');
  };

  const hasActiveFilter = selectedSport !== 'ALL' || selectedFaculty !== null;

  if (loading && !analytics) {
    return (
      <section className="analytics-section" aria-label="Statistika grafiklari yuklanmoqda">
        <div className="analytics-grid">
          <div className="profile-panel analytics-skeleton" />
          <div className="profile-panel analytics-skeleton" />
        </div>
        <div className="profile-panel analytics-skeleton wide" />
      </section>
    );
  }

  return (
    <section className="analytics-section" aria-label="Fakultetlar va yutuqlar statistikasi">
      <div className="analytics-toolbar">
        <div className="analytics-toolbar-title">
          <h2>
            Fakultetlar va <em>yutuqlar statistikasi</em>
          </h2>
          <p className="muted">
            {activeSportLabel}
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{analytics?.totalPlatformParticipants ?? 0}</span> tasdiqlangan ishtirokchi
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{analytics?.totalPlatformMatchesCompleted ?? 0}</span> yakunlangan o‘yin
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{analytics?.totalPlatformMedals ?? 0}</span> medal
          </p>
        </div>

        <div className="analytics-controls">
          <label className="analytics-filter-select">
            <Filter size={14} aria-hidden="true" />
            <span className="sr-only">Sport turini tanlang</span>
            <select
              value={selectedSport}
              onChange={(e) => {
                setSelectedSport(e.target.value);
                setSelectedFaculty(null);
              }}
            >
              <option value="ALL">
                Barcha sport turlari ({analytics?.sportStats.length ?? 0})
              </option>
              {(analytics?.sportStats ?? []).map((s) => (
                <option key={s.sportSlug} value={s.sportSlug}>
                  {s.sportName}
                </option>
              ))}
            </select>
          </label>

          {hasActiveFilter && (
            <button
              type="button"
              className="btn outline compact-btn analytics-reset-btn"
              onClick={handleResetFilters}
            >
              <RotateCcw size={14} /> Tozalash
            </button>
          )}
        </div>
      </div>

      <div className="analytics-grid">
        {/* Panel 1: Faculties Distribution */}
        <article className="profile-panel analytics-card">
          <div className="profile-panel-head analytics-card-head">
            <div>
              <h3>
                <BarChart3 size={17} className="gold-text" /> Fakultetlar bo‘yicha taqsimot
              </h3>
              <small className="muted">
                {userFaculty
                  ? `Sizning fakultetingiz (${userFaculty}) oltin hoshiya bilan ajratilgan.`
                  : 'Batafsil ko‘rish uchun ustunni bosing.'}
              </small>
            </div>
            <div className="analytics-segmented" role="tablist" aria-label="Fakultet ko‘rsatkichi">
              {(['participants', 'wins', 'medals'] as FacultyMetric[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={metric === key}
                  className={metric === key ? 'active' : ''}
                  onClick={() => setMetric(key)}
                >
                  {METRIC_META[key].label}
                </button>
              ))}
            </div>
          </div>

          {!mounted ? (
            <div className="analytics-chart-placeholder" />
          ) : facultyChartData.length === 0 ? (
            <div className="analytics-empty">
              <p>Tanlangan sport turi bo‘yicha fakultet ma’lumotlari topilmadi.</p>
            </div>
          ) : !hasAnyMetricValue ? (
            <div className="analytics-empty">
              <Trophy size={22} className="gold-text" />
              <p>
                {activeSportLabel} bo‘yicha hali {METRIC_META[metric].label.toLowerCase()} qayd etilmagan.
              </p>
              <small className="muted">
                Ishtirokchilarni ko‘rish uchun «Ishtirokchilar» bo‘limiga o‘ting.
              </small>
              <button
                type="button"
                className="btn outline compact-btn"
                onClick={() => setMetric('participants')}
              >
                Ishtirokchilarni ko‘rish
              </button>
            </div>
          ) : (
            <div className="analytics-chart-box">
              <ResponsiveContainer width="100%" height={290} minWidth={0}>
                <BarChart
                  data={facultyChartData}
                  margin={{ top: 12, right: 12, left: -12, bottom: 18 }}
                  onClick={(state) => {
                    const idx =
                      typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                    const clicked = idx >= 0 ? facultyChartData[idx] : undefined;
                    if (clicked) {
                      setSelectedFaculty((prev) => (prev === clicked.faculty ? null : clicked.faculty));
                    }
                  }}
                >
                  <CartesianGrid stroke="#294158" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="shortName"
                    tick={{ fill: '#b2c2d6', fontSize: 12 }}
                    axisLine={{ stroke: '#294158' }}
                    tickLine={false}
                    interval={0}
                    angle={-18}
                    textAnchor="end"
                    height={52}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#b2c2d6', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(212, 175, 55, 0.08)' }}
                    content={<FacultyTooltip />}
                  />
                  <Bar
                    dataKey={metric}
                    name={METRIC_META[metric].label}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={46}
                    style={{ cursor: 'pointer' }}
                  >
                    {facultyChartData.map((entry) => {
                      const isUserFac = Boolean(userFaculty) && normalizeFacultyMatch(entry.faculty, userFaculty);
                      const isSelected = selectedFaculty === entry.faculty;
                      const dimmed = selectedFaculty !== null && !isSelected;
                      return (
                        <Cell
                          key={entry.faculty}
                          fill={isSelected ? '#d4af37' : isUserFac ? '#f4d77d' : METRIC_META[metric].color}
                          stroke={isUserFac || isSelected ? '#f4d77d' : 'transparent'}
                          strokeWidth={isUserFac || isSelected ? 1.5 : 0}
                          fillOpacity={dimmed ? 0.35 : 0.92}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {selectedFacultyRow && (
            <div className="analytics-selected-bar">
              <div>
                <strong>{selectedFacultyRow.faculty}</strong>
                <span className="muted tabular-nums">
                  {selectedFacultyRow.participants} ishtirokchi · {selectedFacultyRow.wins} g‘alaba ·{' '}
                  {selectedFacultyRow.losses} mag‘lubiyat ({selectedFacultyRow.winRate}%) ·{' '}
                  {selectedFacultyRow.gold}O / {selectedFacultyRow.silver}K / {selectedFacultyRow.bronze}B
                </span>
              </div>
              <button
                type="button"
                className="text-link"
                onClick={() => setSelectedFaculty(null)}
              >
                Tanlovni tozalash
              </button>
            </div>
          )}
        </article>

        {/* Panel 2: Achievements & Share Donut */}
        <article className="profile-panel analytics-card">
          <div className="profile-panel-head analytics-card-head">
            <div>
              <h3>
                <PieChartIcon size={17} className="gold-text" /> Yutuqlar va ulush
              </h3>
              <small className="muted">
                {achievementMode === 'personal'
                  ? 'Shaxsiy natijalaringiz, medallaringiz va nishonlaringiz.'
                  : shareByMedals
                    ? 'Fakultetlarning umumiy medal ulushi.'
                    : 'Hali final natijalari yo‘q — fakultet ishtiroki ko‘rsatilmoqda.'}
              </small>
            </div>
            <div className="analytics-segmented" role="tablist" aria-label="Yutuqlar ko‘rinishi">
              <button
                type="button"
                role="tab"
                aria-selected={achievementMode === 'facultyShare'}
                className={achievementMode === 'facultyShare' ? 'active' : ''}
                onClick={() => setAchievementMode('facultyShare')}
              >
                Ulush
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={achievementMode === 'personal'}
                className={achievementMode === 'personal' ? 'active' : ''}
                onClick={() => setAchievementMode('personal')}
              >
                Shaxsiy
              </button>
            </div>
          </div>

          {!mounted ? (
            <div className="analytics-chart-placeholder" />
          ) : achievementMode === 'facultyShare' ? (
            donutData.length === 0 ? (
              <div className="analytics-empty">
                <p>Ulush grafigi uchun ma’lumot topilmadi.</p>
              </div>
            ) : (
              <div className="analytics-chart-box">
                <ResponsiveContainer width="100%" height={290} minWidth={0}>
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="46%"
                      innerRadius={62}
                      outerRadius={96}
                      paddingAngle={2}
                      stroke="#071321"
                      strokeWidth={2}
                      onClick={(_, index) => {
                        const fac = typeof index === 'number' ? donutData[index]?.faculty ?? null : null;
                        if (fac) {
                          setSelectedFaculty((prev) => (prev === fac ? null : fac));
                        }
                      }}
                    >
                      {donutData.map((item, idx) => {
                        const isSelected = selectedFaculty === item.faculty;
                        const dimmed = selectedFaculty !== null && !isSelected;
                        return (
                          <Cell
                            key={item.faculty}
                            fill={PALETTE[idx % PALETTE.length]}
                            fillOpacity={dimmed ? 0.35 : 0.95}
                            style={{ cursor: 'pointer' }}
                          />
                        );
                      })}
                    </Pie>
                    <Tooltip content={<GenericTooltip />} />
                    <Legend
                      verticalAlign="bottom"
                      iconType="circle"
                      iconSize={9}
                      wrapperStyle={{ fontSize: 12, color: '#b2c2d6', paddingTop: 6 }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )
          ) : (
            <div className="analytics-chart-box">
              <ResponsiveContainer width="100%" height={290} minWidth={0}>
                <BarChart
                  data={personalChartData}
                  layout="vertical"
                  margin={{ top: 6, right: 20, left: 10, bottom: 6 }}
                >
                  <CartesianGrid stroke="#294158" strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: '#b2c2d6', fontSize: 12 }}
                    axisLine={{ stroke: '#294158' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={68}
                    tick={{ fill: '#e2e8f0', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(212, 175, 55, 0.08)' }}
                    content={<GenericTooltip />}
                  />
                  <Bar dataKey="value" name="Soni" radius={[0, 4, 4, 0]} maxBarSize={22}>
                    {personalChartData.map((entry) => (
                      <Cell key={entry.label} fill={entry.fill} fillOpacity={0.92} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
      </div>

      {/* Panel 3: Cross-filtering Sport Comparison */}
      <article className="profile-panel analytics-card wide">
        <div className="profile-panel-head analytics-card-head">
          <div>
            <h3>
              <Trophy size={17} className="gold-text" /> Sport turlari kesimida faollik
            </h3>
            <small className="muted">
              Yuqoridagi fakultet grafiklarini filtrlash uchun istalgan sport ustunini bosing.
            </small>
          </div>
          <div className="analytics-segmented" role="tablist" aria-label="Sport grafigi ko‘rinishi">
            <button
              type="button"
              role="tab"
              aria-selected={sportMode === 'participants'}
              className={sportMode === 'participants' ? 'active' : ''}
              onClick={() => setSportMode('participants')}
            >
              Ishtirokchilar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sportMode === 'matches'}
              className={sportMode === 'matches' ? 'active' : ''}
              onClick={() => setSportMode('matches')}
            >
              O‘yinlar jarayoni
            </button>
          </div>
        </div>

        {!mounted ? (
          <div className="analytics-chart-placeholder wide" />
        ) : sportChartData.length === 0 ? (
          <div className="analytics-empty">
            <p>Sport turlari statistikasi mavjud emas.</p>
          </div>
        ) : (
          <div className="analytics-chart-box wide">
            <ResponsiveContainer width="100%" height={270} minWidth={0}>
              <BarChart
                data={sportChartData}
                margin={{ top: 12, right: 16, left: -10, bottom: 18 }}
                onClick={(state) => {
                  const idx =
                    typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                  const clicked = idx >= 0 ? sportChartData[idx] : undefined;
                  if (clicked) {
                    setSelectedSport((prev) => (prev === clicked.sportSlug ? 'ALL' : clicked.sportSlug));
                    setSelectedFaculty(null);
                  }
                }}
              >
                <CartesianGrid stroke="#294158" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="shortSport"
                  tick={{ fill: '#b2c2d6', fontSize: 12 }}
                  axisLine={{ stroke: '#294158' }}
                  tickLine={false}
                  interval={0}
                  angle={-15}
                  textAnchor="end"
                  height={48}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#b2c2d6', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(212, 175, 55, 0.08)' }}
                  content={<GenericTooltip />}
                />
                {sportMode === 'participants' ? (
                  <Bar
                    dataKey="participants"
                    name="Ishtirokchilar"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={48}
                    style={{ cursor: 'pointer' }}
                  >
                    {sportChartData.map((entry) => {
                      const isSelected = selectedSport === entry.sportSlug;
                      const dimmed = selectedSport !== 'ALL' && !isSelected;
                      return (
                        <Cell
                          key={entry.sportSlug}
                          fill={isSelected ? '#d4af37' : '#60a5fa'}
                          fillOpacity={dimmed ? 0.35 : 0.92}
                        />
                      );
                    })}
                  </Bar>
                ) : (
                  <>
                    <Legend
                      verticalAlign="top"
                      align="right"
                      iconType="square"
                      iconSize={10}
                      wrapperStyle={{ fontSize: 12, color: '#b2c2d6', paddingBottom: 6 }}
                    />
                    <Bar
                      dataKey="completedMatches"
                      name="Yakunlangan o‘yinlar"
                      stackId="matches"
                      fill="#49d987"
                      maxBarSize={48}
                      style={{ cursor: 'pointer' }}
                    />
                    <Bar
                      dataKey="remainingMatches"
                      name="Qolgan o‘yinlar"
                      stackId="matches"
                      fill="#294158"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={48}
                      style={{ cursor: 'pointer' }}
                    />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </article>
    </section>
  );
}
