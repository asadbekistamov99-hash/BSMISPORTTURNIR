import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
const sports = [
  ['futbol','Futbol',true],['voleybol','Voleybol',true],['basketbol','Basketbol',true],['shaxmat','Shaxmat',false],['shashka','Shashka',false],['stol-tennisi','Stol tennisi',false],['badminton','Badminton',false],['gandbol','Gandbol',true],['yugurish','Yugurish',false]
] as const;
async function main() { for (const [slug,nameUz,isTeam] of sports) await db.sport.upsert({where:{slug},update:{nameUz,isTeam},create:{slug,nameUz,isTeam}}); }
main().finally(()=>db.$disconnect());
