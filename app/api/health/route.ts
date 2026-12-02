import { NextResponse } from 'next/server';
export function GET() { return NextResponse.json({ ok: true, service: 'bsmi-sport-turnir', time: new Date().toISOString() }); }
