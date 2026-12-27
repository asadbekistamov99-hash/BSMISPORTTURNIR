import { sportRules } from './sports';

export type AdminRole =
  | 'SUPER_ADMIN'
  | 'ASSISTANT_ADMIN'
  | 'REFEREE'
  | 'REPORTER'
  | 'SPORT_COORDINATOR'
  | 'REGISTRAR';

export type AdminPermissionKey =
  | 'viewDashboard'
  | 'manageTournaments'
  | 'reviewRegistrations'
  | 'runDraw'
  | 'scoreMatches'
  | 'viewReports'
  | 'viewAudit'
  | 'manageTeam';

export type AdminPermissions = Record<AdminPermissionKey, boolean>;

export type AdminStaffStatus = 'ACTIVE' | 'SUSPENDED';

export type AdminStaffMember = {
  id: string;
  login: string;
  fullName: string;
  role: AdminRole;
  permissions: AdminPermissions;
  assignedSports: string[];
  status: AdminStaffStatus;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
};

export type PublicAdminStaffMember = AdminStaffMember;

export type AdminActor = {
  id: string;
  login: string;
  fullName: string;
  role: AdminRole;
  permissions: AdminPermissions;
  assignedSports: string[];
  status: AdminStaffStatus;
  isPrimarySuperAdmin: boolean;
};

export const ADMIN_ROLE_OPTIONS: {
  value: AdminRole;
  label: string;
  description: string;
}[] = [
  {
    value: 'SUPER_ADMIN',
    label: 'Bosh admin',
    description: 'Barcha bo‘limlar, jamoa va ruxsatlar ustidan to‘liq boshqaruv',
  },
  {
    value: 'ASSISTANT_ADMIN',
    label: 'Yordamchi admin',
    description: 'Turnirlar, arizalar, qur’a va o‘yinlarni boshqarish',
  },
  {
    value: 'REFEREE',
    label: 'Hakam',
    description: 'Uchrashuv natijasi va g‘oliblarini belgilash',
  },
  {
    value: 'REPORTER',
    label: 'Hisobotchi va statistika',
    description: 'Hisobotlar, statistika, audit va eksportni ko‘rish',
  },
  {
    value: 'SPORT_COORDINATOR',
    label: 'Sport koordinatori',
    description: 'Biriktirilgan sport turlari bo‘yicha turnir va setka nazorati',
  },
  {
    value: 'REGISTRAR',
    label: 'Ro‘yxat operatori',
    description: 'Ishtirokchi arizalarini tekshirish, tasdiqlash va rad etish',
  },
];

export const PERMISSION_LABELS: {
  key: AdminPermissionKey;
  label: string;
  hint: string;
}[] = [
  {
    key: 'viewDashboard',
    label: 'Boshqaruv paneli',
    hint: 'Umumiy ko‘rsatkichlar va turnirlar ro‘yxatini ko‘rish',
  },
  {
    key: 'manageTournaments',
    label: 'Turnir boshqaruvi',
    hint: 'Yangi turnir yaratish va turnir holatini o‘zgartirish',
  },
  {
    key: 'reviewRegistrations',
    label: 'Arizalarni tasdiqlash',
    hint: 'Ro‘yxatdan o‘tganlarni ko‘rish, tasdiqlash va rad etish',
  },
  {
    key: 'runDraw',
    label: 'Qur’a o‘tkazish',
    hint: 'Turnir qur’asini tashlash va 0-holatga qaytarish',
  },
  {
    key: 'scoreMatches',
    label: 'Hakamlik va natijalar',
    hint: 'Uchrashuv g‘olibini belgilash va bosqichni yakunlash',
  },
  {
    key: 'viewReports',
    label: 'Hisobotlar va eksport',
    hint: 'Statistika jadvallari va CSV/JSON yuklab olish',
  },
  {
    key: 'viewAudit',
    label: 'Audit jurnali',
    hint: 'Xodimlar va tizim harakatlari jurnalini ko‘rish',
  },
  {
    key: 'manageTeam',
    label: 'Jamoani boshqarish',
    hint: 'Yangi admin xodim qo‘shish, huquq va parol berish',
  },
];

export const DEFAULT_ROLE_PERMISSIONS: Record<AdminRole, AdminPermissions> = {
  SUPER_ADMIN: {
    viewDashboard: true,
    manageTournaments: true,
    reviewRegistrations: true,
    runDraw: true,
    scoreMatches: true,
    viewReports: true,
    viewAudit: true,
    manageTeam: true,
  },
  ASSISTANT_ADMIN: {
    viewDashboard: true,
    manageTournaments: true,
    reviewRegistrations: true,
    runDraw: true,
    scoreMatches: true,
    viewReports: true,
    viewAudit: true,
    manageTeam: false,
  },
  REFEREE: {
    viewDashboard: true,
    manageTournaments: false,
    reviewRegistrations: false,
    runDraw: false,
    scoreMatches: true,
    viewReports: true,
    viewAudit: false,
    manageTeam: false,
  },
  REPORTER: {
    viewDashboard: true,
    manageTournaments: false,
    reviewRegistrations: false,
    runDraw: false,
    scoreMatches: false,
    viewReports: true,
    viewAudit: true,
    manageTeam: false,
  },
  SPORT_COORDINATOR: {
    viewDashboard: true,
    manageTournaments: true,
    reviewRegistrations: true,
    runDraw: true,
    scoreMatches: true,
    viewReports: true,
    viewAudit: false,
    manageTeam: false,
  },
  REGISTRAR: {
    viewDashboard: true,
    manageTournaments: false,
    reviewRegistrations: true,
    runDraw: false,
    scoreMatches: false,
    viewReports: true,
    viewAudit: false,
    manageTeam: false,
  },
};

const VALID_SPORT_SLUGS = new Set(sportRules.map((s) => s.slug));

export const MIN_PASSWORD_LENGTH = 10;

export function normalizeLogin(login: string): string {
  return login.trim().toLowerCase();
}

export function isValidAdminRole(role: unknown): role is AdminRole {
  return (
    typeof role === 'string' &&
    ['SUPER_ADMIN', 'ASSISTANT_ADMIN', 'REFEREE', 'REPORTER', 'SPORT_COORDINATOR', 'REGISTRAR'].includes(role)
  );
}

export function getRoleLabelUz(role: AdminRole): string {
  return ADMIN_ROLE_OPTIONS.find((item) => item.value === role)?.label || role;
}

export function sanitizePermissions(
  role: AdminRole,
  raw?: Partial<Record<string, unknown>> | null,
): AdminPermissions {
  const base = { ...DEFAULT_ROLE_PERMISSIONS[role] };
  if (!raw || typeof raw !== 'object') return base;
  for (const { key } of PERMISSION_LABELS) {
    if (typeof raw[key] === 'boolean') {
      base[key] = raw[key] as boolean;
    }
  }
  return base;
}

export function sanitizeAssignedSports(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const next: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_SPORT_SLUGS.has(item) && !next.includes(item)) {
      next.push(item);
    }
  }
  return next;
}

export function canAccessSport(actor: AdminActor, sportSlug?: string | null): boolean {
  if (!sportSlug) return true;
  if (actor.role === 'SUPER_ADMIN' && actor.assignedSports.length === 0) return true;
  if (actor.assignedSports.length === 0) return true;
  return actor.assignedSports.includes(sportSlug);
}

export function hasPermission(actor: AdminActor, key: AdminPermissionKey): boolean {
  if (actor.status !== 'ACTIVE') return false;
  if (actor.isPrimarySuperAdmin) return true;
  return Boolean(actor.permissions[key]);
}

// Only a SUPER_ADMIN may touch a SUPER_ADMIN; other team managers stay within their own access.
export function canManageAccess(
  actor: AdminActor,
  access: Pick<AdminStaffMember, 'role' | 'permissions' | 'assignedSports'>,
): boolean {
  if (actor.role === 'SUPER_ADMIN') return true;
  if (access.role === 'SUPER_ADMIN') return false;
  const permissionsOk = PERMISSION_LABELS.every(({ key }) => !access.permissions[key] || hasPermission(actor, key));
  // An empty list means every sport.
  const sportsOk =
    actor.assignedSports.length === 0 ||
    (access.assignedSports.length > 0 && access.assignedSports.every((slug) => canAccessSport(actor, slug)));
  return permissionsOk && sportsOk;
}

export function countEnabledPermissions(permissions: AdminPermissions): number {
  return PERMISSION_LABELS.filter(({ key }) => permissions[key]).length;
}
