'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Play,
  Shield,
  Trophy,
  Users,
} from 'lucide-react';
import { makeBracket } from '@/lib/bracket';
import { sportRules } from '@/lib/sports';

type Tournament = {
  id: string;
  name: string;
  status: string;
  sport: { nameUz: string; slug?: string };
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
  createdAt: string;
};

const sections = [
  ['dashboard', 'Boshqaruv paneli'],
  ['tournaments', 'Turnirlar'],
  ['registrations', 'Ro‘yxatdan o‘tishlar'],
  ['sports', 'Sport turlari'],
  ['matches', 'Uchrashuvlar'],
  ['audit', 'Audit log'],
] as const;

const statusOptions = [
  ['DRAFT', 'Qoralama'],
  ['REGISTRATION_OPEN', 'Ro‘yxat ochiq'],
  ['REGISTRATION_CLOSED', 'Ro‘yxat yopiq'],
  ['IN_PROGRESS', 'Jarayonda'],
  ['COMPLETED', 'Yakunlangan'],
] as const;

export default function AdminDashboard() {
  const [section, setSection] = useState<(typeof sections)[number][0]>('dashboard');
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
  const [drawTournamentId, setDrawTournamentId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    Promise.all([
      fetch('/api/tournaments').then((r) => r.json()).catch(() => []),
      fetch('/api/registrations').then((r) => (r.status === 401 ? { unauthorized: true } : r.json())).catch(() => []),
      fetch('/api/sports').then((r) => r.json()).catch(() => ({ sports: sportRules })),
      fetch('/api/draw').then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch('/api/audit').then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ])
      .then(([t, r, s, d, a]) => {
        if (r?.unauthorized) {
          window.location.assign('/admin/login');
          return;
        }
        if (Array.isArray(s?.sports) && s.sports.length > 0) {
          setSports(s.sports);
        } else {
          setSports(sportRules);
        }
        if (t?.error) {
          setError(t.error);
        } else {
          setItems(Array.isArray(t) ? t : []);
        }
        setRegistrations(Array.isArray(r) ? r : []);
        setDraws(Array.isArray(d) ? d : []);
        setAuditLogs(Array.isArray(a) ? a : []);
      })
      .catch((e) => setError(e.message || 'Ma’lumotlarni yuklashda xatolik'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const create = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setNotice('');
    const r = await fetch('/api/tournaments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ name, sportId }),
    });
    const data = await r.json();
    if (!r.ok) {
      setError(data.error || 'Turnir yaratilmadi');
      return;
    }
    setShowCreate(false);
    setName('');
    setSportId('');
    setNotice('Yangi turnir muvaffaqiyatli yaratildi');
    load();
  };

  const updateStatus = async (id: string, status: string) => {
    setError('');
    setNotice('');
    const r = await fetch(`/api/tournaments/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ status }),
    });
    const data = await r.json();
    if (!r.ok) {
      setError(data.error || 'Status yangilanmadi');
      return;
    }
    setNotice('Turnir holati yangilandi');
    load();
  };

  const review = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    setError('');
    setNotice('');
    const r = await fetch(`/api/registrations/${id}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ status }),
    });
    const data = await r.json();
    if (!r.ok) {
      setError(data.error || 'Ariza holatini yangilashda xatolik');
      return;
    }
    setNotice(status === 'APPROVED' ? 'Ariza tasdiqlandi' : 'Ariza rad etildi');
    load();
  };

  const runDraw = async () => {
    if (!drawTournamentId) return;
    setError('');
    setNotice('');
    const r = await fetch('/api/draw', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ tournamentId: drawTournamentId }),
    });
    const data = await r.json();
    if (!r.ok) {
      setError(data.error || 'Qur’a o‘tkazilmadi');
      return;
    }
    setNotice('Qur’a muvaffaqiyatli yakunlandi');
    setDrawTournamentId('');
    load();
  };

  const logout = async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    window.location.assign('/');
  };

  const pendingCount = registrations.filter((r) => r.status === 'PENDING').length;
  const approvedCount = registrations.filter((r) => r.status === 'APPROVED').length;

  return (
    <main className="admin-shell">
      <aside className={menu ? 'open' : ''}>
        <div className="brand">
          <img src="/images.jpg" alt="BSMI" />
          <span>
            BSMI <b>ADMIN</b>
          </span>
        </div>
        <div className="admin-nav">
          {sections.map(([id, label], i) => (
            <button
              type="button"
              className={section === id ? 'selected' : ''}
              onClick={() => {
                setSection(id);
                setMenu(false);
              }}
              key={id}
            >
              {
                [
                  <LayoutDashboard size={17} key="d" />,
                  <Trophy size={17} key="t" />,
                  <ClipboardList size={17} key="c" />,
                  <Users size={17} key="u" />,
                  <Activity size={17} key="a" />,
                  <Shield size={17} key="s" />,
                ][i]
              }{' '}
              {label}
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
              {sections.find((s) => s[0] === section)?.[1]} <em>•</em>
            </h1>
            <p className="muted">BSMI Sport Turnir ma’muriy boshqaruv tizimi.</p>
          </div>
          {(section === 'dashboard' || section === 'tournaments') && (
            <button type="button" className="btn gold" onClick={() => setShowCreate(true)}>
              + Yangi turnir
            </button>
          )}
        </div>

        {error && <div className="admin-alert error">{error}</div>}
        {notice && <div className="admin-alert success">{notice}</div>}

        {section === 'dashboard' && (
          <>
            <div className="admin-stats">
              <Card icon={<Trophy />} value={String(items.length)} label="Turnirlar" />
              <Card icon={<Users />} value={String(registrations.length)} label="Arizalar" />
              <Card icon={<CalendarDays />} value={String(draws.length)} label="Qur’a sessiyasi" />
              <Card icon={<CircleCheck />} value={String(approvedCount)} label="Tasdiqlangan" />
            </div>
            <div className="admin-grid">
              <Panel title="So‘nggi turnirlar" actionLabel="Barchasi" onAction={() => setSection('tournaments')}>
                {loading ? (
                  <Empty text="Yuklanmoqda..." />
                ) : items.length ? (
                  items.map((t) => (
                    <Row key={t.id} title={t.name} sub={t.sport?.nameUz || ''} badge={t.status} />
                  ))
                ) : (
                  <Empty text="Turnirlar hali yaratilmagan" />
                )}
              </Panel>
              <Panel title="Tezkor amallar">
                <div className="quick">
                  <button type="button" onClick={() => setShowCreate(true)}>
                    <span>+ Yangi turnir yaratish</span>
                    <ChevronRight size={15} />
                  </button>
                  <button type="button" onClick={() => setSection('registrations')}>
                    <span>Arizalarni ko‘rib chiqish ({pendingCount} kutilmoqda)</span>
                    <ChevronRight size={15} />
                  </button>
                  <button type="button" onClick={() => setSection('matches')}>
                    <span>Qur’a va setka boshqaruvi</span>
                    <ChevronRight size={15} />
                  </button>
                  <button type="button" onClick={() => setSection('audit')}>
                    <span>Audit yozuvlarini ko‘rish ({auditLogs.length})</span>
                    <ChevronRight size={15} />
                  </button>
                </div>
              </Panel>
            </div>
          </>
        )}

        {section === 'tournaments' && (
          <Panel title="Barcha turnirlar" actionLabel="Yangilash" onAction={load}>
            {items.length ? (
              items.map((t) => (
                <div className="table-row" key={t.id}>
                  <div>
                    <b>{t.name}</b>
                    <small>{t.sport?.nameUz || ''}</small>
                  </div>
                  <select
                    className="admin-select"
                    value={t.status}
                    onChange={(e) => updateStatus(t.id, e.target.value)}
                  >
                    {statusOptions.map(([val, label]) => (
                      <option value={val} key={val}>
                        {label}
                      </option>
                    ))}
                    {!statusOptions.some(([val]) => val === t.status) && (
                      <option value={t.status}>{t.status}</option>
                    )}
                  </select>
                </div>
              ))
            ) : (
              <Empty text="Turnirlar hali yaratilmagan" />
            )}
          </Panel>
        )}

        {section === 'registrations' && (
          <Panel title="Ro‘yxatdan o‘tganlar" actionLabel="Yangilash" onAction={load}>
            {registrations.length ? (
              registrations.map((r) => (
                <div className="table-row" key={r.id}>
                  <div>
                    <b>
                      {r.participant.firstName} {r.participant.lastName}
                    </b>
                    <small>
                      {r.tournament.name}
                      {r.participant.faculty ? ` • ${r.participant.faculty}` : ''}
                      {r.participant.course ? ` (${r.participant.course}-kurs)` : ''}
                    </small>
                  </div>
                  <span className={`status ${r.status.toLowerCase()}`}>{r.status}</span>
                  {r.status === 'PENDING' && (
                    <div className="row-actions">
                      <button type="button" className="approve" onClick={() => review(r.id, 'APPROVED')}>
                        Tasdiqlash
                      </button>
                      <button type="button" className="reject" onClick={() => review(r.id, 'REJECTED')}>
                        Rad etish
                      </button>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <Empty text="Arizalar mavjud emas" />
            )}
          </Panel>
        )}

        {section === 'sports' && (
          <Panel title="Sport turlari">
            {sports.map((s) => (
              <a className="table-row" key={s.slug} href={`/sports/${s.slug}`}>
                <div>
                  <b>{s.nameUz}</b>
                  <small>{s.isTeam ? 'Jamoaviy' : 'Individual'}</small>
                </div>
                <span className="status">{s.slug}</span>
                <ChevronRight size={16} />
              </a>
            ))}
          </Panel>
        )}

        {section === 'matches' && (
          <div className="admin-grid">
            <Panel title="Server qur’a o‘tkazish">
              <p className="muted">
                Kamida 2 ta tasdiqlangan ishtirokchisi bor turnirni tanlab qur’a tashlang.
              </p>
              <div className="draw-launcher">
                <select
                  className="admin-select"
                  value={drawTournamentId}
                  onChange={(e) => setDrawTournamentId(e.target.value)}
                >
                  <option value="">Turnirni tanlang</option>
                  {items.map((t) => {
                    const count = registrations.filter(
                      (r) => r.tournamentId === t.id && r.status === 'APPROVED',
                    ).length;
                    return (
                      <option value={t.id} key={t.id}>
                        {t.name} ({count} tasdiqlangan)
                      </option>
                    );
                  })}
                </select>
                <button type="button" className="btn gold" disabled={!drawTournamentId} onClick={runDraw}>
                  <Play size={15} fill="currentColor" /> Qur’ani boshlash
                </button>
              </div>
            </Panel>
            <Panel title="Yakunlangan qur’alar">
              {draws.length ? (
                draws.map((d) => {
                  const names = (d.events || []).map((e) => e.pickedName);
                  const pairs = makeBracket(names);
                  return (
                    <div className="draw-result-card" key={d.id}>
                      <div className="draw-result-head">
                        <b>{d.tournament?.name || d.tournamentId}</b>
                        <span className="status">{d.status}</span>
                      </div>
                      <div className="bracket-mini">
                        {pairs.map((p, idx) => (
                          <div className="bracket-mini-pair" key={idx}>
                            <span>{p.a || 'BYE'}</span>
                            <em>vs</em>
                            <span>{p.b || 'BYE'}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              ) : (
                <Empty text="Hali qur’a o‘tkazilmagan" />
              )}
            </Panel>
          </div>
        )}

        {section === 'audit' && (
          <Panel title="Audit log" actionLabel="Yangilash" onAction={load}>
            {auditLogs.length ? (
              auditLogs.map((log) => (
                <div className="table-row" key={log.id}>
                  <div>
                    <b>{log.action}</b>
                    <small>
                      {log.entityType} • {log.entityId}
                    </small>
                  </div>
                  <span className="status">
                    {new Date(log.createdAt).toLocaleString('uz-UZ')}
                  </span>
                </div>
              ))
            ) : (
              <Empty text="Audit yozuvlari hali mavjud emas" />
            )}
          </Panel>
        )}
      </section>

      {showCreate && (
        <div className="overlay">
          <form className="modal login" onSubmit={create}>
            <button type="button" className="close" onClick={() => setShowCreate(false)}>
              ×
            </button>
            <h2>
              Yangi <em>turnir</em>
            </h2>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Turnir nomi"
              required
            />
            <select value={sportId} onChange={(e) => setSportId(e.target.value)} required>
              <option value="">Sportni tanlang</option>
              {sports.map((s) => (
                <option value={s.slug} key={s.slug}>
                  {s.nameUz}
                </option>
              ))}
            </select>
            <button className="btn gold" type="submit" disabled={!name.trim() || !sportId}>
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
      <strong>{value}</strong>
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

function Row({ title, sub, badge }: { title: string; sub: string; badge: string }) {
  return (
    <div className="table-row">
      <div>
        <b>{title}</b>
        <small>{sub}</small>
      </div>
      <span className={`status ${badge.toLowerCase()}`}>{badge}</span>
      <ChevronRight size={16} />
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
