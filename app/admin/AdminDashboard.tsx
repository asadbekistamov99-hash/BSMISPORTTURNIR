'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Play,
  RotateCcw,
  Search,
  Shield,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import { getStageSteps, type BracketRound, type TournamentBracket } from '@/lib/bracket';
import ChainedBracket from '@/components/ChainedBracket';
import { getStatusLabelUz } from '@/lib/notifications';
import { sportRules } from '@/lib/sports';
import {
  canAccessSport,
  getRoleLabelUz,
  hasPermission,
  isValidAdminRole,
  type AdminActor,
} from '@/lib/admin-roles';
import AdminTeamTab from './AdminTeamTab';
import MatchScoreCard from './MatchScoreCard';
import AdminReportsTab from './AdminReportsTab';

type Tournament = {
  id: string;
  name: string;
  status: string;
  sportId?: string;
  approvedCount?: number;
  bracket?: TournamentBracket | null;
  sport: { nameUz: string; slug?: string; isTeam?: boolean };
};

type Registration = {
  id: string;
  tournamentId: string;
  status: string;
  participant: { firstName: string; lastName: string; faculty?: string; course?: number };
  tournament: { name: string };
};

type DrawSession = {
  id: string;
  tournamentId: string;
  status: string;
  snapshot: string[];
  createdAt: string;
  tournament?: { name: string };
  events?: { id: string; pickedName: string; sequence: number }[];
};

type AuditItem = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, any> | null;
  createdAt: string;
};

type MatchDetailParticipant = {
  id: string;
  seed: number;
  name: string;
  faculty: string;
  course: number | null;
};

type SectionKey =
  | 'dashboard'
  | 'tournaments'
  | 'registrations'
  | 'sports'
  | 'matches'
  | 'reports'
  | 'team'
  | 'audit';

const ALL_SECTIONS: { id: SectionKey; label: string }[] = [
  { id: 'dashboard', label: 'Boshqaruv paneli' },
  { id: 'tournaments', label: 'Turnirlar' },
  { id: 'registrations', label: 'Ro‘yxatdan o‘tishlar' },
  { id: 'sports', label: 'Sport turlari' },
  { id: 'matches', label: 'Uchrashuvlar' },
  { id: 'reports', label: 'Hisobotlar' },
  { id: 'team', label: 'Admin jamoasi' },
  { id: 'audit', label: 'Audit log' },
];

const statusOptions = [
  ['DRAFT', 'Qoralama'],
  ['REGISTRATION_OPEN', 'Ro‘yxat ochiq'],
  ['REGISTRATION_CLOSED', 'Ro‘yxat yopiq'],
  ['DRAW_READY', 'Qur’aga tayyor'],
  ['IN_PROGRESS', 'Jarayonda'],
  ['COMPLETED', 'Yakunlangan'],
] as const;


export default function AdminDashboard({ initialActor }: { initialActor: AdminActor }) {
  const actor = initialActor;

  const canViewDashboard = hasPermission(actor, 'viewDashboard');
  const canManageTournaments = hasPermission(actor, 'manageTournaments');
  const canReviewRegistrations = hasPermission(actor, 'reviewRegistrations');
  const canRunDraw = hasPermission(actor, 'runDraw');
  const canScoreMatches = hasPermission(actor, 'scoreMatches');
  const canViewReports = hasPermission(actor, 'viewReports');
  const canManageTeam = hasPermission(actor, 'manageTeam');
  const canViewAudit = hasPermission(actor, 'viewAudit');

  const visibleSections = useMemo(
    () =>
      ALL_SECTIONS.filter((s) => {
        if (s.id === 'dashboard') return canViewDashboard;
        if (s.id === 'tournaments') return canManageTournaments;
        if (s.id === 'registrations') return canReviewRegistrations;
        if (s.id === 'sports') return true;
        if (s.id === 'matches') return canScoreMatches || canRunDraw;
        if (s.id === 'reports') return canViewReports;
        if (s.id === 'team') return canManageTeam;
        if (s.id === 'audit') return canViewAudit;
        return false;
      }),
    [
      canViewDashboard,
      canManageTournaments,
      canReviewRegistrations,
      canScoreMatches,
      canRunDraw,
      canViewReports,
      canManageTeam,
      canViewAudit,
    ],
  );

  const defaultSection: SectionKey = visibleSections[0]?.id ?? 'sports';
  const [section, setSection] = useState<SectionKey>(defaultSection);

  const [items, setItems] = useState<Tournament[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [sports, setSports] = useState<{ slug: string; nameUz: string; isTeam: boolean }[]>(sportRules);
  const [draws, setDraws] = useState<DrawSession[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [menu, setMenu] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [sportId, setSportId] = useState('');

  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [activeBracket, setActiveBracket] = useState<TournamentBracket | null>(null);
  const [activeParticipants, setActiveParticipants] = useState<MatchDetailParticipant[]>([]);
  const [matchBusy, setMatchBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const [regTournamentFilter, setRegTournamentFilter] = useState('ALL');
  const [regStatusFilter, setRegStatusFilter] = useState('ALL');
  const [regSearch, setRegSearch] = useState('');

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const scopedSports = useMemo(
    () => sports.filter((s) => canAccessSport(actor, s.slug)),
    [sports, actor],
  );

  const scopedItems = useMemo(
    () => items.filter((t) => canAccessSport(actor, t.sport?.slug || t.sportId)),
    [items, actor],
  );

  const loadSelectedTournamentDetail = useCallback(async (tournamentId: string) => {
    if (!tournamentId) return;
    try {
      const r = await fetch(`/api/tournaments/${tournamentId}/matches`);
      if (!r.ok) return;
      const data = await r.json();
      setActiveBracket(data.bracket || null);
      setActiveParticipants(Array.isArray(data.participants) ? data.participants : []);
    } catch {
      // Ignore detail fetch error
    }
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([
      fetch('/api/tournaments').then((r) => r.json()).catch(() => []),
      canReviewRegistrations
        ? fetch('/api/registrations')
            .then((r) => (r.status === 401 ? { unauthorized: true } : r.json()))
            .catch(() => [])
        : Promise.resolve([]),
      fetch('/api/sports').then((r) => r.json()).catch(() => ({ sports: sportRules })),
      fetch('/api/draw')
        .then((r) => (r.status === 401 ? { unauthorized: true } : r.ok ? r.json() : []))
        .catch(() => []),
      canViewAudit
        ? fetch('/api/audit')
            .then((r) => (r.ok ? r.json() : []))
            .catch(() => [])
        : Promise.resolve([]),
    ])
      .then(([t, r, s, d, a]) => {
        if (r?.unauthorized || d?.unauthorized) {
          window.location.assign('/admin/login');
          return;
        }
        if (Array.isArray(s?.sports) && s.sports.length > 0) {
          setSports(s.sports);
        } else {
          setSports(sportRules);
        }
        const tList: Tournament[] = Array.isArray(t) ? t : [];
        const allowedTournaments = tList.filter((item) =>
          canAccessSport(actor, item.sport?.slug || item.sportId),
        );
        if (t?.error) {
          setError(t.error);
        } else {
          setItems(tList);
          setSelectedTournamentId((prev) => {
            const targetId =
              prev && allowedTournaments.some((x) => x.id === prev)
                ? prev
                : allowedTournaments[0]?.id || '';
            if (targetId) {
              loadSelectedTournamentDetail(targetId);
            }
            return targetId;
          });
        }
        setRegistrations(Array.isArray(r) ? r : []);
        setDraws(Array.isArray(d) ? d : []);
        setAuditLogs(Array.isArray(a) ? a : []);
      })
      .catch((e) => setError(e.message || 'Ma’lumotlarni yuklashda xatolik'))
      .finally(() => setLoading(false));
  }, [actor, canReviewRegistrations, canViewAudit, loadSelectedTournamentDetail]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (selectedTournamentId) {
      loadSelectedTournamentDetail(selectedTournamentId);
    }
  }, [selectedTournamentId, loadSelectedTournamentDetail]);

  const send = async (url: string, method: 'POST' | 'PATCH', body: object, failMessage: string) => {
    setError('');
    setNotice('');
    setSending(true);
    try {
      const r = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) setError(data.error || failMessage);
      return r.ok;
    } catch {
      setError('Server bilan aloqa o‘rnatilmadi. Natija saqlanganini sahifani yangilab tekshiring.');
      return false;
    } finally {
      setSending(false);
    }
  };

  const create = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!(await send('/api/tournaments', 'POST', { name, sportId }, 'Turnir yaratilmadi'))) return;
    setShowCreate(false);
    setName('');
    setSportId('');
    setNotice('Yangi turnir muvaffaqiyatli yaratildi');
    load();
  };

  const updateStatus = async (id: string, status: string) => {
    if (!(await send(`/api/tournaments/${id}`, 'PATCH', { status }, 'Status yangilanmadi'))) return;
    setNotice('Turnir holati yangilandi');
    load();
  };

  const review = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    const url = `/api/registrations/${id}/review`;
    if (!(await send(url, 'POST', { status }, 'Ariza holatini yangilashda xatolik'))) return;
    setNotice(status === 'APPROVED' ? 'Ariza tasdiqlandi' : 'Ariza rad etildi');
    load();
  };

  const runDraw = async () => {
    if (!selectedTournamentId) return;
    setError('');
    setNotice('');
    setMatchBusy(true);
    try {
      const r = await fetch('/api/draw', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ tournamentId: selectedTournamentId }),
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data.error || 'Qur’a o‘tkazilmadi');
        return;
      }
      setActiveBracket(data.bracket || null);
      setNotice('Qur’a muvaffaqiyatli o‘tkazildi — 1-bosqich juftliklari tayyor!');
      load();
    } catch {
      setError('Server bilan aloqa o‘rnatilmadi. Natija saqlanganini sahifani yangilab tekshiring.');
    } finally {
      setMatchBusy(false);
    }
  };

  const runMatchAction = async (payload: Record<string, any>, successMessage: string) => {
    if (!selectedTournamentId) return;
    const openMatches = currentRound?.matches.filter((m) => !m.winner) ?? [];
    if (payload.action === 'PICK_WINNER' && openMatches.length === 1 && openMatches[0].id === payload.matchId) {
      const consequence =
        currentRound?.matches.length === 1
          ? `${payload.winner} turnir chempioni deb e’lon qilinadi.`
          : 'Bu bosqichning oxirgi o‘yini: keyingi bosqich juftliklari tuziladi va bu bosqich g‘oliblarini keyin o‘zgartirib bo‘lmaydi.';
      if (!window.confirm(`${consequence}\n\nG‘olib: ${payload.winner}. Davom etasizmi?`)) return;
    }
    setError('');
    setNotice('');
    setMatchBusy(true);
    try {
      const r = await fetch(`/api/tournaments/${selectedTournamentId}/matches`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data.error || 'Amal bajarilmadi');
        return;
      }
      setActiveBracket(data.bracket || null);
      setNotice(successMessage);
      load();
    } catch {
      setError('Server bilan aloqa o‘rnatilmadi. Natija saqlanganini sahifani yangilab tekshiring.');
    } finally {
      setMatchBusy(false);
    }
  };

  const logout = async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    window.location.assign('/');
  };

  // The draw adds " (1)", " (2)" to people who share a name.
  const sameNamePeople = activeParticipants.filter((p) => activeBracket?.labels?.[p.id] && / \(\d+\)$/.test(p.name));
  const pendingCount = registrations.filter((r) => r.status === 'PENDING').length;
  const approvedCount = registrations.filter((r) => r.status === 'APPROVED').length;
  const totalBracketApproved = scopedItems.reduce((sum, t) => sum + (t.approvedCount ?? 0), 0);

  const filteredRegistrations = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return registrations.filter((r) => {
      if (regTournamentFilter !== 'ALL' && r.tournamentId !== regTournamentFilter) return false;
      if (regStatusFilter !== 'ALL' && r.status !== regStatusFilter) return false;
      if (q) {
        const full = `${r.participant.firstName} ${r.participant.lastName} ${r.participant.faculty || ''} ${r.tournament.name}`.toLowerCase();
        if (!full.includes(q)) return false;
      }
      return true;
    });
  }, [registrations, regTournamentFilter, regStatusFilter, regSearch]);

  const currentRound = activeBracket?.rounds[activeBracket.rounds.length - 1];
  const activeEntryCount = activeBracket
    ? activeBracket.champion
      ? 1
      : (currentRound?.entryCount ?? activeParticipants.length)
    : activeParticipants.length;
  const entryTotal = activeBracket?.totalEntries ?? activeParticipants.length;
  const stageSteps = getStageSteps(entryTotal);

  const selectedSportSlug = scopedItems.find((t) => t.id === selectedTournamentId)?.sport?.slug;
  const resultLabel = sportRules.find((s) => s.slug === selectedSportSlug)?.resultLabel ?? 'Natija';
  const renderScoreCards = (round: BracketRound, winnerLocked: boolean) => (
    <div className="admin-match-grid">
      {round.matches.map((m) => (
        <MatchScoreCard
          key={`${selectedTournamentId}-${m.id}-${m.scoreA}-${m.scoreB}`}
          match={m}
          resultLabel={resultLabel}
          winnerLocked={winnerLocked}
          busy={matchBusy}
          onSave={(winner, scoreA, scoreB) =>
            runMatchAction(
              { action: 'PICK_WINNER', matchId: m.id, winner, scoreA, scoreB },
              winner === m.winner ? 'Hisob saqlandi' : `${winner} g‘olib deb belgilandi`,
            )
          }
        />
      ))}
    </div>
  );

  const sectionIcon = (id: SectionKey) => {
    switch (id) {
      case 'dashboard':
        return <LayoutDashboard size={17} />;
      case 'tournaments':
        return <Trophy size={17} />;
      case 'registrations':
        return <ClipboardList size={17} />;
      case 'sports':
        return <Users size={17} />;
      case 'matches':
        return <Activity size={17} />;
      case 'reports':
        return <BarChart3 size={17} />;
      case 'team':
        return <UserCheck size={17} />;
      case 'audit':
        return <Shield size={17} />;
    }
  };

  const sportScopeText =
    actor.assignedSports.length === 0
      ? 'Barcha sportlar'
      : actor.assignedSports
          .map((slug) => sports.find((s) => s.slug === slug)?.nameUz || slug)
          .join(', ');

  return (
    <main className="admin-shell">
      <aside className={menu ? 'open' : ''}>
        <div className="brand">
          <img src="/images.jpg" alt="BSMI" />
          <span>
            BSMI <b>ADMIN</b>
          </span>
        </div>

        <div className="admin-actor-card">
          <strong>{actor.fullName}</strong>
          <small>
            {getRoleLabelUz(actor.role)} · @{actor.login}
          </small>
          <span>{sportScopeText}</span>
        </div>

        <div className="admin-nav">
          {visibleSections.map((item) => (
            <button
              type="button"
              className={section === item.id ? 'selected' : ''}
              onClick={() => {
                setSection(item.id);
                setMenu(false);
              }}
              key={item.id}
            >
              {sectionIcon(item.id)} {item.label}
            </button>
          ))}
          <a href="/">
            <ArrowLeft size={17} /> Saytga qaytish
          </a>
        </div>
        <button type="button" className="logout" onClick={logout}>
          <LogOut size={17} /> Chiqish
        </button>
      </aside>

      <section className="admin-main">
        <button type="button" className="admin-menu" onClick={() => setMenu(!menu)} aria-label="Menyu">
          <Menu />
        </button>

        <div className="admin-heading">
          <div>
            <div className="eyebrow">BOSHQARUV MARKAZI</div>
            <h1>
              {ALL_SECTIONS.find((s) => s.id === section)?.label} <em>•</em>
            </h1>
            <p className="muted">
              {getRoleLabelUz(actor.role)} paneli · {sportScopeText}.
            </p>
          </div>
          {canManageTournaments && (section === 'dashboard' || section === 'tournaments') && (
            <button type="button" className="btn gold" onClick={() => setShowCreate(true)}>
              + Yangi turnir
            </button>
          )}
        </div>

        {error && <div className="admin-alert error" role="alert">{error}</div>}
        {notice && <div className="admin-alert success" role="status">{notice}</div>}

        {section === 'dashboard' && canViewDashboard && (
          <>
            <div className="admin-stats">
              <Card icon={<Trophy />} value={String(scopedItems.length)} label="Turnirlar" />
              <Card
                icon={<Users />}
                value={String(canReviewRegistrations ? registrations.length : totalBracketApproved)}
                label={canReviewRegistrations ? 'Arizalar' : 'Ishtirokchilar'}
              />
              <Card icon={<CalendarDays />} value={String(draws.length)} label="Qur’a sessiyasi" />
              <Card
                icon={<CircleCheck />}
                value={String(canReviewRegistrations ? approvedCount : totalBracketApproved)}
                label="Tasdiqlangan"
              />
            </div>
            <div className="admin-grid">
              <Panel
                title="Sport turnirlari"
                actionLabel={canManageTournaments ? 'Barchasi' : undefined}
                onAction={canManageTournaments ? () => setSection('tournaments') : undefined}
              >
                {loading ? (
                  <Empty text="Yuklanmoqda..." />
                ) : scopedItems.length ? (
                  scopedItems.map((t) => (
                    <div className="table-row" key={t.id}>
                      <div>
                        <b>{t.name}</b>
                        <small className="tabular-nums">
                          {t.sport?.nameUz || ''} · {t.approvedCount ?? 0} ta ishtirokchi
                        </small>
                      </div>
                      <span className={`status ${t.status.toLowerCase()}`}>{getStatusLabelUz(t.status)}</span>
                      {(canScoreMatches || canRunDraw) && (
                        <button
                          type="button"
                          className="approve"
                          onClick={() => {
                            setSelectedTournamentId(t.id);
                            setSection('matches');
                          }}
                        >
                          Boshqarish
                        </button>
                      )}
                    </div>
                  ))
                ) : (
                  <Empty text="Turnirlar hali yaratilmagan" />
                )}
              </Panel>
              <Panel title="Tezkor amallar">
                <div className="quick">
                  {(canScoreMatches || canRunDraw) && (
                    <button type="button" onClick={() => setSection('matches')}>
                      <span>Qur’a va bosqichlarni boshqarish</span>
                      <ChevronRight size={15} />
                    </button>
                  )}
                  {canReviewRegistrations && (
                    <button type="button" onClick={() => setSection('registrations')}>
                      <span>
                        Ro‘yxatdan o‘tganlar ({registrations.length} ta · {pendingCount} kutilmoqda)
                      </span>
                      <ChevronRight size={15} />
                    </button>
                  )}
                  {canManageTournaments && (
                    <button type="button" onClick={() => setShowCreate(true)}>
                      <span>+ Yangi turnir yaratish</span>
                      <ChevronRight size={15} />
                    </button>
                  )}
                  {canViewReports && (
                    <button type="button" onClick={() => setSection('reports')}>
                      <span>Hisobotlar va CSV/JSON eksport</span>
                      <ChevronRight size={15} />
                    </button>
                  )}
                  {canManageTeam && (
                    <button type="button" onClick={() => setSection('team')}>
                      <span>Admin jamoasi (Hakam, Yordamchi, Hisobotchi)</span>
                      <ChevronRight size={15} />
                    </button>
                  )}
                  {canViewAudit && (
                    <button type="button" onClick={() => setSection('audit')}>
                      <span>Audit yozuvlarini ko‘rish ({auditLogs.length})</span>
                      <ChevronRight size={15} />
                    </button>
                  )}
                </div>
              </Panel>
            </div>
          </>
        )}

        {section === 'tournaments' && canManageTournaments && (
          <Panel title="Barcha turnirlar" actionLabel="Yangilash" onAction={load}>
            {scopedItems.length ? (
              scopedItems.map((t) => (
                <div className="table-row" key={t.id}>
                  <div>
                    <b>{t.name}</b>
                    <small className="tabular-nums">
                      {t.sport?.nameUz || ''} · {t.approvedCount ?? 0} ta tasdiqlangan
                    </small>
                  </div>
                  <select
                    className="admin-select"
                    aria-label={`${t.name}: holati`}
                    value={t.status}
                    onChange={(e) => updateStatus(t.id, e.target.value)}
                  >
                    {statusOptions.map(([val, label]) => (
                      <option value={val} key={val}>
                        {label}
                      </option>
                    ))}
                    {!statusOptions.some(([val]) => val === t.status) && (
                      <option value={t.status}>{getStatusLabelUz(t.status)}</option>
                    )}
                  </select>
                  {(canScoreMatches || canRunDraw) && (
                    <button
                      type="button"
                      className="approve"
                      onClick={() => {
                        setSelectedTournamentId(t.id);
                        setSection('matches');
                      }}
                    >
                      Qur’a / Setka
                    </button>
                  )}
                </div>
              ))
            ) : (
              <Empty text="Turnirlar hali yaratilmagan" />
            )}
          </Panel>
        )}

        {section === 'registrations' && canReviewRegistrations && (
          <Panel
            title={`Ro‘yxatdan o‘tganlar (${filteredRegistrations.length})`}
            actionLabel="Yangilash"
            onAction={load}
          >
            <div className="admin-filter-bar">
              <div className="roster-search">
                <Search size={14} />
                <input
                  type="search"
                  aria-label="Arizalarni qidirish"
                  value={regSearch}
                  onChange={(e) => setRegSearch(e.target.value)}
                  placeholder="Jamoa, ism yoki fakultet qidirish..."
                />
              </div>
              <select
                className="admin-select"
                aria-label="Turnir bo‘yicha saralash"
                value={regTournamentFilter}
                onChange={(e) => setRegTournamentFilter(e.target.value)}
              >
                <option value="ALL">Barcha turnirlar ({registrations.length})</option>
                {scopedItems.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.name} ({registrations.filter((r) => r.tournamentId === t.id).length})
                  </option>
                ))}
              </select>
              <select
                className="admin-select"
                aria-label="Holat bo‘yicha saralash"
                value={regStatusFilter}
                onChange={(e) => setRegStatusFilter(e.target.value)}
              >
                <option value="ALL">Barcha holatlar</option>
                <option value="APPROVED">Tasdiqlangan</option>
                <option value="PENDING">Kutilmoqda</option>
                <option value="REJECTED">Rad etilgan</option>
              </select>
            </div>

            <div className="admin-scroll-list">
              {filteredRegistrations.length ? (
                filteredRegistrations.map((r) => (
                  <div className="table-row" key={r.id}>
                    <div>
                      <b>
                        {r.participant.firstName} {r.participant.lastName}
                      </b>
                      <small>
                        {r.tournament.name}
                        {r.participant.faculty ? ` · ${r.participant.faculty}` : ''}
                        {r.participant.course ? ` (${r.participant.course}-kurs)` : ''}
                      </small>
                    </div>
                    <span className={`status ${r.status.toLowerCase()}`}>{getStatusLabelUz(r.status)}</span>
                    {r.status === 'PENDING' && (
                      <div className="row-actions">
                        <button
                          type="button"
                          className="approve"
                          disabled={sending}
                          onClick={() => review(r.id, 'APPROVED')}
                        >
                          Tasdiqlash
                        </button>
                        <button
                          type="button"
                          className="reject"
                          disabled={sending}
                          onClick={() => review(r.id, 'REJECTED')}
                        >
                          Rad etish
                        </button>
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <Empty text="Arizalar topilmadi" />
              )}
            </div>
          </Panel>
        )}

        {section === 'sports' && (
          <Panel title={`Sport turlari (${scopedSports.length} ta)`}>
            {scopedSports.map((s) => {
              const t = scopedItems.find((item) => item.sport?.slug === s.slug);
              return (
                <a className="table-row" key={s.slug} href={`/sports/${s.slug}`}>
                  <div>
                    <b>{s.nameUz}</b>
                    <small className="tabular-nums">
                      {s.isTeam ? 'Jamoaviy' : 'Individual'} · {t?.approvedCount ?? 0} ta tasdiqlangan
                    </small>
                  </div>
                  {t ? (
                    <span className={`status ${t.status.toLowerCase()}`}>{getStatusLabelUz(t.status)}</span>
                  ) : (
                    <span className="muted">Turnir yo‘q</span>
                  )}
                  <ChevronRight size={16} />
                </a>
              );
            })}
          </Panel>
        )}

        {section === 'matches' && (canScoreMatches || canRunDraw) && (
          <div className="matches-console">
            <Panel title="Turnir qur’asi va bosqichma-bosqich boshqaruv">
              <div className="draw-launcher">
                <select
                  className="admin-select"
                  aria-label="Turnir"
                  value={selectedTournamentId}
                  onChange={(e) => setSelectedTournamentId(e.target.value)}
                >
                  {scopedItems.map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.name} — {t.approvedCount ?? 0} ta ({t.status})
                    </option>
                  ))}
                </select>

                {!activeBracket ? (
                  canRunDraw && (
                    <button
                      type="button"
                      className="btn gold"
                      disabled={!selectedTournamentId || activeParticipants.length < 2 || matchBusy}
                      onClick={runDraw}
                    >
                      <Play size={15} fill="currentColor" /> Qur’ani boshlash ({activeParticipants.length} →{' '}
                      {Math.ceil(activeParticipants.length / 2)} juftlik)
                    </button>
                  )
                ) : (
                  <>
                    {canRunDraw && (
                      <button
                        type="button"
                        className="btn outline"
                        disabled={matchBusy}
                        onClick={() => setResetOpen(true)}
                      >
                        <RotateCcw size={14} /> Qayta boshlash (0 holatga)
                      </button>
                    )}
                  </>
                )}
              </div>

              {entryTotal >= 2 && (
              <div className="stage-track" aria-label="Bosqichlar tartibi">
                {stageSteps.map((count, idx) => {
                  const isCurrent =
                    activeEntryCount === count || (count === 1 && Boolean(activeBracket?.champion));
                  const isPassed = Boolean(activeBracket?.champion)
                    ? count > 1
                    : activeEntryCount < count;
                  return (
                    <div className="stage-node-wrap" key={count}>
                      <div
                        className={`stage-node tabular-nums ${
                          isCurrent ? 'active' : isPassed ? 'passed' : ''
                        }`}
                      >
                        <strong>{count === 1 ? '1' : `${count}/1`}</strong>
                        <small>
                          {count === 1
                            ? 'Chempion'
                            : count === 2
                              ? 'Final'
                              : `${Math.ceil(count / 2)} juft`}
                        </small>
                      </div>
                      {idx < stageSteps.length - 1 && <span className="stage-arrow">→</span>}
                    </div>
                  );
                })}
              </div>
              )}
            </Panel>

            {activeBracket ? (
              <>
                {activeBracket.champion && (
                  <div className="champion-banner">
                    <Trophy size={24} />
                    <div>
                      <small>TURNIR CHEMPIONI ANIQLANDI</small>
                      <strong>{activeBracket.champion}</strong>
                    </div>
                  </div>
                )}

                {currentRound && canScoreMatches && (
                  <Panel title={`${currentRound.label} — Hisob va g‘olib`}>
                    <p className="score-hint">
                      Avval hisobni ({resultLabel.toLowerCase()}) yozing, keyin g‘olibni bosing. Hisob noma’lum bo‘lsa, bo‘sh
                      qoldiring.
                    </p>
                    {sameNamePeople.length > 0 && (
                      <p className="score-hint">
                        Bir xil ismlar:{' '}
                        {sameNamePeople
                          .map((p) => `${p.name} — ${p.faculty || 'fakulteti yozilmagan'}${p.course ? `, ${p.course}-kurs` : ''}`)
                          .join('; ')}
                      </p>
                    )}
                    {renderScoreCards(currentRound, false)}
                    {activeBracket.rounds.length > 1 && (
                      <details className="score-previous">
                        <summary>Oldingi bosqichlar hisobini to‘g‘rilash</summary>
                        {activeBracket.rounds
                          .slice(0, -1)
                          .reverse()
                          .map((round) => (
                            <section key={round.roundNumber}>
                              <h4>{round.label}</h4>
                              {renderScoreCards(round, true)}
                            </section>
                          ))}
                      </details>
                    )}
                  </Panel>
                )}

                <Panel title="Zanjirsimon turnir setkasi">
                  <ChainedBracket
                    bracket={activeBracket}
                    totalEntries={entryTotal}
                    onPickWinner={
                      canScoreMatches
                        ? (matchId, winner) =>
                            runMatchAction(
                              { action: 'PICK_WINNER', matchId, winner },
                              `${winner} g‘olib deb belgilandi`,
                            )
                        : undefined
                    }
                    disabled={matchBusy || !canScoreMatches}
                    maxHeight={640}
                  />
                </Panel>
              </>
            ) : (
              <>
                <Panel title="Zanjirsimon setka">
                  <ChainedBracket
                    bracket={null}
                    totalEntries={entryTotal}
                    maxHeight={460}
                  />
                </Panel>
                <Panel title={`Qur’aga tayyor ishtirokchilar (${activeParticipants.length} ta)`}>
                  <div className="roster-grid">
                    {activeParticipants.map((p) => (
                      <div className="roster-item" key={p.id}>
                        <span className="roster-seed tabular-nums">
                          {String(p.seed).padStart(2, '0')}
                        </span>
                        <div className="roster-info">
                          <b>{p.name}</b>
                          <small>
                            {p.faculty}
                            {p.course ? ` · ${p.course}-kurs` : ''}
                          </small>
                        </div>
                      </div>
                    ))}
                  </div>
                </Panel>
              </>
            )}
          </div>
        )}

        {section === 'reports' && canViewReports && (
          <AdminReportsTab
            actor={actor}
            onNotify={(msg) => {
              setError('');
              setNotice(msg);
            }}
            onError={(msg) => {
              if (msg) setNotice('');
              setError(msg);
            }}
          />
        )}

        {section === 'team' && canManageTeam && (
          <AdminTeamTab
            actor={actor}
            sports={sports}
            onNotify={(msg) => {
              setError('');
              setNotice(msg);
            }}
            onError={(msg) => {
              if (msg) setNotice('');
              setError(msg);
            }}
          />
        )}

        {section === 'audit' && canViewAudit && (
          <Panel title="Audit log" actionLabel="Yangilash" onAction={load}>
            {auditLogs.length ? (
              auditLogs.map((log) => {
                const actorLogin =
                  typeof log.metadata?.actorLogin === 'string'
                    ? log.metadata.actorLogin
                    : typeof log.metadata?.login === 'string'
                      ? log.metadata.login
                      : null;
                const actorRole = isValidAdminRole(log.metadata?.actorRole)
                  ? getRoleLabelUz(log.metadata.actorRole)
                  : null;
                return (
                  <div className="table-row" key={log.id}>
                    <div>
                      <b>{log.action}</b>
                      <small>
                        {log.entityType} · {log.entityId}
                        {actorLogin ? ` · @${actorLogin}` : ''}
                        {actorRole ? ` (${actorRole})` : ''}
                      </small>
                    </div>
                    <span className="status tabular-nums">
                      {(() => {
                        const uz = new Date(new Date(log.createdAt).getTime() + 5 * 3600 * 1000);
                        return `${String(uz.getUTCDate()).padStart(2, '0')}.${String(uz.getUTCMonth() + 1).padStart(2, '0')}.${uz.getUTCFullYear()}, ${String(uz.getUTCHours()).padStart(2, '0')}:${String(uz.getUTCMinutes()).padStart(2, '0')}`;
                      })()}
                    </span>
                  </div>
                );
              })
            ) : (
              <Empty text="Audit yozuvlari hali mavjud emas" />
            )}
          </Panel>
        )}
      </section>

      {resetOpen && (
        <div className="overlay">
          <div className="modal login">
            <button type="button" className="close" onClick={() => setResetOpen(false)} aria-label="Yopish">
              ×
            </button>
            <RotateCcw size={28} className="gold-text" />
            <h2>
              Turnirni <em>qayta boshlash</em>
            </h2>
            <p className="muted">
              <strong>{scopedItems.find((t) => t.id === selectedTournamentId)?.name}</strong> turnirining qur’asi va
              barcha natijalari o‘chiriladi. Ularni qaytarib bo‘lmaydi. Davom etasizmi?
            </p>
            <div className="staff-modal-actions">
              <button type="button" className="btn outline" onClick={() => setResetOpen(false)} disabled={matchBusy}>
                Bekor qilish
              </button>
              <button
                type="button"
                className="reject"
                disabled={matchBusy}
                onClick={async () => {
                  await runMatchAction(
                    { action: 'RESET_TOURNAMENT' },
                    'Turnir 0-holatga qaytarildi (ishtirokchilar qur’aga tayyor)',
                  );
                  setResetOpen(false);
                }}
              >
                {matchBusy ? 'O‘chirilmoqda...' : 'Ha, qayta boshlash'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreate && canManageTournaments && (
        <div className="overlay">
          <form className="modal login" onSubmit={create}>
            <button type="button" className="close" aria-label="Yopish" onClick={() => setShowCreate(false)}>
              ×
            </button>
            <h2>
              Yangi <em>turnir</em>
            </h2>
            <input
              aria-label="Turnir nomi"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Turnir nomi"
              required
            />
            <select aria-label="Sport turi" value={sportId} onChange={(e) => setSportId(e.target.value)} required>
              <option value="">Sportni tanlang</option>
              {scopedSports.map((s) => (
                <option value={s.slug} key={s.slug}>
                  {s.nameUz}
                </option>
              ))}
            </select>
            <button className="btn gold" type="submit" disabled={sending || !name.trim() || !sportId}>
              Saqlash
            </button>
          </form>
        </div>
      )}
    </main>
  );
}

function Card({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="admin-stat">
      <span>{icon}</span>
      <strong className="tabular-nums">{value}</strong>
      <small>{label}</small>
    </div>
  );
}

function Panel({
  title,
  actionLabel,
  onAction,
  children,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="admin-panel">
      <div className="panel-title">
        <h2>{title}</h2>
        {actionLabel && onAction && (
          <button type="button" className="text-link" onClick={onAction}>
            {actionLabel} <ChevronRight size={15} />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <Trophy size={26} />
      <p>{text}</p>
    </div>
  );
}
