import { NextResponse } from 'next/server';
const sports = ['futbol','voleybol','basketbol','shaxmat','shashka','stol-tennisi','badminton','gandbol','yugurish'];
export function GET() { return NextResponse.json({ sports }); }
