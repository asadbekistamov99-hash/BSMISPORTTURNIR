import { NextResponse } from 'next/server';
import { sportRules } from '@/lib/sports';
export function GET() { return NextResponse.json({ sports: sportRules }); }
