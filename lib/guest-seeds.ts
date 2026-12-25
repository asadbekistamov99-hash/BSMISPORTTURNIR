import { sportRules } from './sports';

export type GuestEntrySeed = {
  firstName: string;
  lastName: string;
  faculty: string;
  course: number;
};

const FACULTIES = [
  'Tibbiyot fakulteti',
  'Pediatriya fakulteti',
  'Stomatologiya fakulteti',
  'Farmatsiya fakulteti',
  'Davolash ishi',
  'Xorijiy talabalar',
] as const;

const TEAM_PREFIXES: Record<string, string[]> = {
  futbol: ['Tibbiyot', 'Pediatriya', 'Stomatologiya', 'Farmatsiya', 'Davolash', 'Buxoro Med'],
  voleybol: ['Med Star', 'Shifo', 'Avitsenna', 'Pulse', 'Vitamina', 'Orbita'],
  basketbol: ['BSMI Eagles', 'Med Hawks', 'Avitsenna Five', 'Cardio', 'Neuro', 'BioForce'],
  gandbol: ['BSMI Titans', 'Shifo Seven', 'Med Lions', 'Farm Guard', 'Stom United', 'Pediatriya Pro'],
};

const FIRST_NAMES = [
  'Azizbek',
  'Jasurbek',
  'Sardor',
  'Dilshod',
  'Bobur',
  'Bekzod',
  'Javohir',
  'Shoxrux',
  'Ulug‘bek',
  'Islom',
  'Doston',
  'Farrux',
  'Kamron',
  'Temur',
  'Sanjar',
  'Otabek',
  'Mirjalol',
  'Nodir',
  'Madina',
  'Nilufar',
  'Malika',
  'Zarina',
  'Sevara',
  'Dilnoza',
  'Mohira',
  'Shahnoza',
  'Gulnoza',
  'Kamola',
  'Nargiza',
  'Rayhona',
  'Munisa',
  'Sabina',
  'Firuza',
  'Umida',
  'Lola',
  'Diyora',
] as const;

const LAST_NAMES = [
  'Karimov',
  'Rustamov',
  'Toshmatov',
  'Alimov',
  'Rahimov',
  'Qodirov',
  'Nazarov',
  'Xolmatov',
  'Ergashev',
  'Ismoilov',
  'Saidov',
  'Yusupov',
  'Hamidov',
  'Turdiyev',
  'Sobirov',
  'Mirzayev',
  'Abdurahmonov',
  'Zokirov',
  'Azimova',
  'Rasulova',
  'Hakimova',
  'To‘xtayeva',
  'Olimova',
  'Mahmudova',
  'Salimova',
  'Sharipova',
  'Muxtorova',
  'Baxtiyorova',
  'Umarova',
  'Yo‘ldosheva',
  'Normatova',
  'Qurbonova',
  'Sattorova',
  'Fayzullayeva',
  'Ahmadova',
  'Pulatova',
] as const;

export function generateGuestEntriesForSport(slug: string, isTeam: boolean, count = 36): GuestEntrySeed[] {
  const entries: GuestEntrySeed[] = [];
  const sportIdx = Math.max(
    0,
    sportRules.findIndex((s) => s.slug === slug),
  );

  for (let i = 0; i < count; i++) {
    const faculty = FACULTIES[i % FACULTIES.length];
    const course = ((i + sportIdx) % 6) + 1;

    if (isTeam) {
      const prefixes = TEAM_PREFIXES[slug] || ['BSMI', 'Shifo', 'Avitsenna', 'Med', 'Farm', 'Stom'];
      const prefix = prefixes[i % prefixes.length];
      const groupNum = 101 + Math.floor(i / prefixes.length) * 100 + ((i + sportIdx) % 9) + 1;
      entries.push({
        firstName: prefix,
        lastName: `Jamoa-${groupNum}`,
        faculty,
        course,
      });
    } else {
      const fnIdx = (i + sportIdx * 5) % FIRST_NAMES.length;
      const lnIdx = (i * 7 + sportIdx * 3) % LAST_NAMES.length;
      entries.push({
        firstName: FIRST_NAMES[fnIdx],
        lastName: LAST_NAMES[lnIdx],
        faculty,
        course,
      });
    }
  }

  return entries;
}
