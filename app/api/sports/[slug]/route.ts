import { NextResponse } from 'next/server';
import { getSport } from '@/lib/sports';
export function GET(_request:Request,{params}:{params:{slug:string}}){const sport=getSport(params.slug);return sport?NextResponse.json(sport):NextResponse.json({error:'Sport turi topilmadi'},{status:404});}
