'use client';

import Link from 'next/link';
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
  QrCode,
  Search,
  Shield,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  createInitialBracket,
  recordMatchWinner,
  securePick,
  simulateCurrentRound,
  type TournamentBracket,
} from '@/lib/bracket';
import ChainedBracket from '@/components/ChainedBracket';
import { useFirebaseAuth } from '@/components/FirebaseAuthProvider';
import GoogleSignInButton from '@/components/GoogleSignInButton';
import SportInsightsSection from '@/components/SportInsightsSection';
import { getSport, sportRules } from '@/lib/sports';
import type { SportScheduleEntry } from '@/lib/sport-insights';
import type { EnrichedTournament, PublicParticipant } from '@/lib/tournament-data';
import trophyOrbImg from '@/public/3d-trophy.png';

const sports = [
  ['Futbol', 'sprite-0', '36 ta jamoa', 'green', 'futbol', true],
  ['Voleybol', 'sprite-1', '36 ta jamoa', 'blue', 'voleybol', true],
  ['Basketbol', 'sprite-2', '36 ta jamoa', 'orange', 'basketbol', true],
  ['Shaxmat', 'sprite-3', '36 ishtirokchi', 'gold', 'shaxmat', false],
  ['Shashka', 'sprite-4', '36 ishtirokchi', 'brown', 'shashka', false],
  ['Stol tennisi', 'sprite-5', '36 ishtirokchi', 'red', 'stol-tennisi', false],
  ['Badminton', 'sprite-6', '36 ishtirokchi', 'cyan', 'badminton', false],
  ['Gandbol', 'sprite-7', '36 ta jamoa', 'purple', 'gandbol', true],
  ['Yugurish', 'sprite-8', '36 ishtirokchi', 'lime', 'yugurish', false],
] as const;

const STAGE_STEPS = [36, 18, 9, 5, 3, 2, 1] as const;

const STATUS_LABELS_UZ: Record<string, string> = {
  DRAFT: 'Qoralama',
  REGISTRATION_OPEN: 'Ro‘yxatdan o‘tish ochiq',
  REGISTRATION_CLOSED: 'Ro‘yxat yopilgan',
  DRAW_READY: 'Qur’aga tayyor',
  DRAW_COMPLETED: 'Qur’a yakunlandi',
  IN_PROGRESS: 'Musobaqa jarayonida',
  COMPLETED: 'Yakunlangan',
};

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

export type TournamentSummary = EnrichedTournament;

export type RosterEntry = Pick<PublicParticipant, 'id' | 'seed' | 'name' | 'faculty' | 'course'>;

export type ReminderTierKey = '24h' | '12h' | '1h' | '5m';

export type NotificationItem = {
  id: string;
  category: 'STATUS' | 'MATCH' | 'REGISTRATION';
  title: string;
  message: string;
  href: string;
  createdAt: string;
  tierKey?: ReminderTierKey;
};

export type ReminderCheckpoint = {
  key: ReminderTierKey;
  label: string;
  shortLabel: string;
  triggerAt: string;
  status: 'SENT' | 'SCHEDULED';
};

export type ScheduledMatchItem = {
  id: string;
  tournamentId: string;
  tournamentName: string;
  sportSlug: string;
  sportName: string;
  isTeam: boolean;
  roundLabel: string;
  matchNumber: number;
  teamA: string;
  teamB: string;
  venue: string;
  scheduledAt: string;
  checkpoints: ReminderCheckpoint[];
};

type HomeClientProps = {
  initialTournaments: TournamentSummary[];
  initialRoster: RosterEntry[];
  initialBracket: TournamentBracket | null;
  initialSportSchedules?: SportScheduleEntry[];
  initialNotifications: NotificationItem[];
  initialSchedules: ScheduledMatchItem[];
  initialSportSlug?: string;
  initialNowMs?: number;
};

const READ_STORAGE_KEY = 'bsmi_read_notifications';
const NOTIF_TARGET_KEY = 'bsmi_notif_target';

function formatUzDateTime(iso: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return '';
  const uz = new Date(ms + 5 * 60 * 60 * 1000);
  const dd = String(uz.getUTCDate()).padStart(2, '0');
  const mm = String(uz.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = uz.getUTCFullYear();
  const hh = String(uz.getUTCHours()).padStart(2, '0');
  const min = String(uz.getUTCMinutes()).padStart(2, '0');
  return `${dd}.${mm}.${yyyy}, ${hh}:${min}`;
}

function formatCountdown(targetIso: string, nowMs: number): string {
  const diff = new Date(targetIso).getTime() - nowMs;
  if (diff <= 0) return 'Boshlandi';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days} kun ${String(hours).padStart(2, '0')} soat`;
  if (hours > 0) return `${String(hours).padStart(2, '0')} soat ${String(mins).padStart(2, '0')} daq`;
  return `${String(mins).padStart(2, '0')} daq ${String(secs).padStart(2, '0')} son`;
}

function MatchCountdown({ targetIso, initialNowMs }: { targetIso: string; initialNowMs: number }) {
  const [nowMs, setNowMs] = useState<number>(initialNowMs);

  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return <strong className="tabular-nums">{formatCountdown(targetIso, nowMs)}</strong>;
}

export default function HomeClient({
  initialTournaments,
  initialRoster,
  initialBracket,
  initialSportSchedules = [],
  initialNotifications,
  initialSchedules,
  initialSportSlug = 'futbol',
  initialNowMs = 0,
}: HomeClientProps) {
  const [menu, setMenu] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [draw, setDraw] = useState(false);
  const [tab, setTab] = useState('Barchasi');

  const [tournaments, setTournaments] = useState<TournamentSummary[]>(initialTournaments);
  const [selectedSportSlug, setSelectedSportSlug] = useState<string>(initialSportSlug);
  const [activeRoster, setActiveRoster] = useState<RosterEntry[]>(initialRoster);
  const [activeBracket, setActiveBracket] = useState<TournamentBracket | null>(initialBracket);
  const [activeSportSchedules, setActiveSportSchedules] = useState<SportScheduleEntry[]>(initialSportSchedules);
  const [showRosterDrawer, setShowRosterDrawer] = useState(false);

  const [drawPool, setDrawPool] = useState<string[]>(() =>
    initialBracket ? [] : initialRoster.map((p) => p.name),
  );
  const [demoBracket, setDemoBracket] = useState<TournamentBracket | null>(initialBracket);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>(initialNotifications);
  const [schedules, setSchedules] = useState<ScheduledMatchItem[]>(initialSchedules);
  const [notifSport, setNotifSport] = useState('');
  const [notifTarget, setNotifTarget] = useState('');
  const [notifPool, setNotifPool] = useState<RosterEntry[]>(initialRoster);
  const [activeTiers, setActiveTiers] = useState<Record<ReminderTierKey, boolean>>({
    '24h': true,
    '12h': true,
    '1h': true,
    '5m': true,
  });
  const [browserNotifStatus, setBrowserNotifStatus] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('default');
  const [notifSubscribeNotice, setNotifSubscribeNotice] = useState('');
  const [liveToast, setLiveToast] = useState<{ id: string; title: string; message: string } | null>(null);

  const [readIds, setReadIds] = useState<string[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'ALL' | 'STATUS' | 'MATCH'>('ALL');

  const headerActionsRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const announcedToastIdsRef = useRef<Set<string>>(new Set());

  const initialTournamentMatch =
    initialTournaments.find((t) => t.sport?.slug === initialSportSlug) || initialTournaments[0] || null;
  const rosterCacheRef = useRef<
    Map<
      string,
      {
        bracket: TournamentBracket | null;
        participants: RosterEntry[];
        schedules: SportScheduleEntry[];
      }
    >
  >(
    new Map(
      initialTournamentMatch
        ? [
            [
              initialTournamentMatch.id,
              {
                bracket: initialBracket,
                participants: initialRoster,
                schedules: initialSportSchedules,
              },
            ],
          ]
        : [],
    ),
  );
  const didInitFilterRef = useRef(false);
  const notifSportRef = useRef(notifSport);
  const notifTargetRef = useRef(notifTarget);
  notifSportRef.current = notifSport;
  notifTargetRef.current = notifTarget;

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

  const {
    firebaseUser,
    firestoreProfile,
    authBusy: googleBusy,
    authError: googleError,
    clearAuthError: clearGoogleError,
    signInWithGoogleAccount,
    signOutGoogleAccount,
    syncProfileToFirestore,
  } = useFirebaseAuth();

  const [adminLogin, setAdminLogin] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupRequired, setSetupRequired] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [trophySrc, setTrophySrc] = useState<string>(trophyOrbImg.src);
  const [trophyFallback, setTrophyFallback] = useState(false);

  const loadNotifications = async (sportOverride?: string, targetOverride?: string) => {
    try {
      const sportVal = typeof sportOverride === 'string' ? sportOverride : notifSportRef.current;
      const targetVal = typeof targetOverride === 'string' ? targetOverride : notifTargetRef.current;
      const params = new URLSearchParams();
      if (sportVal) params.set('sport', sportVal);
      if (targetVal) params.set('target', targetVal);
      const qs = params.toString();
      const res = await fetch(`/api/notifications${qs ? `?${qs}` : ''}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.notifications)) {
          setNotifications(data.notifications);
          const freshAlert = data.notifications.find(
            (n: NotificationItem) =>
              n.tierKey &&
              activeTiers[n.tierKey] &&
              !announcedToastIdsRef.current.has(n.id),
          );
          if (freshAlert) {
            announcedToastIdsRef.current.add(freshAlert.id);
            setLiveToast({
              id: freshAlert.id,
              title: freshAlert.title,
              message: freshAlert.message,
            });
            if (
              typeof window !== 'undefined' &&
              'Notification' in window &&
              window.Notification.permission === 'granted'
            ) {
              try {
                new window.Notification(freshAlert.title, { body: freshAlert.message });
              } catch {
                // Ignore browser notification constructor error
              }
            }
          }
        }
        if (Array.isArray(data?.schedules)) {
          setSchedules(data.schedules);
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

  const activeTournament = useMemo(() => {
    return (
      tournaments.find((t) => t.sport?.slug === selectedSportSlug) ||
      tournaments[0] ||
      null
    );
  }, [tournaments, selectedSportSlug]);

  useEffect(() => {
    if (!activeTournament) return;
    const cached = rosterCacheRef.current.get(activeTournament.id);
    if (cached) {
      setActiveRoster(cached.participants);
      setActiveBracket(cached.bracket);
      setActiveSportSchedules(cached.schedules);
      setDrawPool(cached.bracket ? [] : cached.participants.map((p) => p.name));
      setDemoBracket(cached.bracket);
      return;
    }

    let mounted = true;
    fetch(`/api/tournaments/${activeTournament.id}/matches`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!mounted || !data) return;
        const list = Array.isArray(data.participants) ? data.participants : [];
        const bracket = data.bracket || null;
        const sportSchedules = Array.isArray(data.schedules) ? data.schedules : [];
        rosterCacheRef.current.set(activeTournament.id, {
          bracket,
          participants: list,
          schedules: sportSchedules,
        });
        setActiveRoster(list);
        setActiveBracket(bracket);
        setActiveSportSchedules(sportSchedules);
        setDrawPool(bracket ? [] : list.map((p: RosterEntry) => p.name));
        setDemoBracket(bracket);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [activeTournament?.id]);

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
    clearGoogleError();
    setShowProfile(true);
    loadProfile();
  };

  const handleGoogleSignIn = async () => {
    setProfileError('');
    setProfileSaved('');
    const result = await signInWithGoogleAccount();
    if (!result) return;
    if (result.profile) {
      setProfile(result.profile);
      setProfileRegs(result.registrations);
      setProfileForm({
        firstName: result.profile.firstName || '',
        lastName: result.profile.lastName || '',
        faculty: result.profile.faculty || '',
        course: result.profile.course ? String(result.profile.course) : '',
      });
      setEditingProfile(false);
      setProfileSaved('Google hisobi muvaffaqiyatli ulandi');
    }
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
      const courseVal = profileForm.course ? Number(profileForm.course) : null;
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
          course: courseVal,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileError(data?.error || 'Profilni saqlashda xatolik');
        setProfileLoading(false);
        return;
      }
      await syncProfileToFirestore({
        firstName: profileForm.firstName.trim(),
        lastName: profileForm.lastName.trim(),
        faculty: profileForm.faculty.trim(),
        course: courseVal,
      });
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
    if (firebaseUser) {
      await signOutGoogleAccount();
    } else {
      await fetch('/api/profile', {
        method: 'DELETE',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    }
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
    let savedTarget = '';
    try {
      const stored = window.localStorage.getItem(READ_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) setReadIds(parsed);
      }
      savedTarget = window.localStorage.getItem(NOTIF_TARGET_KEY) || '';
      if (savedTarget) setNotifTarget(savedTarget);
    } catch {
      // Ignore storage errors
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      setBrowserNotifStatus(window.Notification.permission);
    } else {
      setBrowserNotifStatus('unsupported');
    }

    loadProfile();
    if (savedTarget) {
      loadNotifications('', savedTarget);
    }

    const interval = window.setInterval(() => loadNotifications(), 20000);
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

  useEffect(() => {
    if (!didInitFilterRef.current) {
      didInitFilterRef.current = true;
      return;
    }
    loadNotifications(notifSport, notifTarget);
  }, [notifSport, notifTarget]);

  useEffect(() => {
    if (!notifSport) {
      setNotifPool(activeRoster);
      return;
    }
    const targetTournament = tournaments.find((t) => t.sport?.slug === notifSport);
    if (!targetTournament) return;

    const cached = rosterCacheRef.current.get(targetTournament.id);
    if (cached) {
      setNotifPool(cached.participants);
      return;
    }

    let mounted = true;
    fetch(`/api/tournaments/${targetTournament.id}/matches`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!mounted || !data) return;
        const participants = Array.isArray(data.participants) ? data.participants : [];
        const sportSchedules = Array.isArray(data.schedules) ? data.schedules : [];
        rosterCacheRef.current.set(targetTournament.id, {
          bracket: data.bracket || null,
          participants,
          schedules: sportSchedules,
        });
        setNotifPool(participants);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [notifSport, tournaments, activeRoster]);

  const requestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserNotifStatus('unsupported');
      return;
    }
    const perm = await window.Notification.requestPermission();
    setBrowserNotifStatus(perm);
  };

  const subscribeTeamNotifications = async () => {
    const targetName =
      notifTarget.trim() ||
      (profile ? `${profile.firstName} ${profile.lastName}`.trim() : '') ||
      notifPool[0]?.name ||
      '';
    if (!targetName) return;
    setNotifSubscribeNotice('');
    try {
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ targetName, sportSlug: notifSport || selectedSportSlug }),
      });
      if (res.ok) {
        setNotifTarget(targetName);
        try {
          window.localStorage.setItem(NOTIF_TARGET_KEY, targetName);
        } catch {
          // Ignore storage error
        }
        setNotifSubscribeNotice(
          `${targetName} uchun 1 kun, yarim kun, 1 soat va 5 daqiqa oldin eslatmalar faollashtirildi.`,
        );
        loadNotifications(notifSport, targetName);
      }
    } catch {
      // Ignore error
    }
  };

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

  const openDrawDemoModal = () => {
    if (activeBracket) {
      setDemoBracket(activeBracket);
      setDrawPool([]);
    } else {
      setDemoBracket(null);
      setDrawPool(activeRoster.map((p) => p.name));
    }
    setDraw(true);
  };

  const createEmptySkeleton = (total: number): TournamentBracket => {
    const matchCount = Math.ceil(total / 2);
    const matches = Array.from({ length: matchCount }, (_, idx) => ({
      id: `r1-m${idx + 1}`,
      roundNumber: 1,
      matchNumber: idx + 1,
      a: null,
      b: null,
      scoreA: null,
      scoreB: null,
      winner: null,
      isBye: false,
      status: 'PENDING' as const,
    }));
    return {
      totalEntries: total,
      currentRound: 1,
      champion: null,
      rounds: [
        {
          roundNumber: 1,
          label: `${total}/1 · ${matchCount} juftlik`,
          entryCount: total,
          matches,
        },
      ],
    };
  };

  const drawNextPair = () => {
    if (!drawPool.length) return;
    const copy = [...drawPool];
    const shuffled = securePick(copy);
    const pickA = shuffled.shift() ?? null;
    const pickB = shuffled.shift() ?? null;
    setDrawPool(shuffled);

    setDemoBracket((prev) => {
      const base = prev
        ? { ...prev, rounds: prev.rounds.map((r) => ({ ...r, matches: r.matches.map((m) => ({ ...m })) })) }
        : createEmptySkeleton(activeRoster.length || 36);
      const r1 = base.rounds[0];
      const nextSlot = r1.matches.find((m) => !m.a);
      if (nextSlot) {
        nextSlot.a = pickA;
        nextSlot.b = pickB;
        nextSlot.isBye = Boolean(pickA && !pickB);
        if (nextSlot.isBye) {
          nextSlot.winner = pickA;
          nextSlot.status = 'COMPLETED';
        }
      }
      return base;
    });
  };

  const drawAllPairs = () => {
    const names = activeRoster.map((p) => p.name);
    if (!names.length) return;
    const shuffled = securePick(names);
    setDemoBracket(createInitialBracket(shuffled));
    setDrawPool([]);
  };

  const advanceDemoRound = () => {
    if (!demoBracket || drawPool.length > 0 || demoBracket.champion) return;
    setDemoBracket((prev) => (prev ? simulateCurrentRound(prev) : prev));
  };

  const pickDemoWinner = (matchId: string, winner: string) => {
    if (!demoBracket || drawPool.length > 0) return;
    setDemoBracket((prev) => (prev ? recordMatchWinner(prev, matchId, winner) : prev));
  };

  const resetDemoDraw = () => {
    setDemoBracket(null);
    setDrawPool(activeRoster.map((p) => p.name));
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

  const totalParticipantsCount = useMemo(
    () => tournaments.reduce((sum, t) => sum + (t.approvedCount ?? 0), 0),
    [tournaments],
  );
  const championsCount = useMemo(
    () => tournaments.filter((t) => Boolean(t.bracket?.champion)).length,
    [tournaments],
  );

  const activeEntryCount = activeBracket
    ? activeBracket.champion
      ? 1
      : (activeBracket.rounds[activeBracket.rounds.length - 1]?.entryCount ?? activeRoster.length)
    : activeRoster.length;

  const firstRoundMatch = activeBracket?.rounds[0]?.matches[0];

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
            ['Xabarnomalar', '#notifications'],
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
                      <Link
                        key={t.id}
                        href={t.sport?.slug ? `/sports/${t.sport.slug}` : '#matches'}
                        className="search-item"
                        onClick={() => {
                          if (t.sport?.slug) setSelectedSportSlug(t.sport.slug);
                          setSearchOpen(false);
                        }}
                      >
                        <Trophy size={15} className="gold-text" />
                        <div>
                          <b>{t.name}</b>
                          <small>
                            {t.sport?.nameUz || 'Turnir'} · {t.approvedCount ?? 36} ta
                          </small>
                        </div>
                        <span className={`status ${t.status.toLowerCase()}`}>
                          {STATUS_LABELS_UZ[t.status] || t.status}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}

                {searchResults.matchedSports.length > 0 && (
                  <div className="search-group">
                    <div className="search-group-label">Sport turlari</div>
                    {searchResults.matchedSports.map((s) => (
                      <Link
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
                      </Link>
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
                            <small>{formatUzDateTime(item.createdAt)}</small>
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <div className="notif-empty">Hozircha bildirishnomalar yo‘q</div>
                  )}
                </div>
                <a
                  href="#notifications"
                  className="notif-popover-footer"
                  onClick={() => setNotifOpen(false)}
                >
                  Xabarnomalar bo‘limini ochish <ArrowRight size={14} />
                </a>
              </div>
            )}
          </div>

          <button
            className="icon-btn profile-trigger"
            onClick={openProfileModal}
            title={firebaseUser?.email || 'Mening profilim'}
            aria-label="Mening profilim"
          >
            {firebaseUser?.photoURL ? (
              <img
                src={firebaseUser.photoURL}
                alt={firebaseUser.displayName || 'Profil'}
                className="profile-avatar-img"
                referrerPolicy="no-referrer"
              />
            ) : (
              <CircleUserRound size={19} />
            )}
            <span className="profile-badge-name">
              {profile?.firstName ||
                firestoreProfile?.firstName ||
                firebaseUser?.displayName?.split(' ')[0] ||
                'Kirish'}
            </span>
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
                <Link
                  key={t.id}
                  href={t.sport?.slug ? `/sports/${t.sport.slug}` : '#matches'}
                  onClick={() => setMenu(false)}
                >
                  {t.name}
                </Link>
              ))}
              {searchResults.matchedSports.map((s) => (
                <Link key={s.slug} href={`/sports/${s.slug}`} onClick={() => setMenu(false)}>
                  → {s.nameUz}
                </Link>
              ))}
            </div>
          )}
          {[
            ['Bosh sahifa', '#'],
            ['Turnirlar', '#matches'],
            ['Sport turlari', '#sports'],
            ['Qur’a tashlash', '#draw'],
            ['Xabarnomalar', '#notifications'],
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
            <Link className="btn gold" href="/register">
              Turnirga qo‘shiling <ArrowRight size={17} />
            </Link>
            <a className="text-link" href="#matches">
              <Play size={15} fill="currentColor" /> Turnirlarni ko‘rish
            </a>
          </div>
        </div>
        <div className="hero-art">
          <div className="ring ring-one" />
          <div className="ring ring-two" />
          {trophyFallback ? (
            <div className="orb trophy-orb trophy-fallback" aria-label="Chempionlik kubogi">
              <Trophy size={108} strokeWidth={1.6} />
            </div>
          ) : (
            <img
              className="orb trophy-orb"
              src={trophySrc}
              width={168}
              height={168}
              alt="Chempionlik kubogi"
              onError={() => {
                if (trophySrc !== '/3d-trophy.png') {
                  setTrophySrc('/3d-trophy.png');
                } else {
                  setTrophyFallback(true);
                }
              }}
            />
          )}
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
        <Stat icon={<CalendarDays />} n={String(tournaments.length || 9).padStart(2, '0')} label="Faol turnir" />
        <Stat icon={<Users />} n={String(totalParticipantsCount || 324)} label="Ishtirokchi" />
        <Stat icon={<Crown />} n={String(championsCount).padStart(2, '0')} label="Chempion" />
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
            <Link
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
            </Link>
          ))}
        </div>
      </section>

      <section className="section" id="matches">
        <div className="section-head">
          <div>
            <div className="eyebrow">
              LIVE ARENA <span className="live-dot" />
            </div>
            <h2>
              Faol <em>turnirlar</em> va jamoalar
            </h2>
          </div>
          <div className="sport-switcher" role="tablist" aria-label="Sport turini tanlang">
            {sportRules.map((s) => (
              <button
                key={s.slug}
                type="button"
                role="tab"
                aria-selected={selectedSportSlug === s.slug}
                className={selectedSportSlug === s.slug ? 'active' : ''}
                onClick={() => setSelectedSportSlug(s.slug)}
              >
                {s.nameUz}
              </button>
            ))}
          </div>
        </div>

        <div className="split">
          <div>
            <div className="tournament-card">
              <div className="tournament-top">
                <span className="badge">
                  {STATUS_LABELS_UZ[activeTournament?.status || 'DRAW_READY'] || activeTournament?.status}
                </span>
                <span className="muted">{activeTournament?.sport?.nameUz || 'Futbol'}</span>
              </div>
              <h3>{activeTournament?.name || 'BSMI FUTBOL KUBOGI'}</h3>
              <p className="tabular-nums">
                <Users size={15} /> {activeRoster.length || 36} ta tasdiqlangan{' '}
                {activeTournament?.sport?.isTeam ? 'jamoa' : 'sportchi'} &nbsp; <span>•</span> &nbsp;{' '}
                {activeBracket
                  ? `${activeBracket.rounds.length}-bosqich (${activeEntryCount} ta qoldi)`
                  : '0 ta o‘yin · Qur’aga tayyor'}
              </p>

              <div className="stage-track compact" aria-label="Bosqichlar tartibi">
                {STAGE_STEPS.map((count, idx) => {
                  const isCurrent = activeEntryCount === count || (count === 1 && Boolean(activeBracket?.champion));
                  const isPassed = Boolean(activeBracket?.champion) ? count > 1 : activeEntryCount < count;
                  return (
                    <div className="stage-node-wrap" key={count}>
                      <div className={`stage-node tabular-nums ${isCurrent ? 'active' : isPassed ? 'passed' : ''}`}>
                        <strong>{count === 1 ? '1' : `${count}/1`}</strong>
                        <small>{count === 1 ? 'Chempion' : count === 2 ? 'Final' : `${Math.ceil(count / 2)} juft`}</small>
                      </div>
                      {idx < STAGE_STEPS.length - 1 && <span className="stage-arrow">→</span>}
                    </div>
                  );
                })}
              </div>

              <div className="tournament-card-actions">
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setShowRosterDrawer((v) => !v)}
                >
                  {showRosterDrawer
                    ? 'Ro‘yxatni yashirish'
                    : `36 ta ishtirokchini ko‘rish (${activeRoster.length})`}{' '}
                  <ArrowRight size={15} />
                </button>
                <Link className="text-link" href={`/sports/${selectedSportSlug}`}>
                  Sport sahifasi <ArrowRight size={15} />
                </Link>
              </div>
            </div>

            {showRosterDrawer && (
              <div className="home-roster-box">
                <div className="roster-grid">
                  {activeRoster.map((p) => (
                    <div className="roster-item" key={p.id}>
                      <span className="roster-seed tabular-nums">{String(p.seed).padStart(2, '0')}</span>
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
              </div>
            )}
          </div>

          <div className="next-match">
            <div className="eyebrow">
              {activeBracket?.champion ? 'TURNIR CHEMPIONI' : firstRoundMatch ? 'JORIY JUFTLIK' : 'QUR’A HOLATI'}
            </div>
            <div className="match-meta">
              <span>
                {activeBracket
                  ? activeBracket.rounds[activeBracket.rounds.length - 1]?.label
                  : '1-BOSQICH KUTILMOQDA'}
              </span>
              <span className="tabular-nums">
                <Clock3 size={14} /> {activeRoster.length || 36} ta ishtirokchi
              </span>
            </div>
            {activeBracket?.champion ? (
              <div className="teams">
                <div>
                  <span className="team-logo">🏆</span>
                  <b>{activeBracket.champion}</b>
                  <small>G‘OLIB</small>
                </div>
              </div>
            ) : firstRoundMatch ? (
              <div className="teams">
                <div>
                  <span className="team-logo">A</span>
                  <b>{firstRoundMatch.a || 'TBD'}</b>
                  <small>{activeTournament?.sport?.nameUz}</small>
                </div>
                <strong>VS</strong>
                <div>
                  <span className="team-logo alt">B</span>
                  <b>{firstRoundMatch.b || 'BYE'}</b>
                  <small>{activeTournament?.sport?.nameUz}</small>
                </div>
              </div>
            ) : (
              <div className="teams">
                <div>
                  <span className="team-logo">36</span>
                  <b>{activeRoster[0]?.name || '1-ishtirokchi'}</b>
                  <small>TASDIQLANGAN</small>
                </div>
                <strong>VS</strong>
                <div>
                  <span className="team-logo alt">18</span>
                  <b>{activeRoster[1]?.name || '2-ishtirokchi'}</b>
                  <small>QUR’A KUTMOQDA</small>
                </div>
              </div>
            )}
            <div className="venue">BSMI sport majmuasi · Rasmiy musobaqa jadvali</div>
          </div>
        </div>

        {(() => {
          const activeRule = sportRules.find((r) => r.slug === selectedSportSlug);
          return (
            <SportInsightsSection
              sportSlug={selectedSportSlug}
              sportName={activeRule?.nameUz || activeTournament?.sport?.nameUz || 'Futbol'}
              isTeam={activeRule?.isTeam ?? Boolean(activeTournament?.sport?.isTeam)}
              resultLabel={activeRule?.resultLabel || 'Natija'}
              bracket={activeBracket}
              participants={activeRoster}
              schedules={activeSportSchedules}
              initialNowMs={initialNowMs}
              layout="compact"
            />
          );
        })()}
      </section>

      <section className="section draw-section" id="draw">
        <div className="draw-copy">
          <div className="eyebrow">ZANJIRSIMON QUR’A TIZIMI</div>
          <h2>
            Zanjirsimon <em>qur’a</em>
          </h2>
          <p>
            {activeTournament?.name} uchun tasdiqlangan {activeRoster.length || 36} ta ishtirokchi 36/1 → 18/1 → 9/1 →
            5/1 → 3/1 → 2/1 → 1 Chempion zanjiriga juftlikma-juftlik joylashtiriladi.
          </p>
          <button className="btn gold" onClick={openDrawDemoModal}>
            <Play size={16} fill="currentColor" /> Zanjirsimon qur’ani ochish ({activeRoster.length || 36}/1)
          </button>
        </div>
        <div className="draw-visual">
          <div className="draw-preview-chain" aria-hidden="true">
            <div className="draw-preview-col">
              <div className="draw-preview-node">
                <strong className="tabular-nums">36/1</strong>
                <small>18 juftlik</small>
              </div>
              <div className="draw-preview-node">
                <strong className="tabular-nums">18/1</strong>
                <small>9 juftlik</small>
              </div>
            </div>
            <span className="draw-preview-arrow">→</span>
            <div className="draw-preview-col">
              <div className="draw-preview-node">
                <strong className="tabular-nums">9/1</strong>
                <small>4 juft + BYE</small>
              </div>
              <div className="draw-preview-node">
                <strong className="tabular-nums">5/1 → 3/1</strong>
                <small>Yarim final</small>
              </div>
            </div>
            <span className="draw-preview-arrow">→</span>
            <div className="draw-preview-col">
              <div className="draw-preview-node champ">
                <strong className="tabular-nums">2/1 → 1</strong>
                <small>Final · Chempion</small>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="results">
        <div className="section-head">
          <div>
            <div className="eyebrow">ZANJIRSIMON SETKA · 36/1 → 1</div>
            <h2>
              {activeTournament?.sport?.nameUz || 'Turnir'} <em>zanjiri</em>
            </h2>
          </div>
          <div className="tournament-card-actions">
            <Link className="text-link" href={`/sports/${selectedSportSlug}`}>
              Barchasini ko‘rish <ArrowRight size={15} />
            </Link>
          </div>
        </div>

        <ChainedBracket
          bracket={activeBracket}
          totalEntries={activeRoster.length || 36}
          maxHeight={620}
        />
      </section>

      <section className="section" id="notifications">
        <div className="section-head">
          <div>
            <div className="eyebrow">XABARNOMALAR VA ESLATMALAR</div>
            <h2>
              O‘yinchilar va jamoalar uchun <em>xabarnomalar</em>
            </h2>
          </div>
          <div className="tournament-card-actions">
            {browserNotifStatus !== 'unsupported' && (
              <button
                type="button"
                className={browserNotifStatus === 'granted' ? 'btn outline' : 'btn gold'}
                onClick={requestBrowserNotifications}
              >
                <Bell size={15} />{' '}
                {browserNotifStatus === 'granted'
                  ? 'Brauzer xabarlari yoqilgan'
                  : browserNotifStatus === 'denied'
                    ? 'Brauzer xabarlari bloklangan'
                    : 'Brauzer xabarlarini yoqish'}
              </button>
            )}
            {unreadCount > 0 && (
              <button type="button" className="text-link" onClick={markAllRead}>
                <CheckCheck size={15} /> Hammasini o‘qish
              </button>
            )}
          </div>
        </div>

        <div className="notif-controls-bar">
          <select
            className="admin-select"
            value={notifSport}
            onChange={(e) => {
              setNotifSport(e.target.value);
              setNotifTarget('');
            }}
            aria-label="Sport turini tanlang"
          >
            <option value="">Barcha sport turlari (9 ta)</option>
            {sportRules.map((s) => (
              <option value={s.slug} key={s.slug}>
                {s.nameUz}
              </option>
            ))}
          </select>

          <select
            className="admin-select"
            value={notifTarget}
            onChange={(e) => {
              const val = e.target.value;
              setNotifTarget(val);
              try {
                if (val) window.localStorage.setItem(NOTIF_TARGET_KEY, val);
                else window.localStorage.removeItem(NOTIF_TARGET_KEY);
              } catch {
                // Ignore storage error
              }
            }}
            aria-label="Jamoa yoki o‘yinchini tanlang"
          >
            <option value="">Barcha o‘yinchilar va jamoa a’zolari</option>
            {notifPool.map((p) => (
              <option value={p.name} key={p.id}>
                {p.name} ({p.faculty})
              </option>
            ))}
          </select>

          <div className="tier-toggles" role="group" aria-label="Eslatma vaqtlari">
            {(
              [
                ['24h', '1 kun oldin'],
                ['12h', 'Yarim kun oldin'],
                ['1h', '1 soat oldin'],
                ['5m', '5 daqiqa oldin'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`tier-toggle ${activeTiers[key] ? 'active' : ''}`}
                onClick={() => setActiveTiers((t) => ({ ...t, [key]: !t[key] }))}
              >
                {label}
              </button>
            ))}
          </div>

          <button type="button" className="btn gold" onClick={subscribeTeamNotifications}>
            Eslatmani faollashtirish
          </button>
        </div>

        {notifSubscribeNotice && <p className="success-message notif-confirm">{notifSubscribeNotice}</p>}

        <div className="notif-center-grid">
          <div className="notif-center-card">
            <div className="notif-card-head">
              <h3>Faol xabarlar oqimi</h3>
              <span className="tabular-nums">{visibleNotifications.length} ta xabar</span>
            </div>
            <div className="notif-feed-list">
              {visibleNotifications
                .filter((item) => !item.tierKey || activeTiers[item.tierKey])
                .map((item) => {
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
                        <small className="tabular-nums">{formatUzDateTime(item.createdAt)}</small>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="notif-center-card">
            <div className="notif-card-head">
              <h3>Yaqin uchrashuv eslatmalari</h3>
              <span className="tabular-nums">1 kun · Yarim kun · 1 soat · 5 daqiqa</span>
            </div>
            <div className="schedule-list">
              {schedules.slice(0, 8).map((m) => (
                <div className="schedule-card" key={m.id}>
                  <div className="schedule-card-top">
                    <span>
                      {m.sportName} · {m.roundLabel}
                    </span>
                    <MatchCountdown targetIso={m.scheduledAt} initialNowMs={initialNowMs} />
                  </div>
                  <div className="schedule-matchup">
                    <b>{m.teamA}</b>
                    <span>VS</span>
                    <b>{m.teamB}</b>
                  </div>
                  <div className="schedule-meta tabular-nums">
                    {formatUzDateTime(m.scheduledAt)} · {m.venue}
                  </div>
                  <div className="checkpoint-row">
                    {m.checkpoints
                      .filter((cp) => activeTiers[cp.key])
                      .map((cp) => (
                        <span
                          key={cp.key}
                          className={`checkpoint-item ${cp.status === 'SENT' ? 'sent' : 'queued'}`}
                          title={formatUzDateTime(cp.triggerAt)}
                        >
                          <b>{cp.shortLabel}</b>
                          <small>{cp.status === 'SENT' ? 'Yuborildi' : 'Rejada'}</small>
                        </span>
                      ))}
                  </div>
                </div>
              ))}
              {schedules.length === 0 && (
                <p className="muted">Tanlangan jamoa yoki o‘yinchi uchun yaqin uchrashuvlar topilmadi.</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {liveToast && (
        <div className="live-toast" role="status">
          <Bell size={18} className="gold-text" />
          <div className="live-toast-body">
            <b>{liveToast.title}</b>
            <p>{liveToast.message}</p>
          </div>
          <button
            type="button"
            className="search-clear"
            onClick={() => setLiveToast(null)}
            aria-label="Yopish"
          >
            <X size={15} />
          </button>
        </div>
      )}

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
          <div className="modal draw-chain-modal">
            <button type="button" className="close" onClick={() => setDraw(false)} aria-label="Yopish">
              <X />
            </button>
            <div className="draw-chain-top">
              <div>
                <div className="eyebrow">{activeTournament?.name || 'BSMI SPORT TURNIR'}</div>
                <h2>
                  Zanjirsimon <em>qur’a</em> (36/1 → 1)
                </h2>
              </div>
              <span className="draw-chain-status tabular-nums">
                {drawPool.length > 0
                  ? `Joylashtirildi: ${(activeRoster.length || 36) - drawPool.length} / ${activeRoster.length || 36} · Qoldi: ${drawPool.length}`
                  : demoBracket?.champion
                    ? `Chempion: ${demoBracket.champion}`
                    : `${demoBracket?.rounds[demoBracket.rounds.length - 1]?.label || '36/1'} faol`}
              </span>
            </div>

            <div className="draw-chain-actions">
              {drawPool.length > 0 && (
                <>
                  <button type="button" className="btn gold" onClick={drawNextPair}>
                    Keyingi juftlikni zanjirga joylash
                  </button>
                  <button type="button" className="btn outline" onClick={drawAllPairs}>
                    Hammasini birdan zanjirlash (36/1)
                  </button>
                </>
              )}
              {drawPool.length === 0 && demoBracket && !demoBracket.champion && (
                <button type="button" className="btn gold" onClick={advanceDemoRound}>
                  Keyingi bosqichga o‘tkazish (
                  {demoBracket.rounds[demoBracket.rounds.length - 1]?.entryCount}/1 →{' '}
                  {Math.ceil((demoBracket.rounds[demoBracket.rounds.length - 1]?.entryCount || 2) / 2)}/1)
                </button>
              )}
              <button type="button" className="btn outline" onClick={resetDemoDraw}>
                0-holatga qaytarish
              </button>
            </div>

            <p className="draw-chain-hint">
              {drawPool.length > 0
                ? 'Har bosishda tasodifiy 2 ta ishtirokchi 36/1 zanjiriga juftlik bo‘lib tushadi. Yakunlangach istalgan ishtirokchini bosib keyingi bosqichga chiqarishingiz mumkin.'
                : 'Istalgan juftlikdagi g‘olibni bosing yoki yuqoridagi tugma bilan navbatdagi bosqichni (18/1, 9/1, 5/1, 3/1, 2/1) avtomatik davom ettiring.'}
            </p>

            <ChainedBracket
              bracket={demoBracket}
              totalEntries={activeRoster.length || 36}
              onPickWinner={drawPool.length === 0 ? pickDemoWinner : undefined}
              maxHeight={500}
            />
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

            {firebaseUser ? (
              <div className="google-user-banner">
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={firebaseUser.displayName || 'Google hisob'}
                    className="profile-avatar-img"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <UserCheck size={16} className="gold-text" />
                )}
                <span>Google hisobi ulandi · {firebaseUser.email}</span>
              </div>
            ) : (
              <div className="google-auth-box">
                <GoogleSignInButton
                  onClick={handleGoogleSignIn}
                  busy={googleBusy}
                  variant="gold"
                  label="Google bilan kirish"
                />
                <small className="muted">
                  Google hisobingiz orqali tezkor kiring yoki quyida ma’lumotlarni qo‘lda kiriting.
                </small>
                {googleError && <p className="login-error">{googleError}</p>}
              </div>
            )}

            {profile && !editingProfile ? (
              <>
                <div className="profile-card">
                  {firebaseUser?.photoURL ? (
                    <img
                      src={firebaseUser.photoURL}
                      alt={firebaseUser.displayName || 'Avatar'}
                      className="profile-avatar-lg"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="profile-avatar">{initials}</div>
                  )}
                  <div className="profile-info">
                    <strong>
                      {profile.firstName} {profile.lastName}
                    </strong>
                    <span>
                      {profile.faculty || 'Fakultet kiritilmagan'}
                      {profile.course ? ` · ${profile.course}-kurs` : ''}
                      {firestoreProfile?.primarySport
                        ? ` · ${getSport(firestoreProfile.primarySport)?.nameUz || firestoreProfile.primarySport}`
                        : ''}
                      {firestoreProfile?.jerseyNumber ? ` · #${firestoreProfile.jerseyNumber}` : ''}
                    </span>
                    {firestoreProfile?.athleteCode && (
                      <small className="profile-code-line tabular-nums">
                        Pasport ID: {firestoreProfile.athleteCode}
                        {firestoreProfile.playerRole ? ` · ${firestoreProfile.playerRole}` : ''}
                      </small>
                    )}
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

                <div className="profile-quick-links">
                  <Link className="btn gold" href="/profile" onClick={() => setShowProfile(false)}>
                    To‘liq profil kabineti <ArrowRight size={15} />
                  </Link>
                  <Link
                    className="btn outline"
                    href="/profile?tab=passport"
                    onClick={() => setShowProfile(false)}
                  >
                    <QrCode size={14} /> QR Pasport
                  </Link>
                  <Link
                    className="btn outline"
                    href="/profile?tab=teams"
                    onClick={() => setShowProfile(false)}
                  >
                    <Users size={14} /> Jamoalar
                  </Link>
                </div>

                <div className="profile-regs">
                  <div className="profile-regs-head">
                    <span>Mening arizalarim ({profileRegs.length})</span>
                    <Link className="text-link" href="/register" onClick={() => setShowProfile(false)}>
                      + Turnirga yozilish
                    </Link>
                  </div>
                  {profileRegs.length ? (
                    profileRegs.slice(0, 3).map((reg) => (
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
                  <Link className="btn outline" href="/register" onClick={() => setShowProfile(false)}>
                    Turnirga qo‘shilish
                  </Link>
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
      <strong className="tabular-nums">{n}</strong>
      <small>{label}</small>
    </div>
  );
}
