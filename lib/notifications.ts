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
  // Registrations and team invites
  PENDING: 'Kutilmoqda',
  APPROVED: 'Tasdiqlandi',
  NEEDS_CORRECTION: 'Tuzatish kerak',
  REJECTED: 'Rad etildi',
  ACCEPTED: 'Qabul qilindi',
  DECLINED: 'Rad etildi',
};

export function getStatusLabelUz(status: string): string {
  return STATUS_LABELS[status] || status;
}

function getStore(): AppNotification[] {
  return (globalForNotifications.bsmiNotifications ??= []);
}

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

// Stays empty until organisers can enter real match times.
function getScheduleStore(): ScheduledMatch[] {
  return (globalForNotifications.bsmiScheduledMatches ??= []);
}

export function getSchedulesForSport(sportSlug: string): ScheduledMatchWithReminders[] {
  return buildReminderFeed({ sportSlug }).schedules;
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
