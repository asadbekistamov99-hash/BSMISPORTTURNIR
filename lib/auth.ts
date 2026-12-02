import { Role } from '@prisma/client';

export function canManageTournament(role: Role, sportAdminOwnsSport = false) {
  return role === Role.SUPER_ADMIN || (role === Role.SPORT_ADMIN && sportAdminOwnsSport);
}
export function canSubmitResult(role: Role) { return role === Role.SUPER_ADMIN || role === Role.SPORT_ADMIN || role === Role.REFEREE; }
export function assertRole(role: Role, allowed: Role[]) { if (!allowed.includes(role)) throw new Error('Ruxsat berilmagan amal'); }
