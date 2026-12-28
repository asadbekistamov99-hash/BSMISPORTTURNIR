import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { NOTIFICATION_ENTITY_TYPE } from '@/lib/notification-store';
import { RATE_LIMIT_ENTITY_TYPE } from '@/lib/rate-limit';
import { authorizeAdminAction } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authorizeAdminAction(request, 'viewAudit', { requireCsrf: false });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const visible = await db.auditLog.findMany({
      where: { entityType: { notIn: ['AdminStaffConfig', RATE_LIMIT_ENTITY_TYPE, NOTIFICATION_ENTITY_TYPE] } },
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
    return NextResponse.json(visible);
  } catch {
    return NextResponse.json({ error: 'Audit log yuklanmadi' }, { status: 500 });
  }
}
