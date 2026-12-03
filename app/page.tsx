'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CalendarDays,
  CheckCheck,
  CircleUserRound,
  Clock3,
  Crown,
  KeyRound,
  LogOut,
  Menu,
  Pencil,
  Play,
  Search,
  Shield,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { sportRules } from '@/lib/sports';

const sports = [
  ['Futbol', 'sprite-0', '12 ta jamoa', 'green', 'futbol', true],
  ['Voleybol', 'sprite-1', '8 ta jamoa', 'blue', 'voleybol', true],
  ['Basketbol', 'sprite-2', '10 ta jamoa', 'orange', 'basketbol', true],
  ['Shaxmat', 'sprite-3', '64 ishtirokchi', 'gold', 'shaxmat', false],
  ['Shashka', 'sprite-4', '32 ishtirokchi', 'brown', 'shashka', false],
  ['Stol tennisi', 'sprite-5', '24 ishtirokchi', 'red', 'stol-tennisi', false],
  ['Badminton', 'sprite-6', '16 ishtirokchi', 'cyan', 'badminton', false],
  ['Gandbol', 'sprite-7', '8 ta jamoa', 'purple', 'gandbol', true],
  ['Yugurish', 'sprite-8', '7 masofa', 'lime', 'yugurish', false],
] as const;

const initialMatches = [
  { a: 'Tibbiyot fakulteti', b: 'Farmatsiya fakulteti', sa: '2', sb: '1' },
  { a: 'Pediatriya', b: 'Stomatologiya', sa: '—', sb: '—' },
  { a: 'Davolash ishi', b: 'Xorijiy talabalar', sa: '—', sb: '—' },
];

type ProfileData = {
  id: string;
  firstName: string;
  lastName: string;
  faculty: string;
  course: number | null;
};

type ProfileRegistration = {
  id: string;
  status: string;
  tournament?: { name: string; sport?: { nameUz: string } };
};

type TournamentSummary = {
  id: string;
  name: string;
  status: string;
  sport?: { slug: string; nameUz: string };
};

type NotificationItem = {
  id: string;
  category: 'STATUS' | 'MATCH' | 'REGISTRATION';
  title: string;
  message: string;
  href: string;
  createdAt: string;
};

const READ_STORAGE_KEY = 'bsmi_read_notifications';

export default function Home() {
  const [menu, setMenu] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [draw, setDraw] = useState(false);
  const [tab, setTab] = useState('Barchasi');
  const [participants, setParticipants] = useState([
    'Tibbiyot fakulteti',
    'Farmatsiya fakulteti',
    'Pediatriya',
    'Stomatologiya',
  ]);
  const [selected, setSelected] = useState<string[]>([]);

  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'ALL' | 'STATUS' | 'MATCH'>('ALL');

  const headerActionsRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [profileRegs, setProfileRegs] = useState<ProfileRegistration[]>([]);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSaved, setProfileSaved] = useState('');
  const [profileForm, setProfileForm] = useState({
    firstName: '',
    lastName: '',
    faculty: '',
    course: '',
  });

  const [adminLogin, setAdminLogin] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupRequired, setSetupRequired] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const loadNotifications = async () => {
    try {
      const res = await fetch('/api/notifications');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.notifications)) {
          setNotifications(data.notifications);
        }
      }
    } catch {
      // Keep existing notifications if offline
    }
  };

  const loadTournaments = async () => {
    try {
      const res = await fetch('/api/tournaments');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setTournaments(data);
        }
      }
    } catch {
      // Ignore fetch errors
    }
  };

  const loadProfile = async () => {
    setProfileLoading(true);
    setProfileError('');
    try {
      const res = await fetch('/api/profile');
      if (res.ok) {
        const data = await res.json();
        setProfile(data.profile || null);
        setProfileRegs(Array.isArray(data.registrations) ? data.registrations : []);
        if (data.profile) {
          setProfileForm({
            firstName: data.profile.firstName || '',
            lastName: data.profile.lastName || '',
            faculty: data.profile.faculty || '',
            course: data.profile.course ? String(data.profile.course) : '',
          });
          setEditingProfile(false);
        } else {
          setEditingProfile(true);
        }
      }
    } catch {
      setProfileError('Profil ma’lumotlari yuklanmadi');
    } finally {
      setProfileLoading(false);
    }
  };

  const openProfileModal = () => {
    setNotifOpen(false);
    setSearchOpen(false);
    setProfileSaved('');
    setShowProfile(true);
    loadProfile();
  };

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError('');
    setProfileSaved('');
    if (!profileForm.firstName.trim() || !profileForm.lastName.trim()) {
      setProfileError('Ism va familiyani kiriting');
      return;
    }
    setProfileLoading(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          firstName: profileForm.firstName,
          lastName: profileForm.lastName,
          faculty: profileForm.faculty,
          course: profileForm.course ? Number(profileForm.course) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileError(data?.error || 'Profilni saqlashda xatolik');
        setProfileLoading(false);
        return;
      }
      setProfile(data.profile);
      setProfileRegs(Array.isArray(data.registrations) ? data.registrations : []);
      setEditingProfile(false);
      setProfileSaved('Profil ma’lumotlari saqlandi');
    } catch {
      setProfileError('Server bilan aloqa o‘rnatilmadi');
    } finally {
      setProfileLoading(false);
    }
  };

  const clearProfile = async () => {
    await fetch('/api/profile', {
      method: 'DELETE',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    setProfile(null);
    setProfileRegs([]);
    setProfileForm({ firstName: '', lastName: '', faculty: '', course: '' });
    setEditingProfile(true);
    setProfileSaved('');
  };

  const openAdminModal = async () => {
    setNotifOpen(false);
    setSearchOpen(false);
    setAuthError('');
    setShowAdmin(true);
    try {
      const res = await fetch('/api/auth/login');
      const data = await res.json();
      if (data?.authenticated) {
        window.location.assign('/admin');
        return;
      }
      setSetupRequired(Boolean(data?.setupRequired));
    } catch {
      // Keep modal open for manual login attempt
    }
  };

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(READ_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) setReadIds(parsed);
      }
    } catch {
      // Ignore storage errors
    }

    loadProfile();
    loadTournaments();
    loadNotifications();

    const interval = window.setInterval(loadNotifications, 20000);
    const onFocus = () => {
      loadNotifications();
      loadTournaments();
    };
    window.addEventListener('focus', onFocus);

    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        openAdminModal();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);

    const onClickOutside = (e: MouseEvent) => {
      if (headerActionsRef.current && !headerActionsRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const persistReadIds = (ids: string[]) => {
    setReadIds(ids);
    try {
      window.localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(ids.slice(-100)));
    } catch {
      // Ignore storage errors
    }
  };

  const markRead = (id: string) => {
    if (!readIds.includes(id)) {
      persistReadIds([...readIds, id]);
    }
  };

  const markAllRead = () => {
    const allIds = Array.from(new Set([...readIds, ...notifications.map((n) => n.id)]));
    persistReadIds(allIds);
  };

  const handleNotificationClick = (item: NotificationItem) => {
    markRead(item.id);
    setNotifOpen(false);
    if (item.href === '#profile') {
      openProfileModal();
      return;
    }
    if (item.href.startsWith('#')) {
      const target = document.querySelector(item.href);
      target?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    window.location.assign(item.href);
  };

  const submitAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!adminLogin.trim() || !adminPassword) {
      setAuthError('Login va parolni kiriting');
      return;
    }
    if (setupRequired && adminPassword !== confirmPassword) {
      setAuthError('Parollar bir xil emas');
      return;
    }
    setAuthLoading(true);
    try {
      const endpoint = setupRequired ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ login: adminLogin, password: adminPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.setupRequired) {
          setSetupRequired(true);
        }
        setAuthError(data?.error || 'Login yoki parol noto‘g‘ri');
        setAuthLoading(false);
        return;
      }
      window.location.assign(data?.redirect || '/admin');
    } catch {
      setAuthError('Server bilan aloqa o‘rnatilmadi');
      setAuthLoading(false);
    }
  };

  const next = () => {
    if (!participants.length) return;
    const copy = [...participants];
    const i = Math.floor(Math.random() * copy.length);
    const picked = copy.splice(i, 1)[0];
    setParticipants(copy);
    setSelected((s) => [...s, picked]);
  };

  const filtered = useMemo(() => {
    if (tab === 'Barchasi') return sports;
    if (tab === 'Jamoaviy') return sports.filter((s) => s[5]);
    if (tab === 'Individual') return sports.filter((s) => !s[5]);
    return sports.filter((s) => s[0] === tab);
  }, [tab]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return {
        matchedTournaments: tournaments.slice(0, 3),
        matchedSports: sportRules.slice(0, 4),
      };
    }
    const matchedTournaments = tournaments.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.sport?.nameUz || '').toLowerCase().includes(q) ||
        t.status.toLowerCase().includes(q),
    );
    const matchedSports = sportRules.filter(
      (s) =>
        s.nameUz.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.format.toLowerCase().includes(q),
    );
    return { matchedTournaments, matchedSports };
  }, [searchQuery, tournaments]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readIds.includes(n.id)).length,
    [notifications, readIds],
  );

  const visibleNotifications = useMemo(() => {
    if (notifFilter === 'ALL') return notifications;
    return notifications.filter((n) => n.category === notifFilter);
  }, [notifications, notifFilter]);

  const featuredTournament = tournaments[0];

  const initials = profile
    ? `${profile.firstName.charAt(0)}${profile.lastName.charAt(0)}`.toUpperCase()
    : '';

  return (
    <main data-build="3d-icons-v2">
      <header className="topbar">
        <div className="brand">
          <img src="/images.jpg" alt="BSMI logotipi" />
          <span>
            BSMI <b>SPORT TURNIR</b>
          </span>
        </div>
        <nav>
          {[
            ['Bosh sahifa', '#'],
            ['Turnirlar', '#matches'],
            ['Sport turlari', '#sports'],
            ['Qur’a tashlash', '#draw'],
            ['Natijalar', '#results'],
          ].map(([label, href]) => (
            <a href={href} key={label}>
              {label}
            </a>
          ))}
        </nav>

        <div className="header-actions" ref={headerActionsRef}>
          <div className="header-search-wrap">
            <div className={`header-search ${searchOpen ? 'focused' : ''}`}>
              <Search size={15} className="search-icon" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onFocus={() => {
                  setSearchOpen(true);
                  setNotifOpen(false);
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Turnir yoki sport qidirish..."
                aria-label="Turnir yoki sport qidirish"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Qidiruvni tozalash"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {searchOpen && (
              <div className="search-dropdown" role="listbox">
                {searchResults.matchedTournaments.length > 0 && (
                  <div className="search-group">
                    <div className="search-group-label">Turnirlar</div>
                    {searchResults.matchedTournaments.map((t) => (
                      <a
                        key={t.id}
                        href={t.status === 'REGISTRATION_OPEN' ? '/register' : '#matches'}
                        className="search-item"
                        onClick={() => setSearchOpen(false)}
                      >
                        <Trophy size={15} className="gold-text" />
                        <div>
                          <b>{t.name}</b>
                          <small>{t.sport?.nameUz || 'Turnir'}</small>
                        </div>
                        <span className={`status ${t.status.toLowerCase()}`}>
                          {t.status === 'REGISTRATION_OPEN' ? 'OCHIQ' : t.status}
                        </span>
                      </a>
                    ))}
                  </div>
                )}

                {searchResults.matchedSports.length > 0 && (
                  <div className="search-group">
                    <div className="search-group-label">Sport turlari</div>
                    {searchResults.matchedSports.map((s) => (
                      <a
                        key={s.slug}
                        href={`/sports/${s.slug}`}
                        className="search-item"
                        onClick={() => setSearchOpen(false)}
                      >
                        <ArrowRight size={14} className="gold-text" />
                        <div>
                          <b>{s.nameUz}</b>
                          <small>{s.format}</small>
                        </div>
                      </a>
                    ))}
                  </div>
                )}

                {searchResults.matchedTournaments.length === 0 && searchResults.matchedSports.length === 0 && (
                  <div className="search-empty">“{searchQuery}” bo‘yicha natija topilmadi</div>
                )}
              </div>
            )}
          </div>

          <div className="notif-wrap">
            <button
              type="button"
              className="icon-btn notif-trigger"
              onClick={() => {
                const nextState = !notifOpen;
                setNotifOpen(nextState);
                setSearchOpen(false);
                if (nextState) loadNotifications();
              }}
              title="Bildirishnomalar"
              aria-label="Bildirishnomalar"
            >
              <Bell size={19} />
              {unreadCount > 0 && <span className="notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
            </button>

            {notifOpen && (
              <div className="notif-popover">
                <div className="notif-head">
                  <div>
                    <strong>Bildirishnomalar</strong>
                    <small>{unreadCount} ta o‘qilmagan</small>
                  </div>
                  {unreadCount > 0 && (
                    <button type="button" className="notif-mark-all" onClick={markAllRead}>
                      <CheckCheck size={14} /> Hammasini o‘qish
                    </button>
                  )}
                </div>

                <div className="notif-tabs">
                  {(
                    [
                      ['ALL', 'Barchasi'],
                      ['STATUS', 'Turnirlar'],
                      ['MATCH', 'Uchrashuvlar'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={notifFilter === key ? 'active' : ''}
                      onClick={() => setNotifFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="notif-list">
                  {visibleNotifications.length > 0 ? (
                    visibleNotifications.map((item) => {
                      const isUnread = !readIds.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`notif-item ${isUnread ? 'unread' : ''}`}
                          onClick={() => handleNotificationClick(item)}
                        >
                          <span className="notif-item-icon">
                            {item.category === 'MATCH' ? (
                              <CalendarDays size={15} />
                            ) : item.category === 'REGISTRATION' ? (
                              <UserCheck size={15} />
                            ) : (
                              <Trophy size={15} />
                            )}
                          </span>
                          <div className="notif-item-body">
                            <div className="notif-item-top">
                              <b>{item.title}</b>
                              {isUnread && <i className="unread-dot" />}
                            </div>
                            <p>{item.message}</p>
                            <small>{new Date(item.createdAt).toLocaleString('uz-UZ')}</small>
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <div className="notif-empty">Hozircha bildirishnomalar yo‘q</div>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            className="icon-btn profile-trigger"
            onClick={openProfileModal}
            title="Mening profilim"
            aria-label="Mening profilim"
          >
            <CircleUserRound size={19} />
            {profile && <span className="profile-badge-name">{profile.firstName}</span>}
          </button>
          <button className="menu-btn" onClick={() => setMenu(!menu)} aria-label="Menyu">
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      {menu && (
        <div className="mobile-nav">
          <div className="mobile-search">
            <Search size={15} />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Turnir yoki sport qidirish..."
            />
          </div>
          {searchQuery.trim() && (
            <div className="mobile-search-hits">
              {searchResults.matchedTournaments.map((t) => (
                <a key={t.id} href={t.status === 'REGISTRATION_OPEN' ? '/register' : '#matches'} onClick={() => setMenu(false)}>
                  🏆 {t.name}
                </a>
              ))}
              {searchResults.matchedSports.map((s) => (
                <a key={s.slug} href={`/sports/${s.slug}`} onClick={() => setMenu(false)}>
                  → {s.nameUz}
                </a>
              ))}
            </div>
          )}
          {[
            ['Bosh sahifa', '#'],
            ['Turnirlar', '#matches'],
            ['Sport turlari', '#sports'],
            ['Qur’a tashlash', '#draw'],
            ['Natijalar', '#results'],
          ].map(([label, href]) => (
            <a href={href} onClick={() => setMenu(false)} key={label}>
              {label}
            </a>
          ))}
        </div>
      )}
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span /> 2024 / 2025 O‘QUV YILI
          </div>
          <h1>
            G‘ALABA SARI
            <br />
            <em>BIRGALIKDA!</em>
          </h1>
          <p>Sport — kuch, iroda va jamoaviy ruh. BSMI sport turnirlarida o‘z chempionligingizni isbotlang.</p>
          <div className="hero-actions">
            <a className="btn gold" href="/register">
              Turnirga qo‘shiling <ArrowRight size={17} />
            </a>
            <a className="text-link" href="#matches">
              <Play size={15} fill="currentColor" /> Turnirlarni ko‘rish
            </a>
          </div>
        </div>
        <div className="hero-art">
          <div className="ring ring-one" />
          <div className="ring ring-two" />
          <img className="orb trophy-orb" src="/3d-trophy.png" alt="3D chempionlik kubogi" />
          <div className="floating-card">
            <Crown size={16} />
            <span>
              YANGI
              <br />
              <b>CHEMPIONLAR</b>
            </span>
          </div>
        </div>
      </section>
      <section className="stats">
        <Stat icon={<Trophy />} n="09" label="Sport turi" />
        <Stat icon={<CalendarDays />} n={String(Math.max(12, tournaments.length)).padStart(2, '0')} label="Faol turnir" />
        <Stat icon={<Users />} n="248" label="Ishtirokchi" />
        <Stat icon={<Crown />} n="36" label="Chempion" />
      </section>
      <section className="section" id="sports">
        <div className="section-head">
          <div>
            <div className="eyebrow">SPORT OLAMI</div>
            <h2>
              O‘zingizga mos <em>yo‘nalishni</em> tanlang
            </h2>
          </div>
          <div className="filters">
            {['Barchasi', 'Jamoaviy', 'Individual'].map((x) => (
              <button className={tab === x ? 'active' : ''} onClick={() => setTab(x)} key={x}>
                {x}
              </button>
            ))}
          </div>
        </div>
        <div className="sport-grid">
          {filtered.map(([name, icon, count, color, slug]) => (
            <a
              className={'sport-card ' + color}
              key={name}
              href={`/sports/${slug}`}
              title={sportRules.find((r) => r.slug === slug)?.format}
            >
              <div className={'sport-icon ' + icon} aria-hidden="true" />
              <div>
                <h3>{name}</h3>
                <p>{count}</p>
              </div>
              <ArrowRight className="card-arrow" />
            </a>
          ))}
        </div>
      </section>
      <section className="section split" id="matches">
        <div>
          <div className="eyebrow">
            LIVE ARENA <span className="live-dot" />
          </div>
          <h2>
            Faol <em>turnirlar</em>
          </h2>
          <p className="muted">Bugun bo‘lib o‘tayotgan va yaqinlashayotgan musobaqalar.</p>
          <div className="tournament-card">
            <div className="tournament-top">
              <span className="badge">
                {featuredTournament?.status === 'REGISTRATION_OPEN' || !featuredTournament
                  ? 'RO‘YXATDAN O‘TISH OCHIQ'
                  : featuredTournament.status}
              </span>
              <span className="muted">{featuredTournament?.sport?.nameUz || 'Futbol'}</span>
            </div>
            <h3>{featuredTournament?.name || 'BSMI FUTBOL LIGASI'}</h3>
            <p>
              <CalendarDays size={15} /> 18 — 28 Mart, 2025 &nbsp; <span>•</span> &nbsp; <Users size={15} /> 12 ta jamoa
            </p>
            <a className="text-link" href="/register">
              Ro‘yxatdan o‘tish <ArrowRight size={15} />
            </a>
          </div>
        </div>
        <div className="next-match">
          <div className="eyebrow">KEYINGI UCHRASHUV</div>
          <div className="match-meta">
            <span>YARIM FINAL</span>
            <span>
              <Clock3 size={14} /> Bugun, 16:00
            </span>
          </div>
          <div className="teams">
            <div>
              <span className="team-logo">⚕</span>
              <b>Tibbiyot</b>
              <small>FAKULTETI</small>
            </div>
            <strong>VS</strong>
            <div>
              <span className="team-logo alt">✚</span>
              <b>Farmatsiya</b>
              <small>FAKULTETI</small>
            </div>
          </div>
          <div className="venue">🏟 BSMI sport majmuasi</div>
        </div>
      </section>
      <section className="section draw-section" id="draw">
        <div className="draw-copy">
          <div className="eyebrow">PROFESSIONAL DRAW SYSTEM</div>
          <h2>
            Qur’a <em>marosimi</em>
          </h2>
          <p>Shaffof va adolatli. Server tomonidan tasodifiy tanlov, jonli translyatsiya va to‘liq audit tarixi.</p>
          <button className="btn gold" onClick={() => setDraw(true)}>
            <Play size={16} fill="currentColor" /> Qur’ani ko‘rish
          </button>
        </div>
        <div className="draw-visual">
          <div className="draw-ball">✦</div>
          <div className="draw-glow" />
        </div>
      </section>
      <section className="section" id="results">
        <div className="section-head">
          <div>
            <div className="eyebrow">NATIJALAR</div>
            <h2>
              Turnir <em>setkasi</em>
            </h2>
          </div>
          <button className="text-link">
            Barchasini ko‘rish <ArrowRight size={15} />
          </button>
        </div>
        <div className="bracket">
          <div className="round">
            <label>1/4 FINAL</label>
            {initialMatches.map((m) => (
              <Match key={m.a} {...m} />
            ))}
          </div>
          <div className="round">
            <label>YARIM FINAL</label>
            <Match a="Tibbiyot fakulteti" b="Pediatriya" sa="—" sb="—" />
            <Match a="Farmatsiya fakulteti" b="Stomatologiya" sa="—" sb="—" />
          </div>
          <div className="round final">
            <label>FINAL</label>
            <Match a="TBD" b="TBD" sa="—" sb="—" />
          </div>
        </div>
      </section>
      <footer>
        <div className="brand">
          <img src="/images.jpg" alt="" />
          <span>
            BSMI <b>SPORT TURNIR</b>
          </span>
        </div>
        <p>Abu Ali ibn Sino nomidagi Buxoro davlat tibbiyot instituti</p>
        <small>© 2025 BSMI Sport Turnir. Barcha huquqlar himoyalangan.</small>
      </footer>

      {draw && (
        <div className="overlay">
          <div className="modal draw-modal">
            <button className="close" onClick={() => setDraw(false)}>
              <X />
            </button>
            <div className="eyebrow">BSMI SPORT TURNIR</div>
            <h2>
              Qur’a <em>marosimi</em>
            </h2>
            <div className="draw-stage">
              <div className="draw-ball large">✦</div>
              {selected.length > 0 && <div className="picked">{selected.at(-1)}</div>}
            </div>
            <div className="draw-controls">
              <button className="btn gold" disabled={!participants.length} onClick={next}>
                Keyingi ishtirokchi
              </button>
              <span>{participants.length} ishtirokchi qoldi</span>
            </div>
          </div>
        </div>
      )}

      {showProfile && (
        <div className="overlay">
          <div className="modal profile-modal">
            <button type="button" className="close" onClick={() => setShowProfile(false)}>
              <X />
            </button>
            <div className="eyebrow">ISHTIROKCHI KABINETI</div>
            <h2>
              Mening <em>profilim</em>
            </h2>

            {profile && !editingProfile ? (
              <>
                <div className="profile-card">
                  <div className="profile-avatar">{initials}</div>
                  <div className="profile-info">
                    <strong>
                      {profile.firstName} {profile.lastName}
                    </strong>
                    <span>
                      {profile.faculty || 'Fakultet kiritilmagan'}
                      {profile.course ? ` • ${profile.course}-kurs` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => {
                      setEditingProfile(true);
                      setProfileSaved('');
                    }}
                    title="Profilni tahrirlash"
                  >
                    <Pencil size={16} />
                  </button>
                </div>

                <div className="profile-regs">
                  <div className="profile-regs-head">
                    <span>Mening arizalarim ({profileRegs.length})</span>
                    <a className="text-link" href="/register">
                      + Turnirga yozilish
                    </a>
                  </div>
                  {profileRegs.length ? (
                    profileRegs.map((reg) => (
                      <div className="profile-reg-item" key={reg.id}>
                        <div>
                          <b>{reg.tournament?.name || 'Turnir'}</b>
                          <small>{reg.tournament?.sport?.nameUz || ''}</small>
                        </div>
                        <span className={`status ${reg.status.toLowerCase()}`}>{reg.status}</span>
                      </div>
                    ))
                  ) : (
                    <p className="muted">Hozircha turnir arizalari mavjud emas.</p>
                  )}
                </div>

                {profileSaved && <p className="success-message">{profileSaved}</p>}

                <div className="profile-actions">
                  <a className="btn gold" href="/register">
                    Turnirga qo‘shilish <ArrowRight size={15} />
                  </a>
                  <button type="button" className="btn outline" onClick={clearProfile}>
                    <LogOut size={14} /> Chiqish
                  </button>
                </div>
              </>
            ) : (
              <form className="profile-form" onSubmit={saveProfile} noValidate>
                <div className="profile-intro">
                  <UserCheck size={24} className="gold-text" />
                  <p className="muted">
                    Ma’lumotlaringizni saqlang — turnirlarga ro‘yxatdan o‘tish va arizalar holatini shu yerdan kuzatib
                    borasiz.
                  </p>
                </div>
                <div className="form-row">
                  <input
                    value={profileForm.firstName}
                    onChange={(e) => setProfileForm((f) => ({ ...f, firstName: e.target.value }))}
                    placeholder="Ism"
                    disabled={profileLoading}
                  />
                  <input
                    value={profileForm.lastName}
                    onChange={(e) => setProfileForm((f) => ({ ...f, lastName: e.target.value }))}
                    placeholder="Familiya"
                    disabled={profileLoading}
                  />
                </div>
                <div className="form-row">
                  <input
                    value={profileForm.faculty}
                    onChange={(e) => setProfileForm((f) => ({ ...f, faculty: e.target.value }))}
                    placeholder="Fakultet (masalan, Tibbiyot)"
                    disabled={profileLoading}
                  />
                  <input
                    type="number"
                    min="1"
                    max="7"
                    value={profileForm.course}
                    onChange={(e) => setProfileForm((f) => ({ ...f, course: e.target.value }))}
                    placeholder="Kurs (1-7)"
                    disabled={profileLoading}
                  />
                </div>
                {profileError && <p className="login-error">{profileError}</p>}
                <div className="profile-actions">
                  <button className="btn gold" type="submit" disabled={profileLoading}>
                    {profileLoading ? 'Saqlanmoqda...' : 'Profilni saqlash'}
                  </button>
                  {profile && (
                    <button
                      type="button"
                      className="btn outline"
                      onClick={() => setEditingProfile(false)}
                      disabled={profileLoading}
                    >
                      Bekor qilish
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {showAdmin && (
        <div className="overlay">
          <form className="modal login" onSubmit={submitAdminLogin} noValidate>
            <button type="button" className="close" onClick={() => setShowAdmin(false)}>
              <X />
            </button>
            {setupRequired ? (
              <KeyRound size={30} className="gold-text" />
            ) : (
              <Shield size={30} className="gold-text" />
            )}
            <h2>
              {setupRequired ? (
                <>
                  Admin <em>sozlash</em>
                </>
              ) : (
                <>
                  Admin <em>kirishi</em>
                </>
              )}
            </h2>
            <p className="muted">
              {setupRequired
                ? 'Birinchi marta kirish: boshqaruv paneli uchun login va parol yarating.'
                : 'Himoyalangan boshqaruv paneli'}
            </p>
            <input
              value={adminLogin}
              onChange={(e) => setAdminLogin(e.target.value)}
              placeholder="Admin logini"
              autoComplete="username"
              disabled={authLoading}
            />
            <input
              type="password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder={setupRequired ? 'Parol (kamida 6 belgi)' : 'Parol'}
              autoComplete={setupRequired ? 'new-password' : 'current-password'}
              disabled={authLoading}
            />
            {setupRequired && (
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Parolni tasdiqlang"
                autoComplete="new-password"
                disabled={authLoading}
              />
            )}
            {authError && <p className="login-error">{authError}</p>}
            <button className="btn gold" type="submit" disabled={authLoading}>
              {authLoading
                ? 'Tekshirilmoqda...'
                : setupRequired
                  ? 'Admin yaratish va panelni ochish'
                  : 'Kirish va panelni ochish'}
            </button>
            <small>
              <a href="/admin/login" className="text-link">
                Alohida kirish sahifasini ochish
              </a>
            </small>
          </form>
        </div>
      )}
    </main>
  );
}

function Stat({ icon, n, label }: { icon: React.ReactNode; n: string; label: string }) {
  return (
    <div className="stat">
      <span>{icon}</span>
      <strong>{n}</strong>
      <small>{label}</small>
    </div>
  );
}

function Match({ a, b, sa, sb }: { a: string; b: string; sa: string; sb: string }) {
  return (
    <div className="match">
      <div className={sa > sb ? 'winner' : ''}>
        {a}
        <b>{sa}</b>
      </div>
      <div className={sb > sa ? 'winner' : ''}>
        {b}
        <b>{sb}</b>
      </div>
    </div>
  );
}
