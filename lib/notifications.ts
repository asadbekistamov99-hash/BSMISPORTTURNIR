export type NotificationCategory = 'STATUS' | 'MATCH' | 'REGISTRATION';

export type AppNotification = {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  href: string;
  createdAt: string;
  participantId?: string;
};

const globalForNotifications = globalThis as unknown as {
  bsmiNotifications?: AppNotification[];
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
        id: 'seed-match-semifinal',
        category: 'MATCH',
        title: 'Yangi uchrashuv jadvali',
        message: 'Yarim final: Tibbiyot fakulteti vs Farmatsiya fakulteti — Bugun, 16:00 (BSMI sport majmuasi).',
        href: '#matches',
        createdAt: new Date(now - 1000 * 60 * 25).toISOString(),
      },
      {
        id: 'seed-status-futbol-2025',
        category: 'STATUS',
        title: 'BSMI FUTBOL LIGASI — Ro‘yxatdan o‘tish ochiq',
        message: 'Futbol musobaqasiga jamoalar va ishtirokchilar arizalari qabul qilinmoqda.',
        href: '/register',
        createdAt: new Date(now - 1000 * 60 * 90).toISOString(),
      },
    ];
  }
  return globalForNotifications.bsmiNotifications;
}

export function pushNotification(input: Omit<AppNotification, 'id' | 'createdAt'>): AppNotification {
  const store = getStore();
  const item: AppNotification = {
    ...input,
    id: `notif-${crypto.randomUUID()}`,
    createdAt: new Date().toISOString(),
  };
  store.unshift(item);
  if (store.length > 60) {
    store.length = 60;
  }
  return item;
}

export function listNotificationsForUser(participantId?: string | null): AppNotification[] {
  const store = getStore();
  return store.filter((n) => !n.participantId || (participantId && n.participantId === participantId));
}
