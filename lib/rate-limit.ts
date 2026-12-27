import { createHmac } from 'node:crypto';
import { db } from './db';
import { getAuthSecret } from './session';

export const RATE_LIMIT_ENTITY_TYPE = 'RateLimit';

// `suffix` narrows the limit, e.g. to one login, so campus users behind one IP don't block each other.
function clientKey(request: Request, suffix: string): string {
  const ip =
    request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
  return createHmac('sha256', getAuthSecret()).update(`ip:${ip}:${suffix}`).digest('hex');
}

// shortcut: parallel requests can slip slightly past the limit, use an atomic counter store if that is abused.
export async function tooManyAttempts(
  request: Request,
  action: string,
  limit: number,
  windowMinutes: number,
  suffix = '',
): Promise<boolean> {
  const recent = await db.auditLog.findMany({
    where: { action, entityId: clientKey(request, suffix) },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  return recent.length === limit && recent[limit - 1].createdAt.getTime() > Date.now() - windowMinutes * 60_000;
}

export async function recordAttempt(request: Request, action: string, suffix = ''): Promise<void> {
  await db.auditLog.create({
    data: { action, entityType: RATE_LIMIT_ENTITY_TYPE, entityId: clientKey(request, suffix) },
  });
}
