import { generateGuestEntriesForSport } from '@/lib/guest-seeds';
import { sportRules } from '@/lib/sports';

export type NotificationCategory = 'STATUS' | 'MATCH' | 'REGISTRATION';

export type ReminderTierKey = '24h' | '12h' | '1h' | '5m';

export const REMINDER_WINDOWS: {
  key: ReminderTierKey;
  label: string;
  shortLabel: string;
  offsetMs: number;
}[] = [
  { key: '24h', label: '1 kun oldin (24 soat)', shortLabel: '1 kun', offsetMs: 24 * 60 * 60 * 1000 },
  { key: '12h', label: 'Yarim kun oldin (12 soat)', shortLabel: 'Yarim kun', offsetMs: 12 * 60 * 60 * 1000 },
  { key: '1h', label: '1 soat oldin', shortLabel: '1 soat', offsetMs: 60 * 60 * 1000 },
  { key: '5m', label: '5 daqiqa oldin', shortLabel: '5 daqiqa', offsetMs: 5 * 60 * 1000 },
];

export type AppNotification = {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  href: string;
  createdAt: string;
  participantId?: string;
  targetName?: string;
  sportSlug?: string;
  tierKey?: ReminderTierKey;
};

export type ScheduledMatch = {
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
};

export type ReminderCheckpoint = {
  key: ReminderTierKey;
  label: string;
  shortLabel: string;
  triggerAt: string;
  status: 'SENT' | 'SCHEDULED';
};

export type ScheduledMatchWithReminders = ScheduledMatch & {
  checkpoints: ReminderCheckpoint[];
};

const globalForNotifications = globalThis as unknown as {
  bsmiNotifications?: AppNotification[];
  bsmiScheduledMatches?: ScheduledMatch[];
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Qoralama',
  REGISTRATION_OPEN: 'Ro‘yxatdan o‘tish ochiq',
  REGISTRATION_CLOSED: 'Ro‘yxatdan o‘tish yopildi',
  DRAW_READY: 'Qur’aga tayyor',
  DRAW_IN_PROGRESS: 'Qur’a jarayonida',
  DRAW_COMPLETED: 'Qur’a yakunlandi',
  IN_PROGRESS: 'Musobaqa davom etmoqda',
  COMPLETED: 'Musobaqa yakunlandi',
  ARCHIVED: 'Arxivlandi',
  CANCELLED: 'Bekor qilindi',
};

export function getStatusLabelUz(status: string): string {
  return STATUS_LABELS[status] || status;
}

function getStore(): AppNotification[] {
  if (!globalForNotifications.bsmiNotifications) {
    const now = Date.now();
    globalForNotifications.bsmiNotifications = [
      {
        id: 'seed-draw-ready-all',
        category: 'STATUS',
        title: 'Barcha 9 ta sport turi jadvali ochildi',
        message: 'Har bir jamoa a’zolari va o‘yinchilar uchun o‘yindan 1 kun, yarim kun, 1 soat va 5 daqiqa oldin avtomatik xabarnoma yoqildi.',
        href: '#notifications',
        createdAt: new Date(now - 1000 * 60 * 18).toISOString(),
      },
      {
        id: 'seed-status-futbol-2025',
        category: 'MATCH',
        title: 'BSMI FUTBOL KUBOGI — 36 ta jamoa tasdiqlandi',
        message: '36/1 zanjirsimon bosqich uchrashuvlari bo‘yicha barcha jamoa a’zolariga eslatma jadvali shakllantirildi.',
        href: '/sports/futbol',
        sportSlug: 'futbol',
        createdAt: new Date(now - 1000 * 60 * 42).toISOString(),
      },
    ];
  }
  return globalForNotifications.bsmiNotifications;
}

const SPORT_VENUES: Record<string, string> = {
  futbol: 'BSMI Markaziy maydon',
  voleybol: '1-sport zali',
  basketbol: '2-sport zali',
  shaxmat: 'Shaxmat klubi',
  shashka: 'Intellektual o‘yinlar xonasi',
  'stol-tennisi': 'Stol tennisi zali',
  badminton: '3-sport zali',
  gandbol: 'Markaziy sport zali',
  yugurish: 'Yengil atletika yo‘lagi',
};

const UZ_OFFSET_MS = 5 * 60 * 60 * 1000;

export function isUzToday(iso: string, nowMs: number = Date.now()): boolean {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return false;
  const a = new Date(ms + UZ_OFFSET_MS);
  const b = new Date(nowMs + UZ_OFFSET_MS);
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

function getUzDayStartUtcMs(nowMs: number): number {
  const uz = new Date(nowMs + UZ_OFFSET_MS);
  const uzMidnightUtc = Date.UTC(uz.getUTCFullYear(), uz.getUTCMonth(), uz.getUTCDate(), 0, 0, 0, 0);
  return uzMidnightUtc - UZ_OFFSET_MS;
}

function seedScheduledMatches(): ScheduledMatch[] {
  const now = Date.now();
  const dayStartMs = getUzDayStartUtcMs(now);
  const reminderOffsetsMinutes = [5, 55, 11 * 60 + 50, 23 * 60 + 45];
  const todayHoursMinutes = [
    9 * 60,
    9 * 60 + 40,
    10 * 60 + 20,
    11 * 60,
    11 * 60 + 40,
    14 * 60,
    14 * 60 + 40,
    15 * 60 + 20,
    16 * 60,
    16 * 60 + 40,
    17 * 60 + 20,
    18 * 60,
    18 * 60 + 40,
    19 * 60 + 20,
  ];
  const list: ScheduledMatch[] = [];

  sportRules.forEach((sport, sIdx) => {
    const guests = generateGuestEntriesForSport(sport.slug, sport.isTeam, 36);
    const venue = SPORT_VENUES[sport.slug] || 'BSMI sport majmuasi';
    for (let m = 0; m < 18; m++) {
      const a = guests[m * 2];
      const b = guests[m * 2 + 1];
      if (!a || !b) continue;
      let scheduledMs: number;
      if (m < 4) {
        scheduledMs = now + (reminderOffsetsMinutes[m] + sIdx * 4) * 60 * 1000;
      } else {
        const slotMin = todayHoursMinutes[(m - 4) % todayHoursMinutes.length] + sIdx * 3;
        scheduledMs = dayStartMs + slotMin * 60 * 1000;
      }
      list.push({
        id: `sched-${sport.slug}-r1-m${m + 1}`,
        tournamentId: `bsmi-${sport.slug}-2025`,
        tournamentName: `BSMI ${sport.nameUz.toUpperCase()} KUBOGI`,
        sportSlug: sport.slug,
        sportName: sport.nameUz,
        isTeam: sport.isTeam,
        roundLabel: '36/1 · 18 juftlik',
        matchNumber: m + 1,
        teamA: `${a.firstName} ${a.lastName}`.trim(),
        teamB: `${b.firstName} ${b.lastName}`.trim(),
        venue,
        scheduledAt: new Date(scheduledMs).toISOString(),
      });
    }
  });

  return list;
}

function getScheduleStore(): ScheduledMatch[] {
  if (!globalForNotifications.bsmiScheduledMatches) {
    globalForNotifications.bsmiScheduledMatches = seedScheduledMatches();
  }
  return globalForNotifications.bsmiScheduledMatches;
}

export function getSchedulesForSport(sportSlug: string): ScheduledMatchWithReminders[] {
  return buildReminderFeed({ sportSlug }).schedules;
}

export function syncTournamentSchedules(input: {
  tournamentId: string;
  tournamentName: string;
  sportSlug: string;
  sportName: string;
  isTeam: boolean;
  roundLabel: string;
  matches: { matchNumber: number; a: string | null; b: string | null; isBye?: boolean }[];
}) {
  const store = getScheduleStore().filter((item) => item.tournamentId !== input.tournamentId);
  const now = Date.now();
  const offsetsMinutes = [5, 55, 11 * 60 + 50, 23 * 60 + 45];

  const added: ScheduledMatch[] = input.matches
    .filter((m) => !m.isBye && m.a && m.b)
    .slice(0, 18)
    .map((m, idx) => {
      const offsetMin = offsetsMinutes[idx % offsetsMinutes.length] + Math.floor(idx / 4) * 90;
      return {
        id: `sched-${input.tournamentId}-${m.matchNumber}`,
        tournamentId: input.tournamentId,
        tournamentName: input.tournamentName,
        sportSlug: input.sportSlug,
        sportName: input.sportName,
        isTeam: input.isTeam,
        roundLabel: input.roundLabel,
        matchNumber: m.matchNumber,
        teamA: m.a!,
        teamB: m.b!,
        venue: 'BSMI sport majmuasi',
        scheduledAt: new Date(now + offsetMin * 60 * 1000).toISOString(),
      };
    });

  globalForNotifications.bsmiScheduledMatches = [...added, ...store];
}

export function updateMatchScheduleTime(
  tournamentId: string,
  matchNumber: number,
  scheduledAtIso: string,
): ScheduledMatch | null {
  const store = getScheduleStore();
  const existing = store.find(
    (item) => item.tournamentId === tournamentId && item.matchNumber === matchNumber,
  );
  if (!existing) return null;
  existing.scheduledAt = scheduledAtIso;
  return existing;
}

export function pushNotification(input: Omit<AppNotification, 'id' | 'createdAt'>): AppNotification {
  const store = getStore();
  const item: AppNotification = {
    ...input,
    id: `notif-${crypto.randomUUID()}`,
    createdAt: new Date().toISOString(),
  };
  store.unshift(item);
  if (store.length > 80) {
    store.length = 80;
  }
  return item;
}

export function buildReminderFeed(options?: {
  participantId?: string | null;
  targetName?: string | null;
  sportSlug?: string | null;
}): {
  notifications: AppNotification[];
  schedules: ScheduledMatchWithReminders[];
} {
  const now = Date.now();
  const targetClean = (options?.targetName || '').trim().toLowerCase();
  const sportClean = (options?.sportSlug || '').trim().toLowerCase();

  const rawSchedules = getScheduleStore().filter((item) => {
    if (sportClean && item.sportSlug.toLowerCase() !== sportClean) return false;
    if (targetClean) {
      const a = item.teamA.toLowerCase();
      const b = item.teamB.toLowerCase();
      if (!a.includes(targetClean) && !b.includes(targetClean)) return false;
    }
    return true;
  });

  const generatedAlerts: AppNotification[] = [];

  const schedules: ScheduledMatchWithReminders[] = rawSchedules
    .slice()
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
    .map((match) => {
      const matchMs = new Date(match.scheduledAt).getTime();
      const checkpoints: ReminderCheckpoint[] = REMINDER_WINDOWS.map((win) => {
        const triggerMs = matchMs - win.offsetMs;
        const isSent = now >= triggerMs && matchMs >= now - 15 * 60 * 1000;
        return {
          key: win.key,
          label: win.label,
          shortLabel: win.shortLabel,
          triggerAt: new Date(triggerMs).toISOString(),
          status: isSent ? 'SENT' : 'SCHEDULED',
        };
      });

      const activeCheckpoints = checkpoints.filter((c) => c.status === 'SENT');
      const latestSent = activeCheckpoints[activeCheckpoints.length - 1];
      if (latestSent) {
        const audienceLabel = match.isTeam
          ? `${match.teamA} va ${match.teamB} jamoa a’zolari`
          : `${match.teamA} va ${match.teamB}`;
        generatedAlerts.push({
          id: `rem-${match.id}-${latestSent.key}`,
          category: 'MATCH',
          title: `${latestSent.shortLabel.toUpperCase()} QOLDI · ${match.sportName} (${match.teamA} vs ${match.teamB})`,
          message: `${audienceLabel} diqqatiga: uchrashuvga ${latestSent.label.toLowerCase()} qoldi (${match.venue}).`,
          href: `/sports/${match.sportSlug}`,
          createdAt: latestSent.triggerAt,
          sportSlug: match.sportSlug,
          tierKey: latestSent.key,
        });
      }

      return { ...match, checkpoints };
    });

  const staticStore = getStore().filter((n) => {
    if (n.participantId && (!options?.participantId || n.participantId !== options.participantId)) {
      return false;
    }
    if (sportClean && n.sportSlug && n.sportSlug.toLowerCase() !== sportClean) {
      return false;
    }
    if (targetClean && n.targetName && !n.targetName.toLowerCase().includes(targetClean)) {
      return false;
    }
    return true;
  });

  const notifications = [...generatedAlerts, ...staticStore]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 45);

  return { notifications, schedules: schedules.slice(0, 24) };
}

export function listNotificationsForUser(participantId?: string | null): AppNotification[] {
  return buildReminderFeed({ participantId }).notifications;
}
