import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorizeAdminAction } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authorizeAdminAction(request, 'viewAudit', { requireCsrf: false });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const logs = await db.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 140,
    });
    const visible = logs
      .filter((log: any) => log.entityType !== 'AdminStaffConfig')
      .slice(0, 80);
    return NextResponse.json(visible);
  } catch {
    return NextResponse.json({ error: 'Audit log yuklanmadi' }, { status: 500 });
  }
}
