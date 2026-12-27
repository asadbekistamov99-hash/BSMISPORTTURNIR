import { NextResponse } from 'next/server';
import { getAdminActorFromRequest, SERVICE_UNAVAILABLE_ERROR } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const actor = await getAdminActorFromRequest(request);
    if (!actor) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }
    return NextResponse.json({ authenticated: true, actor });
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_ERROR }, { status: 503 });
  }
}
