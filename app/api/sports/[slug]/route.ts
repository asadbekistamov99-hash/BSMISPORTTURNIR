import { NextResponse } from 'next/server';
import { getSport } from '@/lib/sports';
export async function GET(_request:Request,{params}:{params:Promise<{ slug: string }>}){const {slug}=await params;const sport=getSport(slug);return sport?NextResponse.json(sport):NextResponse.json({error:'Sport turi topilmadi'},{status:404});}
