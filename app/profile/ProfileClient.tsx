'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  Globe2,
  LogOut,
  MailPlus,
  Medal,
  Phone,
  Plus,
  QrCode,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import AthleteAnalyticsCharts, {
  type AthleteAnalyticsPayload,
} from '@/components/AthleteAnalyticsCharts';
import AthleteQrPassport from '@/components/AthleteQrPassport';
import { useFirebaseAuth } from '@/components/FirebaseAuthProvider';
import GoogleSignInButton from '@/components/GoogleSignInButton';
import {
  buildAthleteCode,
  createTeamDoc,
  DEFAULT_NOTIFICATION_PREFS,
  deleteTeamDoc,
  getPublicProfileByUid,
  leaveTeamDoc,
  listPublicProfiles,
  listUserTeamInvites,
  listUserTeams,
  respondToTeamInviteDoc,
  sendTeamInviteDoc,
  type FirestoreTeam,
  type FirestoreTeamInvite,
  type NotificationPreferences,
  type PublicAthleteProfile,
} from '@/lib/firebase-client';
import { getStatusLabelUz } from '@/lib/notifications';
import { getSport, sportRules } from '@/lib/sports';

type TabKey = 'overview' | 'passport' | 'matches' | 'teams' | 'directory' | 'settings';

type OverviewData = {
  profile: {
    id: string;
    firstName: string;
    lastName: string;
    faculty: string;
    course: number | null;
  } | null;
  registrations: {
    id: string;
    status: string;
    createdAt: string;
    tournament?: { id: string; name: string; status: string; sport?: { slug: string; nameUz: string } };
  }[];
  stats: {
    tournamentsCount: number;
    approvedCount: number;
    winsCount: number;
    lossesCount: number;
    winRate: number;
    medals: { gold: number; silver: number; bronze: number; total: number };
  };
  analytics?: AthleteAnalyticsPayload;
  upcomingMatches: {
    id: string;
    tournamentName: string;
    sportSlug: string;
    sportName: string;
    roundLabel: string;
    matchNumber: number;
    teamA: string;
    teamB: string;
    venue: string;
    scheduledAt: string;
    checkpoints: { key: string; shortLabel: string; status: string }[];
  }[];
  matchHistory: {
    id: string;
    tournamentName: string;
    sportSlug: string;
    sportName: string;
    roundLabel: string;
    matchNumber: number;
    opponent: string;
    scoreLabel: string;
    won: boolean;
  }[];
  serverNowMs: number;
};

const BSMI_FACULTIES = [
  'Davolash fakulteti',
  'Pediatriya fakulteti',
  'Stomatologiya fakulteti',
  'Farmatsiya fakulteti',
  'Tibbiy profilaktika fakulteti',
  'Oliy hamshiralik ishi',
  'Xalqaro fakultet',
];

const NOTIF_PREFS_STORAGE_KEY = 'bsmi_profile_notif_prefs';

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

export default function ProfileClient() {
  const searchParams = useSearchParams();
  const inspectedAthleteUid = searchParams.get('athlete');
  const initialTabParam = searchParams.get('tab') as TabKey | null;

  const {
    firebaseUser,
    firestoreProfile,
    authReady,
    authBusy,
    authError,
    clearAuthError,
    signInWithGoogleAccount,
    signOutGoogleAccount,
    syncProfileToFirestore,
  } = useFirebaseAuth();

  const [activeTab, setActiveTab] = useState<TabKey>(
    initialTabParam &&
      ['overview', 'passport', 'matches', 'teams', 'directory', 'settings'].includes(initialTabParam)
      ? initialTabParam
      : 'overview',
  );

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewFailed, setOverviewFailed] = useState(false);

  const [publicTarget, setPublicTarget] = useState<PublicAthleteProfile | null>(null);
  const [publicTargetLoading, setPublicTargetLoading] = useState(false);

  const [directoryList, setDirectoryList] = useState<PublicAthleteProfile[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directorySearch, setDirectorySearch] = useState('');
  const [directorySportFilter, setDirectorySportFilter] = useState('');

  const [teams, setTeams] = useState<FirestoreTeam[]>([]);
  const [incomingInvites, setIncomingInvites] = useState<FirestoreTeamInvite[]>([]);
  const [outgoingInvites, setOutgoingInvites] = useState<FirestoreTeamInvite[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  const [teamActionBusy, setTeamActionBusy] = useState(false);
  const [teamFeedback, setTeamFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [newTeamForm, setNewTeamForm] = useState({
    name: '',
    sportSlug: 'futbol',
    faculty: '',
    maxMembers: '11',
    description: '',
  });
  const [inviteTargetTeamId, setInviteTargetTeamId] = useState<string>('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');

  const [formState, setFormState] = useState({
    firstName: '',
    lastName: '',
    faculty: '',
    course: '',
    phone: '',
    telegram: '',
    primarySport: '',
    playerRole: '',
    jerseyNumber: '',
    bio: '',
    isPublicProfile: false,
  });
  const [achievements, setAchievements] = useState<string[]>([]);
  const [newAchievement, setNewAchievement] = useState('');
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>({
    ...DEFAULT_NOTIFICATION_PREFS,
  });
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [browserPushPerm, setBrowserPushPerm] = useState<'default' | 'granted' | 'denied' | 'unsupported'>(
    'default',
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('Notification' in window) {
      setBrowserPushPerm(window.Notification.permission);
    } else {
      setBrowserPushPerm('unsupported');
    }
    try {
      const savedPrefs = window.localStorage.getItem(NOTIF_PREFS_STORAGE_KEY);
      if (savedPrefs) {
        const parsed = JSON.parse(savedPrefs);
        setNotifPrefs({ ...DEFAULT_NOTIFICATION_PREFS, ...parsed });
      }
    } catch {
      // Ignore storage error
    }
  }, []);

  useEffect(() => {
    if (!inspectedAthleteUid) {
      setPublicTarget(null);
      return;
    }
    let active = true;
    setPublicTargetLoading(true);
    getPublicProfileByUid(inspectedAthleteUid)
      .then((res) => {
        if (active) setPublicTarget(res);
      })
      .catch(() => {
        if (active) setPublicTarget(null);
      })
      .finally(() => {
        if (active) setPublicTargetLoading(false);
      });
    return () => {
      active = false;
    };
  }, [inspectedAthleteUid]);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const qs = new URLSearchParams();
      if (firestoreProfile?.primarySport) qs.set('primarySport', firestoreProfile.primarySport);
      if (firestoreProfile?.displayName || firebaseUser?.displayName) {
        qs.set('displayName', firestoreProfile?.displayName || firebaseUser?.displayName || '');
      }
      const res = await fetch(`/api/profile/overview?${qs.toString()}`);
      if (!res.ok) throw new Error('overview failed');
      setOverview((await res.json()) as OverviewData);
      setOverviewFailed(false);
    } catch {
      setOverviewFailed(true);
    } finally {
      setOverviewLoading(false);
    }
  }, [firestoreProfile?.primarySport, firestoreProfile?.displayName, firebaseUser?.displayName]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const p = firestoreProfile;
    const sp = overview?.profile;
    setFormState({
      firstName: p?.firstName || sp?.firstName || firebaseUser?.displayName?.split(' ')[0] || '',
      lastName:
        p?.lastName ||
        sp?.lastName ||
        firebaseUser?.displayName?.split(' ').slice(1).join(' ') ||
        '',
      faculty: p?.faculty || sp?.faculty || '',
      course: p?.course ? String(p.course) : sp?.course ? String(sp.course) : '',
      phone: p?.phone || '',
      telegram: p?.telegram || '',
      primarySport: p?.primarySport || '',
      playerRole: p?.playerRole || '',
      jerseyNumber: p?.jerseyNumber ? String(p.jerseyNumber) : '',
      bio: p?.bio || '',
      isPublicProfile: Boolean(p?.isPublicProfile),
    });
    if (p?.achievements) {
      setAchievements(p.achievements);
    }
    if (p?.notificationPrefs) {
      setNotifPrefs(p.notificationPrefs);
    }
  }, [firestoreProfile, overview?.profile, firebaseUser?.displayName]);

  const loadTeamsAndInvites = useCallback(async () => {
    if (!firebaseUser?.uid) {
      setTeams([]);
      setIncomingInvites([]);
      setOutgoingInvites([]);
      return;
    }
    setTeamsLoading(true);
    try {
      const [userTeams, invites] = await Promise.all([
        listUserTeams(firebaseUser.uid),
        listUserTeamInvites(firebaseUser.uid, firebaseUser.email || ''),
      ]);
      setTeams(userTeams);
      setIncomingInvites(invites.incoming);
      setOutgoingInvites(invites.outgoing);
      if (userTeams.length > 0 && !inviteTargetTeamId) {
        const captainTeam = userTeams.find((t) => t.captainUid === firebaseUser.uid) || userTeams[0];
        setInviteTargetTeamId(captainTeam.id);
      }
    } catch {
      // Errors logged via handleFirestoreError
    } finally {
      setTeamsLoading(false);
    }
  }, [firebaseUser?.uid, firebaseUser?.email, inviteTargetTeamId]);

  useEffect(() => {
    if (authReady && firebaseUser?.uid) {
      loadTeamsAndInvites();
    }
  }, [authReady, firebaseUser?.uid, loadTeamsAndInvites]);

  const loadDirectory = useCallback(async () => {
    setDirectoryLoading(true);
    try {
      const list = await listPublicProfiles(40);
      setDirectoryList(list);
    } catch {
      setDirectoryList([]);
    } finally {
      setDirectoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'directory') {
      loadDirectory();
    }
  }, [activeTab, loadDirectory]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaveNotice(null);

    const firstName = formState.firstName.trim();
    const lastName = formState.lastName.trim();
    if (!firstName || !lastName) {
      setSaveNotice({ type: 'err', text: 'Ism va familiyani kiriting.' });
      return;
    }

    const courseNum = formState.course ? Number(formState.course) : null;
    if (courseNum !== null && (!Number.isInteger(courseNum) || courseNum < 1 || courseNum > 7)) {
      setSaveNotice({ type: 'err', text: 'Kurs 1 dan 7 gacha bo‘lishi kerak.' });
      return;
    }

    const jerseyNum = formState.jerseyNumber ? Number(formState.jerseyNumber) : null;
    if (jerseyNum !== null && (!Number.isInteger(jerseyNum) || jerseyNum < 1 || jerseyNum > 99)) {
      setSaveNotice({ type: 'err', text: 'Forma raqami 1 dan 99 gacha bo‘lishi kerak.' });
      return;
    }

    setSaveBusy(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          firstName,
          lastName,
          faculty: formState.faculty.trim(),
          course: courseNum,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setSaveNotice({ type: 'err', text: err?.error || 'Profilni saqlab bo‘lmadi.' });
        return;
      }

      try {
        window.localStorage.setItem(NOTIF_PREFS_STORAGE_KEY, JSON.stringify(notifPrefs));
      } catch {
        // Ignore storage error
      }

      if (firebaseUser) {
        await syncProfileToFirestore({
          firstName,
          lastName,
          faculty: formState.faculty.trim(),
          course: courseNum,
          phone: formState.phone.trim(),
          telegram: formState.telegram.trim(),
          primarySport: formState.primarySport,
          playerRole: formState.playerRole.trim(),
          jerseyNumber: jerseyNum,
          bio: formState.bio.trim(),
          achievements,
          isPublicProfile: formState.isPublicProfile,
          notificationPrefs: notifPrefs,
        });
      }

      await loadOverview();
      setSaveNotice({
        type: 'ok',
        text: formState.isPublicProfile
          ? 'Profil saqlandi va boshqa fakultet sportchilari uchun ochildi.'
          : 'Profil ma’lumotlari va sozlamalar saqlandi.',
      });
    } catch {
      setSaveNotice({ type: 'err', text: 'Server bilan bog‘lanishda xatolik.' });
    } finally {
      setSaveBusy(false);
    }
  };

  const handleToggleBrowserPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPushPerm('unsupported');
      return;
    }
    const perm = await window.Notification.requestPermission();
    setBrowserPushPerm(perm);
    if (perm === 'granted') {
      setNotifPrefs((prev) => ({ ...prev, browserPush: true }));
    }
  };

  const handleAddAchievement = () => {
    const clean = newAchievement.trim().slice(0, 100);
    if (!clean || achievements.length >= 8) return;
    if (achievements.includes(clean)) {
      setNewAchievement('');
      return;
    }
    setAchievements((prev) => [...prev, clean]);
    setNewAchievement('');
  };

  const handleCreateTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setTeamFeedback(null);
    if (newTeamForm.name.trim().length < 2) {
      setTeamFeedback({ type: 'err', text: 'Jamoa nomi kamida 2 ta belgidan iborat bo‘lsin.' });
      return;
    }
    setTeamActionBusy(true);
    try {
      const captainDisplay =
        `${formState.firstName} ${formState.lastName}`.trim() ||
        firebaseUser.displayName ||
        'Sardor';
      const created = await createTeamDoc({
        name: newTeamForm.name,
        sportSlug: newTeamForm.sportSlug,
        faculty: newTeamForm.faculty || formState.faculty,
        description: newTeamForm.description,
        maxMembers: Number(newTeamForm.maxMembers) || 11,
        captainUid: firebaseUser.uid,
        captainName: captainDisplay,
      });
      setTeams((prev) => [created, ...prev]);
      setInviteTargetTeamId(created.id);
      setNewTeamForm({ name: '', sportSlug: 'futbol', faculty: '', maxMembers: '11', description: '' });
      setTeamFeedback({ type: 'ok', text: `«${created.name}» jamoasi yaratildi.` });
    } catch {
      setTeamFeedback({ type: 'err', text: 'Jamoani yaratishda xatolik yuz berdi.' });
    } finally {
      setTeamActionBusy(false);
    }
  };

  const handleSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const team = teams.find((t) => t.id === inviteTargetTeamId);
    if (!team) {
      setTeamFeedback({ type: 'err', text: 'Taklif yuborish uchun jamoani tanlang.' });
      return;
    }
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      setTeamFeedback({ type: 'err', text: 'To‘g‘ri Google email manzilini kiriting.' });
      return;
    }
    setTeamActionBusy(true);
    setTeamFeedback(null);
    try {
      const fromName =
        `${formState.firstName} ${formState.lastName}`.trim() ||
        firebaseUser.displayName ||
        'Sardor';
      const invite = await sendTeamInviteDoc({
        team,
        fromUid: firebaseUser.uid,
        fromName,
        toEmail: cleanEmail,
        toName: inviteName.trim(),
      });
      setOutgoingInvites((prev) => [invite, ...prev]);
      setTeams((prev) =>
        prev.map((t) =>
          t.id === team.id
            ? { ...t, pendingEmails: Array.from(new Set([...t.pendingEmails, cleanEmail])) }
            : t,
        ),
      );
      setInviteEmail('');
      setInviteName('');
      setTeamFeedback({ type: 'ok', text: `${cleanEmail} manziliga taklif yuborildi.` });
    } catch {
      setTeamFeedback({ type: 'err', text: 'Taklif yuborishda xatolik yuz berdi.' });
    } finally {
      setTeamActionBusy(false);
    }
  };

  const handleRespondInvite = async (invite: FirestoreTeamInvite, accept: boolean) => {
    if (!firebaseUser) return;
    setTeamActionBusy(true);
    setTeamFeedback(null);
    try {
      const myName =
        `${formState.firstName} ${formState.lastName}`.trim() ||
        firebaseUser.displayName ||
        'Sportchi';
      await respondToTeamInviteDoc({
        invite,
        userUid: firebaseUser.uid,
        userEmail: firebaseUser.email || '',
        userDisplayName: myName,
        accept,
      });
      await loadTeamsAndInvites();
      setTeamFeedback({
        type: 'ok',
        text: accept ? `Siz «${invite.teamName}» jamoasiga qo‘shildingiz.` : 'Taklif rad etildi.',
      });
    } catch {
      setTeamFeedback({ type: 'err', text: 'Taklifga javob berib bo‘lmadi. Jamoa to‘lgan yoki o‘chirilgan bo‘lishi mumkin.' });
    } finally {
      setTeamActionBusy(false);
    }
  };

  const handleLeaveOrDeleteTeam = async (team: FirestoreTeam) => {
    if (!firebaseUser) return;
    setTeamActionBusy(true);
    setTeamFeedback(null);
    try {
      if (team.captainUid === firebaseUser.uid) {
        await deleteTeamDoc(team.id);
        setTeamFeedback({ type: 'ok', text: `«${team.name}» jamoasi o‘chirildi.` });
      } else {
        await leaveTeamDoc(team, firebaseUser.uid);
        setTeamFeedback({ type: 'ok', text: `«${team.name}» jamoasidan chiqdingiz.` });
      }
      await loadTeamsAndInvites();
    } catch {
      setTeamFeedback({ type: 'err', text: 'Amalni bajarib bo‘lmadi.' });
    } finally {
      setTeamActionBusy(false);
    }
  };

  const displayName = useMemo(() => {
    const full = `${formState.firstName} ${formState.lastName}`.trim();
    return full || firebaseUser?.displayName || 'BSMI Sportchisi';
  }, [formState.firstName, formState.lastName, firebaseUser?.displayName]);

  const athleteCode = useMemo(() => {
    if (firestoreProfile?.athleteCode) return firestoreProfile.athleteCode;
    if (firebaseUser?.uid) return buildAthleteCode(firebaseUser.uid);
    if (overview?.profile?.id) return buildAthleteCode(overview.profile.id);
    return 'BSMI-GUEST';
  }, [firestoreProfile?.athleteCode, firebaseUser?.uid, overview?.profile?.id]);

  const primarySportObj = formState.primarySport ? getSport(formState.primarySport) : undefined;
  const pendingIncomingCount = incomingInvites.filter((i) => i.status === 'PENDING').length;

  const filteredDirectory = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return directoryList.filter((item) => {
      if (directorySportFilter && item.primarySport !== directorySportFilter) return false;
      if (!q) return true;
      return (
        item.displayName.toLowerCase().includes(q) ||
        item.faculty.toLowerCase().includes(q) ||
        item.playerRole.toLowerCase().includes(q)
      );
    });
  }, [directoryList, directorySearch, directorySportFilter]);

  const earnedBadges = useMemo(() => {
    const list: { title: string; subtitle: string; earned: boolean }[] = [
      {
        title: 'Tasdiqlangan sportchi',
        subtitle: 'Google hisobi ulangan va tasdiqlangan',
        earned: Boolean(firebaseUser),
      },
      {
        title: 'Turnir ishtirokchisi',
        subtitle: 'Kamida 1 ta turnirga ro‘yxatdan o‘tgan',
        earned: (overview?.stats.tournamentsCount ?? 0) > 0,
      },
      {
        title: 'Ilk g‘alaba',
        subtitle: 'Turnir jadvalida tasdiqlangan g‘alaba',
        earned: (overview?.stats.winsCount ?? 0) > 0,
      },
      {
        title: 'Jamoa sardori',
        subtitle: 'BSMI sport jamoasini boshqaradi',
        earned: teams.some((t) => t.captainUid === firebaseUser?.uid),
      },
    ];
    return list;
  }, [firebaseUser, overview?.stats.tournamentsCount, overview?.stats.winsCount, teams]);

  // Public athlete showcase view when visiting /profile?athlete=<uid>
  if (inspectedAthleteUid) {
    return (
      <main className="profile-page-shell">
        <header className="topbar">
          <Link href="/" className="brand">
            <img src="/images.jpg" alt="BSMI logotipi" />
            <span>
              BSMI <b>SPORT TURNIR</b>
            </span>
          </Link>
          <nav>
            <Link href="/">Bosh sahifa</Link>
            <Link href="/profile">Mening kabinetim</Link>
            <Link href="/register">Turnirga qo‘shilish</Link>
          </nav>
          <div className="header-actions">
            <Link href="/profile" className="btn gold">
              <ArrowLeft size={15} /> Kabinetga qaytish
            </Link>
          </div>
        </header>

        <section className="profile-container">
          {publicTargetLoading ? (
            <div className="profile-loading-box">Sportchi kartasi yuklanmoqda...</div>
          ) : publicTarget ? (
            <div className="public-showcase-wrap">
              <div className="eyebrow">
                <span /> BSMI OCHIQ SPORTCHI KARTASI
              </div>
              <AthleteQrPassport
                athleteCode={publicTarget.athleteCode}
                displayName={publicTarget.displayName}
                faculty={publicTarget.faculty}
                course={publicTarget.course}
                primarySport={publicTarget.primarySport}
                playerRole={publicTarget.playerRole}
                jerseyNumber={publicTarget.jerseyNumber}
                photoURL={publicTarget.photoURL}
                verifiedGoogle
                uid={publicTarget.uid}
                isPublicProfile
              />
              {(publicTarget.bio || publicTarget.achievements.length > 0) && (
                <div className="profile-panel-grid">
                  {publicTarget.bio && (
                    <div className="profile-panel">
                      <h3>Sport biografiyasi</h3>
                      <p className="muted">{publicTarget.bio}</p>
                    </div>
                  )}
                  {publicTarget.achievements.length > 0 && (
                    <div className="profile-panel">
                      <h3>Erishilgan yutuqlar</h3>
                      <ul className="achievement-list">
                        {publicTarget.achievements.map((ach) => (
                          <li key={ach}>
                            <Medal size={15} className="gold-text" />
                            <span>{ach}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="profile-panel">
              <h2>Profil topilmadi yoki yopiq</h2>
              <p className="muted">
                Bu sportchi o‘z profilini boshqa fakultetlar uchun ochiq qilmagan yoki havola eskirgan.
              </p>
              <Link href="/profile" className="btn gold">
                O‘z kabinetimga o‘tish
              </Link>
            </div>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="profile-page-shell">
      {overviewFailed && (
        <p className="load-notice" role="alert">
          Natija va arizalaringiz hozir yuklanmadi. Birozdan keyin sahifani yangilang.
        </p>
      )}
      <header className="topbar">
        <Link href="/" className="brand">
          <img src="/images.jpg" alt="BSMI logotipi" />
          <span>
            BSMI <b>SPORT TURNIR</b>
          </span>
        </Link>
        <nav>
          <Link href="/">Bosh sahifa</Link>
          <Link href="/#matches">Turnirlar</Link>
          <Link href="/#sports">Sport turlari</Link>
          <Link href="/#notifications">Xabarnomalar</Link>
        </nav>
        <div className="header-actions">
          <Link href="/register" className="btn gold">
            Turnirga qo‘shilish <ArrowRight size={15} />
          </Link>
        </div>
      </header>

      <div className="profile-container">
        {!firebaseUser && authReady && (
          <div className="profile-auth-callout">
            <div>
              <div className="eyebrow">
                <span /> GOOGLE AUTENTIFIKATSIYA
              </div>
              <h2>To‘liq imkoniyatlar uchun Google bilan kiring</h2>
              <p className="muted">
                Google hisobingiz ulanganda raqamli QR pasport, jamoa takliflari, bulutli sinxronizatsiya va
                fakultetlararo ochiq sportchi profili faollashadi.
              </p>
              {authError && <p className="login-error">{authError}</p>}
            </div>
            <GoogleSignInButton
              onClick={() => {
                clearAuthError();
                signInWithGoogleAccount().then(() => loadOverview());
              }}
              busy={authBusy}
              variant="gold"
              label="Google bilan kirish"
            />
          </div>
        )}

        <section className="athlete-hero-card">
          <div className="athlete-hero-left">
            {firebaseUser?.photoURL ? (
              <img
                src={firebaseUser.photoURL}
                alt={displayName}
                className="athlete-hero-avatar"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="athlete-hero-avatar-fallback">
                {`${formState.firstName.charAt(0) || 'B'}${formState.lastName.charAt(0) || 'S'}`.toUpperCase()}
              </div>
            )}

            <div className="athlete-hero-meta">
              <div className="athlete-kicker">
                <span>{athleteCode}</span>
                <span aria-hidden="true">·</span>
                <span>{firebaseUser ? 'Google hisobi tasdiqlangan' : 'Mehmon sessiyasi'}</span>
                {formState.isPublicProfile && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Ochiq profil faol</span>
                  </>
                )}
              </div>
              <h1>{displayName}</h1>
              <p className="athlete-subline">
                <span>{formState.faculty || 'Fakultet tanlanmagan'}</span>
                {formState.course && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formState.course}-kurs</span>
                  </>
                )}
                {primarySportObj && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{primarySportObj.nameUz}</span>
                  </>
                )}
                {formState.playerRole && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formState.playerRole}</span>
                  </>
                )}
                {formState.jerseyNumber && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">#{formState.jerseyNumber}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="athlete-hero-actions">
            <button
              type="button"
              className="btn outline"
              onClick={() => setActiveTab('passport')}
            >
              <QrCode size={15} /> QR Pasport
            </button>
            <button
              type="button"
              className="btn gold"
              onClick={() => setActiveTab('settings')}
            >
              <Settings size={15} /> Tahrirlash
            </button>
            {(firebaseUser || overview?.profile) && (
              <button
                type="button"
                className="btn outline"
                onClick={() => signOutGoogleAccount().then(() => loadOverview())}
              >
                <LogOut size={15} /> Chiqish
              </button>
            )}
          </div>
        </section>

        <section className="profile-kpi-strip">
          <div className="profile-kpi">
            <span>
              <Trophy size={22} />
            </span>
            <strong className="tabular-nums">{overview?.stats.tournamentsCount ?? 0}</strong>
            <small>Turnir arizalari</small>
          </div>
          <div className="profile-kpi">
            <span>
              <CheckCircle2 size={22} />
            </span>
            <strong className="tabular-nums">{overview?.stats.winsCount ?? 0}</strong>
            <small>Tasdiqlangan g‘alabalar</small>
          </div>
          <div className="profile-kpi">
            <span>
              <Award size={22} />
            </span>
            <strong className="tabular-nums">{overview?.stats.winRate ?? 0}%</strong>
            <small>G‘alaba ko‘rsatkichi</small>
          </div>
          <div className="profile-kpi">
            <span>
              <Medal size={22} />
            </span>
            <strong className="tabular-nums">
              {(overview?.stats.medals.total ?? 0) + achievements.length}
            </strong>
            <small>Medallar va yutuqlar</small>
          </div>
        </section>

        <div className="profile-tabs" role="tablist" aria-label="Profil bo‘limlari">
          {(
            [
              ['overview', 'Statistika va Medallar'],
              ['passport', 'QR Pasport'],
              ['matches', 'O‘yinlar va Arizalar'],
              [
                'teams',
                pendingIncomingCount > 0 ? `Jamoalar (${pendingIncomingCount})` : 'Jamoalar va Takliflar',
              ],
              ['directory', 'Fakultet sportchilari'],
              ['settings', 'Sozlamalar'],
            ] as [TabKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              className={activeTab === key ? 'active' : ''}
              onClick={() => setActiveTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'overview' && (
          <section className="profile-section-grid">
            <div className="profile-panel">
              <div className="profile-panel-head">
                <h2>
                  Medallar <em>vitrinasi</em>
                </h2>
                <span className="muted tabular-nums">
                  {overview?.stats.medals.gold ?? 0} oltin · {overview?.stats.medals.silver ?? 0} kumush ·{' '}
                  {overview?.stats.medals.bronze ?? 0} bronza
                </span>
              </div>

              <div className="medal-shelf">
                <div className="medal-tier gold">
                  <Trophy size={24} />
                  <strong className="tabular-nums">{overview?.stats.medals.gold ?? 0}</strong>
                  <span>Chempionlik (1-o‘rin)</span>
                </div>
                <div className="medal-tier silver">
                  <Medal size={24} />
                  <strong className="tabular-nums">{overview?.stats.medals.silver ?? 0}</strong>
                  <span>Finalchi (2-o‘rin)</span>
                </div>
                <div className="medal-tier bronze">
                  <Award size={24} />
                  <strong className="tabular-nums">{overview?.stats.medals.bronze ?? 0}</strong>
                  <span>Yarim final (3-o‘rin)</span>
                </div>
              </div>

              <div className="badge-checklist">
                {earnedBadges.map((b) => (
                  <div key={b.title} className={`badge-item ${b.earned ? 'earned' : ''}`}>
                    <ShieldCheck size={16} />
                    <div>
                      <b>{b.title}</b>
                      <small>{b.subtitle}</small>
                    </div>
                  </div>
                ))}
              </div>

              {achievements.length > 0 && (
                <div className="profile-divider-block">
                  <h3>Shaxsiy sport yutuqlari</h3>
                  <ul className="achievement-list">
                    {achievements.map((item) => (
                      <li key={item}>
                        <Medal size={15} className="gold-text" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="profile-panel">
              <div className="profile-panel-head">
                <h2>
                  Sport <em>profili</em>
                </h2>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setActiveTab('settings')}
                >
                  Tahrirlash <ArrowRight size={14} />
                </button>
              </div>

              <p className="muted">
                {formState.bio ||
                  'Hozircha sport biografiyasi kiritilmagan. Sozlamalar bo‘limidan o‘zingiz va sport tajribangiz haqida qisqacha ma’lumot qo‘shing.'}
              </p>

              <div className="contact-privacy-box">
                <div>
                  <Phone size={15} className="gold-text" />
                  <span>Telefon (maxfiy): {formState.phone || 'Kiritilmagan'}</span>
                </div>
                <div>
                  <Send size={15} className="gold-text" />
                  <span>Telegram (maxfiy): {formState.telegram || 'Kiritilmagan'}</span>
                </div>
                <div>
                  {formState.isPublicProfile ? (
                    <Eye size={15} className="gold-text" />
                  ) : (
                    <EyeOff size={15} className="gold-text" />
                  )}
                  <span>
                    Boshqa fakultetlarga ko‘rinish:{' '}
                    {formState.isPublicProfile ? 'Ochiq karta faol' : 'Faqat shaxsiy'}
                  </span>
                </div>
              </div>

              <div className="profile-divider-block">
                <div className="profile-panel-head">
                  <h3>Yaqin uchrashuvlar</h3>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setActiveTab('matches')}
                  >
                    Barchasi
                  </button>
                </div>
                {overviewLoading ? (
                  <p className="muted">Yuklanmoqda...</p>
                ) : overview?.upcomingMatches?.length ? (
                  <div className="compact-match-list">
                    {overview.upcomingMatches.slice(0, 3).map((m) => (
                      <Link key={m.id} href={`/sports/${m.sportSlug}`} className="compact-match-row">
                        <div>
                          <b>
                            {m.teamA} — {m.teamB}
                          </b>
                          <small>
                            {m.sportName} · {m.venue}
                          </small>
                        </div>
                        <span className="tabular-nums">{formatUzDateTime(m.scheduledAt)}</span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="muted">Hozircha rejalashtirilgan yaqin o‘yin topilmadi.</p>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'overview' && (
          <AthleteAnalyticsCharts
            analytics={overview?.analytics ?? null}
            loading={overviewLoading}
            userFaculty={formState.faculty}
            personalStats={{
              tournamentsCount: overview?.stats.tournamentsCount ?? 0,
              approvedCount: overview?.stats.approvedCount ?? 0,
              winsCount: overview?.stats.winsCount ?? 0,
              lossesCount: overview?.stats.lossesCount ?? 0,
              gold: overview?.stats.medals.gold ?? 0,
              silver: overview?.stats.medals.silver ?? 0,
              bronze: overview?.stats.medals.bronze ?? 0,
              customAchievementsCount: achievements.length,
              earnedBadgesCount: earnedBadges.filter((b) => b.earned).length,
            }}
          />
        )}

        {activeTab === 'passport' && (
          <section className="profile-panel">
            <div className="profile-panel-head">
              <div>
                <h2>
                  Raqamli <em>Sportchi Pasporti</em>
                </h2>
                <p className="muted">
                  Musobaqa maydonida hakamlar va tashkilotchilarga shaxsingizni tasdiqlash uchun ushbu QR-kodni
                  ko‘rsating.
                </p>
              </div>
            </div>
            <AthleteQrPassport
              athleteCode={athleteCode}
              displayName={displayName}
              faculty={formState.faculty}
              course={formState.course ? Number(formState.course) : null}
              primarySport={formState.primarySport}
              playerRole={formState.playerRole}
              jerseyNumber={formState.jerseyNumber ? Number(formState.jerseyNumber) : null}
              photoURL={firebaseUser?.photoURL || firestoreProfile?.photoURL || ''}
              verifiedGoogle={Boolean(firebaseUser)}
              uid={firebaseUser?.uid}
              isPublicProfile={formState.isPublicProfile}
            />
          </section>
        )}

        {activeTab === 'matches' && (
          <section className="profile-section-grid">
            <div className="profile-panel">
              <div className="profile-panel-head">
                <h2>
                  Yaqin <em>uchrashuvlar</em>
                </h2>
                <span className="muted">1 kun · 12 soat · 1 soat · 5 daq eslatmalar</span>
              </div>
              {overviewLoading ? (
                <p className="muted">Jadval yuklanmoqda...</p>
              ) : overview?.upcomingMatches?.length ? (
                <div className="schedule-table">
                  {overview.upcomingMatches.map((m) => (
                    <div key={m.id} className="schedule-row">
                      <div>
                        <b>
                          {m.teamA} vs {m.teamB}
                        </b>
                        <small>
                          {m.sportName} · {m.roundLabel} · {m.venue}
                        </small>
                      </div>
                      <div className="schedule-row-right">
                        <span className="tabular-nums">
                          <Clock3 size={13} /> {formatUzDateTime(m.scheduledAt)}
                        </span>
                        <small>
                          {m.checkpoints
                            .filter((c) => c.status === 'SENT')
                            .map((c) => c.shortLabel)
                            .join(' · ') || 'Rejalashtirilgan'}
                        </small>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">Yaqin uchrashuvlar topilmadi.</p>
              )}
            </div>

            <div className="profile-panel">
              <div className="profile-panel-head">
                <h2>
                  Natijalar va <em>Arizalar</em>
                </h2>
                <Link href="/register" className="text-link">
                  + Yangi ariza
                </Link>
              </div>

              {overview?.matchHistory?.length ? (
                <div className="history-list">
                  {overview.matchHistory.map((h) => (
                    <div key={h.id} className="history-row">
                      <div>
                        <b>vs {h.opponent}</b>
                        <small>
                          {h.sportName} · {h.roundLabel}
                        </small>
                      </div>
                      <span className={h.won ? 'result-win tabular-nums' : 'result-loss tabular-nums'}>
                        {h.won ? 'G‘alaba' : 'Mag‘lubiyat'} ({h.scoreLabel})
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">
                  Tugallangan turnir bahslari natijalari shu yerda ko‘rinadi.
                </p>
              )}

              <div className="profile-divider-block">
                <h3>Mening turnir arizalarim ({overview?.registrations?.length ?? 0})</h3>
                {overview?.registrations?.length ? (
                  <div className="profile-regs">
                    {overview.registrations.map((reg) => (
                      <div className="profile-reg-item" key={reg.id}>
                        <div>
                          <b>{reg.tournament?.name || 'BSMI Turnir'}</b>
                          <small>{reg.tournament?.sport?.nameUz || ''}</small>
                        </div>
                        <span className={`status ${reg.status.toLowerCase()}`}>{getStatusLabelUz(reg.status)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">Siz hali birorta turnirga ariza topshirmagansiz.</p>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'teams' && (
          <section className="profile-panel">
            {!firebaseUser ? (
              <div className="teams-auth-empty">
                <Users size={36} className="gold-text" />
                <h3>Jamoa boshqaruvi Google hisobini talab qiladi</h3>
                <p className="muted">
                  Jamoa tuzish, tarkibga talabalarni taklif qilish va kelgan takliflarni tasdiqlash uchun Google
                  hisobingiz bilan kiring.
                </p>
                <GoogleSignInButton
                  onClick={() => signInWithGoogleAccount()}
                  busy={authBusy}
                  variant="gold"
                  label="Google bilan kirish"
                />
              </div>
            ) : (
              <div className="teams-workspace">
                {teamFeedback && (
                  <div className={`admin-alert ${teamFeedback.type === 'ok' ? 'success' : 'error'}`}>
                    {teamFeedback.text}
                  </div>
                )}

                {incomingInvites.length > 0 && (
                  <div className="invites-block">
                    <h3>Kelgan jamoa takliflari ({incomingInvites.length})</h3>
                    <div className="invites-grid">
                      {incomingInvites.map((inv) => {
                        const sportObj = getSport(inv.sportSlug);
                        return (
                          <div key={inv.id} className="invite-card">
                            <div>
                              <strong>{inv.teamName}</strong>
                              <small>
                                {sportObj?.nameUz || inv.sportSlug} · Sardor: {inv.fromName}
                              </small>
                            </div>
                            {inv.status === 'PENDING' ? (
                              <div className="row-actions">
                                <button
                                  type="button"
                                  className="approve"
                                  disabled={teamActionBusy}
                                  onClick={() => handleRespondInvite(inv, true)}
                                >
                                  Qabul qilish
                                </button>
                                <button
                                  type="button"
                                  className="reject"
                                  disabled={teamActionBusy}
                                  onClick={() => handleRespondInvite(inv, false)}
                                >
                                  Rad etish
                                </button>
                              </div>
                            ) : (
                              <span className={`status ${inv.status.toLowerCase()}`}>{getStatusLabelUz(inv.status)}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="profile-section-grid">
                  <div>
                    <div className="profile-panel-head">
                      <h2>
                        Mening <em>jamoalarim</em> ({teams.length})
                      </h2>
                    </div>

                    {teamsLoading ? (
                      <p className="muted">Jamoalar yuklanmoqda...</p>
                    ) : teams.length > 0 ? (
                      <div className="teams-list">
                        {teams.map((team) => {
                          const sportObj = getSport(team.sportSlug);
                          const isCaptain = team.captainUid === firebaseUser.uid;
                          return (
                            <div key={team.id} className="team-card">
                              <div className="team-card-head">
                                <div>
                                  <strong>{team.name}</strong>
                                  <small>
                                    {sportObj?.nameUz || team.sportSlug}
                                    {team.faculty ? ` · ${team.faculty}` : ''} ·{' '}
                                    <span className="tabular-nums">
                                      {team.memberUids.length}/{team.maxMembers} a’zo
                                    </span>
                                  </small>
                                </div>
                                <button
                                  type="button"
                                  className="reject"
                                  disabled={teamActionBusy}
                                  onClick={() => handleLeaveOrDeleteTeam(team)}
                                >
                                  {isCaptain ? 'Jamoani o‘chirish' : 'Jamoani tark etish'}
                                </button>
                              </div>

                              {team.description && <p className="muted">{team.description}</p>}

                              <div className="team-roster-lines">
                                {team.memberNames.map((memberName, idx) => (
                                  <span key={`${team.id}-${idx}`}>
                                    {memberName}
                                    {team.memberUids[idx] === team.captainUid ? ' (Sardor)' : ''}
                                  </span>
                                ))}
                              </div>

                              {team.pendingEmails.length > 0 && (
                                <small className="muted">
                                  Kutilayotgan takliflar: {team.pendingEmails.join(', ')}
                                </small>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="muted">
                        Siz hozircha birorta jamoaga a’zo emassiz. O‘ng tarafdan yangi jamoa tuzishingiz mumkin.
                      </p>
                    )}

                    {outgoingInvites.length > 0 && (
                      <div className="profile-divider-block">
                        <h3>Yuborilgan takliflar</h3>
                        <div className="history-list">
                          {outgoingInvites.slice(0, 8).map((inv) => (
                            <div key={inv.id} className="history-row">
                              <div>
                                <b>{inv.toEmail}</b>
                                <small>{inv.teamName}</small>
                              </div>
                              <span className={`status ${inv.status.toLowerCase()}`}>{getStatusLabelUz(inv.status)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="team-forms-col">
                    <form className="team-subform" onSubmit={handleCreateTeam}>
                      <h3>
                        <Plus size={16} className="gold-text" /> Yangi jamoa tuzish
                      </h3>
                      <input
                        value={newTeamForm.name}
                        onChange={(e) => setNewTeamForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder="Jamoa nomi (masalan, Davolash Stars)"
                        maxLength={80}
                        disabled={teamActionBusy}
                      />
                      <div className="form-row">
                        <select
                          aria-label="Sport turi"
                          value={newTeamForm.sportSlug}
                          onChange={(e) => setNewTeamForm((f) => ({ ...f, sportSlug: e.target.value }))}
                          disabled={teamActionBusy}
                        >
                          {sportRules
                            .filter((s) => s.isTeam)
                            .map((s) => (
                              <option key={s.slug} value={s.slug}>
                                {s.nameUz}
                              </option>
                            ))}
                        </select>
                        <input
                          type="number"
                          min={2}
                          max={20}
                          value={newTeamForm.maxMembers}
                          onChange={(e) => setNewTeamForm((f) => ({ ...f, maxMembers: e.target.value }))}
                          placeholder="Maksimal tarkib"
                          disabled={teamActionBusy}
                        />
                      </div>
                      <input
                        value={newTeamForm.faculty}
                        onChange={(e) => setNewTeamForm((f) => ({ ...f, faculty: e.target.value }))}
                        placeholder="Fakultet (ixtiyoriy)"
                        maxLength={120}
                        disabled={teamActionBusy}
                      />
                      <input
                        value={newTeamForm.description}
                        onChange={(e) => setNewTeamForm((f) => ({ ...f, description: e.target.value }))}
                        placeholder="Qisqacha shior yoki tavsif"
                        maxLength={240}
                        disabled={teamActionBusy}
                      />
                      <button type="submit" className="btn gold" disabled={teamActionBusy}>
                        Jamoa yaratish
                      </button>
                    </form>

                    {teams.some((t) => t.captainUid === firebaseUser.uid) && (
                      <form className="team-subform" onSubmit={handleSendInvite}>
                        <h3>
                          <MailPlus size={16} className="gold-text" /> Jamoaga o‘yinchi taklif qilish
                        </h3>
                        <select
                          aria-label="Jamoa"
                          value={inviteTargetTeamId}
                          onChange={(e) => setInviteTargetTeamId(e.target.value)}
                          disabled={teamActionBusy}
                        >
                          {teams
                            .filter((t) => t.captainUid === firebaseUser.uid)
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                        </select>
                        <input
                          type="email"
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="O‘yinchi Google emaili"
                          maxLength={160}
                          disabled={teamActionBusy}
                        />
                        <input
                          value={inviteName}
                          onChange={(e) => setInviteName(e.target.value)}
                          placeholder="Ismi (ixtiyoriy)"
                          maxLength={120}
                          disabled={teamActionBusy}
                        />
                        <button type="submit" className="btn outline" disabled={teamActionBusy}>
                          Taklif yuborish
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {activeTab === 'directory' && (
          <section className="profile-panel">
            <div className="profile-panel-head">
              <div>
                <h2>
                  Fakultet <em>sportchilari katalogi</em>
                </h2>
                <p className="muted">
                  O‘z profilini ochiq qilgan BSMI talabalari. Shaxsiy aloqa raqamlari xavfsizlik sababli
                  yashirilgan.
                </p>
              </div>
              <div className="directory-controls">
                <div className="roster-search">
                  <Search size={15} />
                  <input
                    type="search"
                    value={directorySearch}
                    onChange={(e) => setDirectorySearch(e.target.value)}
                    placeholder="Ism, fakultet yoki amplua..."
                  />
                </div>
                <select
                  className="admin-select"
                  aria-label="Sport bo‘yicha saralash"
                  value={directorySportFilter}
                  onChange={(e) => setDirectorySportFilter(e.target.value)}
                >
                  <option value="">Barcha sport turlari</option>
                  {sportRules.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.nameUz}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {directoryLoading ? (
              <p className="muted">Ochiq sportchi profillari yuklanmoqda...</p>
            ) : filteredDirectory.length > 0 ? (
              <div className="directory-grid">
                {filteredDirectory.map((ath) => {
                  const sp = ath.primarySport ? getSport(ath.primarySport) : undefined;
                  return (
                    <Link
                      key={ath.uid}
                      href={`/profile?athlete=${encodeURIComponent(ath.uid)}`}
                      className="directory-card"
                    >
                      <div className="directory-card-top">
                        {ath.photoURL ? (
                          <img
                            src={ath.photoURL}
                            alt={ath.displayName}
                            className="profile-avatar-lg"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="profile-avatar">{ath.displayName.charAt(0).toUpperCase()}</div>
                        )}
                        <div>
                          <strong>{ath.displayName}</strong>
                          <small>
                            {ath.faculty || 'BSMI'}
                            {ath.course ? ` · ${ath.course}-kurs` : ''}
                          </small>
                        </div>
                      </div>
                      <p className="directory-meta">
                        <span>{sp?.nameUz || 'Sportchi'}</span>
                        {ath.playerRole && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{ath.playerRole}</span>
                          </>
                        )}
                        {ath.jerseyNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">#{ath.jerseyNumber}</span>
                          </>
                        )}
                      </p>
                      {ath.bio && <p className="muted directory-bio">{ath.bio}</p>}
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="directory-empty">
                <Globe2 size={32} className="gold-text" />
                <p className="muted">
                  Hozircha ochiq profillar ro‘yxati bo‘sh. Sozlamalar bo‘limida «Boshqa fakultet o‘yinchilari
                  uchun ochiq» bandini yoqib, birinchi bo‘ling.
                </p>
              </div>
            )}
          </section>
        )}

        {activeTab === 'settings' && (
          <section className="profile-panel">
            <div className="profile-panel-head">
              <h2>
                Profil va <em>bildirishnoma sozlamalari</em>
              </h2>
            </div>

            <form className="settings-form" onSubmit={handleSaveSettings}>
              <div className="settings-grid">
                <div className="settings-col">
                  <h3>Asosiy va aloqa ma’lumotlari</h3>
                  <div className="form-row">
                    <label>
                      Ism
                      <input
                        value={formState.firstName}
                        onChange={(e) => setFormState((f) => ({ ...f, firstName: e.target.value }))}
                        placeholder="Ism"
                        maxLength={60}
                        disabled={saveBusy}
                      />
                    </label>
                    <label>
                      Familiya
                      <input
                        value={formState.lastName}
                        onChange={(e) => setFormState((f) => ({ ...f, lastName: e.target.value }))}
                        placeholder="Familiya"
                        maxLength={60}
                        disabled={saveBusy}
                      />
                    </label>
                  </div>

                  <div className="form-row">
                    <label>
                      Fakultet
                      <input
                        list="bsmi-faculties-list"
                        value={formState.faculty}
                        onChange={(e) => setFormState((f) => ({ ...f, faculty: e.target.value }))}
                        placeholder="Fakultetni tanlang yoki yozing"
                        maxLength={120}
                        disabled={saveBusy}
                      />
                      <datalist id="bsmi-faculties-list">
                        {BSMI_FACULTIES.map((fac) => (
                          <option key={fac} value={fac} />
                        ))}
                      </datalist>
                    </label>
                    <label>
                      Kurs (1–7)
                      <input
                        type="number"
                        min={1}
                        max={7}
                        value={formState.course}
                        onChange={(e) => setFormState((f) => ({ ...f, course: e.target.value }))}
                        placeholder="1-7"
                        disabled={saveBusy}
                      />
                    </label>
                  </div>

                  <div className="form-row">
                    <label>
                      Telefon raqami (maxfiy)
                      <input
                        type="tel"
                        value={formState.phone}
                        onChange={(e) => setFormState((f) => ({ ...f, phone: e.target.value }))}
                        placeholder="+998 90 123 45 67"
                        maxLength={32}
                        disabled={saveBusy}
                      />
                    </label>
                    <label>
                      Telegram manzili (maxfiy)
                      <input
                        value={formState.telegram}
                        onChange={(e) => setFormState((f) => ({ ...f, telegram: e.target.value }))}
                        placeholder="@username"
                        maxLength={64}
                        disabled={saveBusy}
                      />
                    </label>
                  </div>

                  <div className="form-row">
                    <label>
                      Asosiy sport turi
                      <select
                        value={formState.primarySport}
                        onChange={(e) => setFormState((f) => ({ ...f, primarySport: e.target.value }))}
                        disabled={saveBusy}
                      >
                        <option value="">Tanlanmagan</option>
                        {sportRules.map((s) => (
                          <option key={s.slug} value={s.slug}>
                            {s.nameUz}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      O‘yin ampluasi
                      <input
                        value={formState.playerRole}
                        onChange={(e) => setFormState((f) => ({ ...f, playerRole: e.target.value }))}
                        placeholder="Masalan: Hujumchi, Sardor, Darvozabon"
                        maxLength={60}
                        disabled={saveBusy}
                      />
                    </label>
                    <label>
                      Forma raqami
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={formState.jerseyNumber}
                        onChange={(e) => setFormState((f) => ({ ...f, jerseyNumber: e.target.value }))}
                        placeholder="1-99"
                        disabled={saveBusy}
                      />
                    </label>
                  </div>

                  <label>
                    Qisqacha sport bio ({formState.bio.length}/400)
                    <textarea
                      rows={3}
                      value={formState.bio}
                      onChange={(e) => setFormState((f) => ({ ...f, bio: e.target.value }))}
                      placeholder="Sport tajribangiz, sevimli yo‘nalish yoki jamoaviy maqsadingiz..."
                      maxLength={400}
                      disabled={saveBusy}
                    />
                  </label>
                </div>

                <div className="settings-col">
                  <h3>Yutuqlar, maxfiylik va bildirishnomalar</h3>

                  <div className="achievements-editor">
                    <label>Erishilgan yutuqlar (maksimal 8 ta)</label>
                    <div className="achievement-input-row">
                      <input
                        value={newAchievement}
                        onChange={(e) => setNewAchievement(e.target.value)}
                        placeholder="Masalan: 2024 Fakultetlararo kubok g‘olibi"
                        maxLength={100}
                        disabled={saveBusy || achievements.length >= 8}
                      />
                      <button
                        type="button"
                        className="btn outline"
                        onClick={handleAddAchievement}
                        disabled={saveBusy || achievements.length >= 8}
                      >
                        Qo‘shish
                      </button>
                    </div>
                    {achievements.length > 0 && (
                      <div className="achievement-edit-list">
                        {achievements.map((item) => (
                          <div key={item} className="achievement-edit-row">
                            <span>{item}</span>
                            <button
                              type="button"
                              onClick={() => setAchievements((prev) => prev.filter((a) => a !== item))}
                              aria-label="O‘chirish"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="privacy-toggle-box">
                    <label className="switch-row">
                      <input
                        type="checkbox"
                        checked={formState.isPublicProfile}
                        onChange={(e) =>
                          setFormState((f) => ({ ...f, isPublicProfile: e.target.checked }))
                        }
                        disabled={!firebaseUser || saveBusy}
                      />
                      <div>
                        <strong>Boshqa fakultet o‘yinchilari uchun ochiq profil</strong>
                        <small>
                          Yoqilganda ismingiz, fakultetingiz, sport turingiz va yutuqlaringiz katalogda
                          ko‘rinadi. Telefon va email doim maxfiy qoladi.
                        </small>
                      </div>
                    </label>
                  </div>

                  <div className="notif-prefs-box">
                    <div className="notif-prefs-head">
                      <strong>
                        <Bell size={15} className="gold-text" /> Uchrashuv eslatmalari
                      </strong>
                      {browserPushPerm !== 'granted' && browserPushPerm !== 'unsupported' && (
                        <button
                          type="button"
                          className="text-link"
                          onClick={handleToggleBrowserPush}
                        >
                          Brauzer ruxsatini yoqish
                        </button>
                      )}
                    </div>
                    {(
                      [
                        ['r24h', '1 kun oldin (24 soat)'],
                        ['r12h', 'Yarim kun oldin (12 soat)'],
                        ['r1h', '1 soat oldin'],
                        ['r5m', '5 daqiqa oldin'],
                        ['browserPush', 'Brauzer push-bildirishnomalari'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="switch-row compact">
                        <input
                          type="checkbox"
                          checked={notifPrefs[key]}
                          onChange={(e) =>
                            setNotifPrefs((prev) => ({ ...prev, [key]: e.target.checked }))
                          }
                          disabled={saveBusy}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {saveNotice && (
                <div className={`admin-alert ${saveNotice.type === 'ok' ? 'success' : 'error'}`}>
                  {saveNotice.text}
                </div>
              )}

              <div className="profile-actions">
                <button type="submit" className="btn gold" disabled={saveBusy}>
                  {saveBusy ? 'Saqlanmoqda...' : 'Barcha o‘zgarishlarni saqlash'}
                </button>
                <button
                  type="button"
                  className="btn outline"
                  onClick={() => setActiveTab('overview')}
                  disabled={saveBusy}
                >
                  Statistikaga qaytish
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}
