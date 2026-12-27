import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const database = await db.sport.findFirst().then(
    () => true,
    () => false,
  );
  return NextResponse.json(
    { ok: database, database, service: 'bsmi-sport-turnir', time: new Date().toISOString() },
    { status: database ? 200 : 503 },
  );
}
