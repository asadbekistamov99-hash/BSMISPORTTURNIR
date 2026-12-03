import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isAdminRequest } from '@/lib/session';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  if (!isAdminRequest(request)) return NextResponse.json({ error: 'Ruxsat berilmagan' }, { status: 401 });
  const body = await request.json();
  if (!['APPROVED', 'REJECTED', 'NEEDS_CORRECTION'].includes(body.status)) return NextResponse.json({ error: 'Noto‘g‘ri status' }, { status: 400 });
  try {
    const registration = await db.registration.update({ where: { id: params.id }, data: { status: body.status } });
    return NextResponse.json(registration);
  } catch { return NextResponse.json({ error: 'Ro‘yxatdan o‘tish topilmadi yoki database ulanmagan' }, { status: 503 }); }
}
