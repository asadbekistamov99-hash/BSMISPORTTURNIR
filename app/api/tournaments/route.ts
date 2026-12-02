import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET() {
  try {
    const tournaments = await db.tournament.findMany({ include: { sport: true }, orderBy: { createdAt: 'desc' } });
    return NextResponse.json(tournaments);
  } catch { return NextResponse.json({ error: 'Database ulanmagan' }, { status: 503 }); }
}

export async function POST(request: Request) {
  const body = await request.json();
  if (!body.name || !body.sportId) return NextResponse.json({ error: 'Nomi va sport turi majburiy' }, { status: 400 });
  try {
    const tournament = await db.tournament.create({ data: { name: body.name, sportId: body.sportId, rules: body.rules ?? {} } });
    return NextResponse.json(tournament, { status: 201 });
  } catch { return NextResponse.json({ error: 'Turnir yaratilmadi: database ulanmagan' }, { status: 503 }); }
}
