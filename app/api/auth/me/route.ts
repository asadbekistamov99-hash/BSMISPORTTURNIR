import { NextResponse } from 'next/server';
import { getAdminActorFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const actor = await getAdminActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true, actor });
}
