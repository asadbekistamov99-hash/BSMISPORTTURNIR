import { NextResponse } from 'next/server';
import { canAccessSport, getRoleLabelUz, isValidAdminRole } from '@/lib/admin-team';
import type { TournamentBracket } from '@/lib/bracket';
import { db } from '@/lib/db';
import { NOTIFICATION_ENTITY_TYPE } from '@/lib/notification-store';
import { RATE_LIMIT_ENTITY_TYPE } from '@/lib/rate-limit';
import { authorizeAdminAction } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authorizeAdminAction(request, 'viewReports', { requireCsrf: false });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const [tournaments, registrations, auditLogs] = await Promise.all([
      db.tournament.findMany({ include: { sport: true }, orderBy: { createdAt: 'desc' } }),
      db.registration.findMany({ include: { tournament: { include: { sport: true } } } }),
      db.auditLog.findMany({
        where: { entityType: { notIn: ['AdminStaffConfig', RATE_LIMIT_ENTITY_TYPE, NOTIFICATION_ENTITY_TYPE] } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);

    const visibleTournaments = tournaments.filter((t: any) =>
      canAccessSport(auth.actor, t.sport?.slug || t.sportId),
    );

    const regByTournament = new Map<string, { approved: number; pending: number; rejected: number }>();
    for (const r of registrations as any[]) {
      const cur = regByTournament.get(r.tournamentId) ?? { approved: 0, pending: 0, rejected: 0 };
      if (r.status === 'APPROVED') cur.approved += 1;
      else if (r.status === 'PENDING') cur.pending += 1;
      else if (r.status === 'REJECTED') cur.rejected += 1;
      regByTournament.set(r.tournamentId, cur);
    }

    const tournamentRows = visibleTournaments.map((t: any) => {
      const counts = regByTournament.get(t.id) ?? { approved: 0, pending: 0, rejected: 0 };
      const bracket = (t.rules as any)?.bracket as TournamentBracket | undefined;
      let totalMatches = 0;
      let completedMatches = 0;
      if (bracket?.rounds) {
        for (const round of bracket.rounds) {
          for (const m of round.matches) {
            totalMatches += 1;
            if (m.winner) completedMatches += 1;
          }
        }
      }
      const currentRound = bracket?.rounds[bracket.rounds.length - 1];
      const stageLabel = bracket?.champion
        ? '1 (Chempion)'
        : currentRound
          ? `${currentRound.entryCount}/1`
          : 'Qur’a kutilmoqda';

      return {
        id: t.id,
        name: t.name,
        sportSlug: t.sport?.slug || t.sportId,
        sportName: t.sport?.nameUz || t.sportId,
        status: t.status,
        approved: counts.approved,
        pending: counts.pending,
        rejected: counts.rejected,
        totalMatches,
        completedMatches,
        stageLabel,
        champion: bracket?.champion || null,
      };
    });

    const staffActivityMap = new Map<
      string,
      { actorLogin: string; actorRole: string; actionsCount: number; lastActionAt: string; lastAction: string }
    >();
    for (const log of auditLogs as any[]) {
      const meta = (log.metadata && typeof log.metadata === 'object' ? log.metadata : {}) as Record<string, any>;
      const actorLogin = typeof meta.actorLogin === 'string' ? meta.actorLogin : typeof meta.login === 'string' ? meta.login : '';
      if (!actorLogin) continue;
      const roleVal = meta.actorRole;
      const actorRole = isValidAdminRole(roleVal) ? getRoleLabelUz(roleVal) : 'Admin';
      const existing = staffActivityMap.get(actorLogin);
      if (!existing) {
        staffActivityMap.set(actorLogin, {
          actorLogin,
          actorRole,
          actionsCount: 1,
          lastActionAt: new Date(log.createdAt).toISOString(),
          lastAction: log.action,
        });
      } else {
        existing.actionsCount += 1;
      }
    }

    const totals = tournamentRows.reduce(
      (acc, row) => {
        acc.tournaments += 1;
        acc.approved += row.approved;
        acc.pending += row.pending;
        acc.rejected += row.rejected;
        acc.completedMatches += row.completedMatches;
        acc.totalMatches += row.totalMatches;
        if (row.champion) acc.champions += 1;
        return acc;
      },
      { tournaments: 0, approved: 0, pending: 0, rejected: 0, completedMatches: 0, totalMatches: 0, champions: 0 },
    );

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      totals,
      tournamentRows,
      staffActivity: Array.from(staffActivityMap.values()),
    });
  } catch {
    return NextResponse.json({ error: 'Hisobot ma’lumotlari yuklanmadi' }, { status: 500 });
  }
}
