import { db } from './db';
import type { AppNotification } from './notifications';

// shortcut: stored in the AuditLog table, move to an indexed table of their own if the log reaches ~100k rows.
export const NOTIFICATION_ENTITY_TYPE = 'Notification';
const EVERYONE = 'all';

// Awaited by callers: a serverless instance can stop as soon as the response is sent.
export async function pushNotification(input: Omit<AppNotification, 'id' | 'createdAt'>): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        action: 'NOTIFICATION',
        entityType: NOTIFICATION_ENTITY_TYPE,
        entityId: input.participantId ?? EVERYONE,
        metadata: input,
      },
    });
  } catch (error) {
    // The draw, result or review it announces is already saved, so that must not be reported as failed.
    console.error('Notification not saved', error);
  }
}

export async function loadNotifications(participantId?: string | null): Promise<AppNotification[]> {
  const rows = await Promise.all(
    [EVERYONE, ...(participantId ? [participantId] : [])].map((entityId) =>
      db.auditLog.findMany({
        where: { entityType: NOTIFICATION_ENTITY_TYPE, entityId },
        orderBy: { createdAt: 'desc' },
        take: 80,
      }),
    ),
  );
  return rows.flat().map((row) => ({
    ...(row.metadata as Omit<AppNotification, 'id' | 'createdAt'>),
    id: row.id,
    createdAt: row.createdAt.toISOString(),
  }));
}
