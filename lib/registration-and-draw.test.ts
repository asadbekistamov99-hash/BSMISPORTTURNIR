import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GET as loginState, POST as login } from '@/app/api/auth/login/route';
import { GET as audit } from '@/app/api/audit/route';
import { POST as draw } from '@/app/api/draw/route';
import { GET as notifications } from '@/app/api/notifications/route';
import { GET as profileOverview } from '@/app/api/profile/overview/route';
import { POST as saveProfile } from '@/app/api/profile/route';
import { POST as review } from '@/app/api/registrations/[id]/review/route';
import { POST as register } from '@/app/api/registrations/route';
import { PATCH as setStatus } from '@/app/api/tournaments/[id]/route';
import { GET as matchData, POST as matchAction } from '@/app/api/tournaments/[id]/matches/route';
import { GET as listTournaments, POST as createTournamentRoute } from '@/app/api/tournaments/route';
import { db } from './db';
import { loadNotifications } from './notification-store';
import { buildReminderFeed } from './notifications';
import { ADMIN_SESSION_COOKIE, signSessionToken } from './session';

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://127.0.0.1:3000${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...headers },
    body: JSON.stringify(body),
  });

async function createTournament(sportId: string, approved = 0) {
  const { id } = await db.tournament.create({ data: { name: `Test ${sportId}`, sportId, status: 'DRAW_READY', rules: {} } });
  for (let i = 1; i <= approved; i++) {
    const participant = await db.participant.create({
      data: { firstName: 'Test', lastName: `Sportchi ${i}`, consentAt: new Date() },
    });
    await db.registration.create({ data: { tournamentId: id, participantId: participant.id, status: 'APPROVED' } });
  }
  return id;
}

describe('without real data', () => {
  it('starts with no tournaments, participants, notifications or scheduled matches', async () => {
    expect(await db.tournament.findMany()).toEqual([]);
    expect(await db.participant.findMany()).toEqual([]);
    expect(buildReminderFeed({}, await loadNotifications())).toEqual({ notifications: [], schedules: [] });
  });
});

describe('registration', () => {
  it('is accepted only while the tournament registration is open', async () => {
    const tournamentId = await createTournament('futbol');
    const apply = (id = tournamentId) =>
      register(post('/api/registrations', { tournamentId: id, firstName: 'Test', lastName: 'Sportchi', consent: true }));
    const participantsBefore = (await db.participant.findMany()).length;

    for (const status of ['DRAFT', 'REGISTRATION_CLOSED', 'DRAW_READY', 'COMPLETED'] as const) {
      await db.tournament.update({ where: { id: tournamentId }, data: { status } });
      expect((await apply()).status).toBe(409);
    }
    expect((await apply('missing')).status).toBe(404);
    expect((await db.participant.findMany()).length).toBe(participantsBefore);

    await db.tournament.update({ where: { id: tournamentId }, data: { status: 'REGISTRATION_OPEN' } });
    expect((await apply()).status).toBe(201);
  });

  it('keeps two people who apply from the same browser apart', async () => {
    const tournamentId = await createTournament('shaxmat');
    await db.tournament.update({ where: { id: tournamentId }, data: { status: 'REGISTRATION_OPEN' } });
    const apply = (firstName: string, faculty: string, cookie = '') =>
      register(post('/api/registrations', { tournamentId, firstName, lastName: 'Test', faculty, consent: true }, { cookie }));
    const people = async () =>
      (await db.registration.findMany({ where: { tournamentId }, include: { participant: true } })).map(
        (r: any) => `${r.participant.firstName} ${r.participant.faculty}`,
      );

    const first = await apply('Birinchi', 'Davolash');
    expect(first.status).toBe(201);
    const cookie = first.headers.get('set-cookie')!.split(';')[0];
    expect((await apply('Ikkinchi', 'Pediatriya', cookie)).status).toBe(201);
    expect(await people()).toEqual(['Birinchi Davolash', 'Ikkinchi Pediatriya']);

    expect((await apply(' birinchi ', 'Boshqa', cookie)).status).toBe(409);
    expect(await people()).toEqual(['Birinchi Davolash', 'Ikkinchi Pediatriya']);
  });

  it('says "already applied" when a parallel request was saved first', async () => {
    const tournamentId = await createTournament('badminton');
    await db.tournament.update({ where: { id: tournamentId }, data: { status: 'REGISTRATION_OPEN' } });
    const create = vi.spyOn(db.registration, 'create').mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    const response = await register(
      post('/api/registrations', { tournamentId, firstName: 'Test', lastName: 'Poyga', consent: true }),
    );
    create.mockRestore();
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain('allaqachon');
  });
});

describe('protection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('blocks repeated wrong passwords for one login and client only', async () => {
    vi.stubEnv('ADMIN_LOGIN', 'limit.test');
    vi.stubEnv('ADMIN_PASSWORD', 'limit-test-only');
    const attempt = (password: string, ip = '10.0.0.1', name = 'limit.test') =>
      login(post('/api/auth/login', { login: name, password }, { 'x-real-ip': ip }));

    for (let i = 0; i < 10; i++) expect((await attempt('wrong')).status).toBe(401);
    expect((await attempt('limit-test-only')).status).toBe(429);
    expect((await attempt('limit-test-only', '10.0.0.2')).status).toBe(200);
    expect((await attempt('wrong', '10.0.0.1', 'someone.else')).status).toBe(401);
    const rows = await db.auditLog.findMany({ where: { action: 'ADMIN_LOGIN_FAILED' } });
    expect(JSON.stringify(rows)).not.toContain('10.0.0.');

    vi.useFakeTimers({ now: Date.now() + 16 * 60_000, toFake: ['Date'] });
    expect((await attempt('limit-test-only')).status).toBe(200);
    vi.useRealTimers();
  });

  it('answers 503 and never offers admin setup when the database is down', async () => {
    vi.stubEnv('ADMIN_LOGIN', '');
    vi.stubEnv('ADMIN_PASSWORD', '');
    vi.spyOn(db.user, 'findFirst').mockRejectedValue(new Error('db down'));
    const response = await loginState(new Request('http://127.0.0.1:3000/api/auth/login'));
    expect(response.status).toBe(503);
    expect(await response.json()).not.toHaveProperty('setupRequired');
  });

  it('rejects an invalid course', async () => {
    const tournamentId = await createTournament('futbol');
    const body = { tournamentId, firstName: 'Test', lastName: 'Sportchi', consent: true, course: 99 };
    expect((await register(post('/api/registrations', body))).status).toBe(400);
  });
});

describe('draw', () => {
  beforeAll(() => {
    vi.stubEnv('ADMIN_LOGIN', 'draw.test');
    vi.stubEnv('ADMIN_PASSWORD', 'draw-test-only');
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('never overwrites an existing bracket until the tournament is reset', async () => {
    const id = await createTournament('shaxmat', 5);
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    const runDraw = () => draw(post('/api/draw', { tournamentId: id }, headers));
    const act = (action: string, extra = {}) =>
      matchAction(post(`/api/tournaments/${id}/matches`, { action, ...extra }, headers), { params: Promise.resolve({ id }) });
    const rules = async () => (await db.tournament.findUnique({ where: { id } }))?.rules;

    expect((await runDraw()).status).toBe(201);
    expect(buildReminderFeed().schedules).toEqual([]);
    const drawn = structuredClone(await rules());
    expect((await act('SIMULATE_ROUND')).status).toBe(400);
    expect(await rules()).toEqual(drawn);
    const [match] = (drawn as any).bracket.rounds[0].matches;
    expect((await act('PICK_WINNER', { matchId: match.id, winner: match.a })).status).toBe(200);
    expect(((await rules()) as any).bracket.rounds[0].matches[0]).toMatchObject({ winner: match.a, scoreA: null, scoreB: null });
    const withResults = structuredClone(await rules());

    const stale = { ...(await db.tournament.findUnique({ where: { id }, include: { sport: true } }))!, updatedAt: new Date(0) };
    const read = vi.spyOn(db.tournament, 'findUnique').mockResolvedValueOnce(stale as any);
    expect((await act('RESET_TOURNAMENT')).status).toBe(409);
    read.mockRestore();
    expect(await rules()).toEqual(withResults);

    expect((await runDraw()).status).toBe(409);
    expect(await rules()).toEqual(withResults);
    expect((await db.drawSession.findMany({ where: { tournamentId: id } })).length).toBe(1);

    expect((await act('RESET_TOURNAMENT')).status).toBe(200);
    expect((await runDraw()).status).toBe(201);
  });

  it('keeps two participants with the same name apart in results, roster and profile', async () => {
    const id = await createTournament('stol-tennisi');
    const cookies: string[] = [];
    await db.tournament.update({ where: { id }, data: { status: 'REGISTRATION_OPEN' } });
    for (const faculty of ['Davolash', 'Pediatriya']) {
      const response = await register(
        post('/api/registrations', { tournamentId: id, firstName: 'Bir', lastName: 'Xil', faculty, consent: true }),
      );
      cookies.push(response.headers.get('set-cookie')!.split(';')[0]);
      await db.registration.update({ where: { id: (await response.json()).id }, data: { status: 'APPROVED' } });
    }
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    const params = { params: Promise.resolve({ id }) };
    expect((await draw(post('/api/draw', { tournamentId: id }, headers))).status).toBe(201);
    const pick = { action: 'PICK_WINNER', matchId: 'r1-m1', winner: 'Bir Xil (2)' };
    expect((await matchAction(post(`/api/tournaments/${id}/matches`, pick, headers), params)).status).toBe(200);

    const data = await (await matchData(new Request('http://127.0.0.1:3000/'), params)).json();
    expect(data.bracket.champion).toBe('Bir Xil (2)');
    expect(data.participants.map((p: any) => `${p.name} ${p.faculty}`)).toEqual([
      'Bir Xil (1) Davolash',
      'Bir Xil (2) Pediatriya',
    ]);

    const [loser, winner] = await Promise.all(
      cookies.map(async (cookie) =>
        (await profileOverview(new Request('http://127.0.0.1:3000/api/profile/overview', { headers: { cookie } }))).json(),
      ),
    );
    expect(loser.stats).toMatchObject({ winsCount: 0, lossesCount: 1 });
    expect(winner.stats).toMatchObject({ winsCount: 1, lossesCount: 0 });
    const gold = Object.fromEntries(winner.analytics.facultyStats.map((f: any) => [f.faculty, f.gold]));
    expect(gold).toMatchObject({ Davolash: 0, Pediatriya: 1 });
  });

  it('keeps results after a rename, and never gives them to a namesake', async () => {
    const id = await createTournament('shaxmat');
    const other = await createTournament('shaxmat');
    const cookies: string[] = [];
    for (const [tournamentId, lastName] of [[id, 'Asl'], [id, 'Raqib'], [other, 'Asl']]) {
      await db.tournament.update({ where: { id: tournamentId }, data: { status: 'REGISTRATION_OPEN' } });
      const response = await register(
        post('/api/registrations', { tournamentId, firstName: 'Nom', lastName, consent: true }),
      );
      cookies.push(response.headers.get('set-cookie')!.split(';')[0]);
      await db.registration.update({ where: { id: (await response.json()).id }, data: { status: 'APPROVED' } });
    }
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    const params = { params: Promise.resolve({ id }) };
    expect((await draw(post('/api/draw', { tournamentId: id }, headers))).status).toBe(201);
    const pick = { action: 'PICK_WINNER', matchId: 'r1-m1', winner: 'Nom Asl' };
    expect((await matchAction(post(`/api/tournaments/${id}/matches`, pick, headers), params)).status).toBe(200);
    const rename = { firstName: 'Yangi', lastName: 'Ism' };
    expect((await saveProfile(post('/api/profile', rename, { cookie: cookies[0] }))).status).toBe(200);

    const [champion, , namesake] = await Promise.all(
      cookies.map(async (cookie) =>
        (await profileOverview(new Request('http://127.0.0.1:3000/api/profile/overview', { headers: { cookie } }))).json(),
      ),
    );
    expect(champion.stats).toMatchObject({ winsCount: 1, medals: { gold: 1 } });
    expect(namesake.stats).toMatchObject({ winsCount: 0, medals: { gold: 0 } });
    const data = await (await matchData(new Request('http://127.0.0.1:3000/'), params)).json();
    expect(data.participants[0].name).toBe(data.bracket.champion);
  });

  it('stores notifications, shows a review result only to its applicant, and keeps them out of the audit log', async () => {
    const tournamentId = await createTournament('voleybol');
    await db.tournament.update({ where: { id: tournamentId }, data: { status: 'REGISTRATION_OPEN' } });
    const applied = await register(
      post('/api/registrations', { tournamentId, firstName: 'Xabar', lastName: 'Oluvchi', consent: true }),
    );
    const cookie = applied.headers.get('set-cookie')!.split(';')[0];
    const { id } = await applied.json();
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    const approve = () =>
      review(post(`/api/registrations/${id}/review`, { status: 'APPROVED' }, headers), { params: Promise.resolve({ id }) });
    const seenWith = async (init: Record<string, string>) => {
      const response = await notifications(new Request('http://127.0.0.1:3000/api/notifications', { headers: init }));
      return (await response.json()).notifications.filter((n: any) => n.title === 'Arizangiz tasdiqlandi');
    };

    expect((await approve()).status).toBe(200);
    const [own] = await seenWith({ cookie });
    expect(own).toMatchObject({ category: 'REGISTRATION', id: expect.any(String), createdAt: expect.any(String) });
    expect(own).not.toHaveProperty('participantId');
    expect(await seenWith({})).toEqual([]);
    const log = await (await audit(new Request('http://127.0.0.1:3000/api/audit', { headers }))).json();
    expect(log.length).toBeGreaterThan(0);
    expect(log.some((row: any) => row.entityType === 'Notification')).toBe(false);

    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(db.auditLog, 'create').mockRejectedValueOnce(new Error('db down'));
    expect((await approve()).status).toBe(200);
    vi.spyOn(db.auditLog, 'findMany').mockRejectedValueOnce(new Error('db down'));
    expect((await notifications(new Request('http://127.0.0.1:3000/api/notifications'))).status).toBe(503);
    vi.restoreAllMocks();
  });

  it('shows a draft tournament to admins only', async () => {
    const id = await createTournament('voleybol');
    await db.tournament.update({ where: { id }, data: { status: 'DRAFT' } });
    const cookie = `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}`;
    for (const [headers, visible] of [[{}, false], [{ cookie }, true]] as const) {
      const request = new Request('http://127.0.0.1:3000/api/tournaments', { headers });
      const list = await (await listTournaments(request)).json();
      expect(list.some((t: any) => t.id === id)).toBe(visible);
      expect((await matchData(request, { params: Promise.resolve({ id }) })).status).toBe(visible ? 200 : 404);
    }
  });

  it('does not overwrite a draw that finished while the status was being changed', async () => {
    const id = await createTournament('voleybol');
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    const stale = { ...(await db.tournament.findUnique({ where: { id }, include: { sport: true } }))!, updatedAt: new Date(0) };
    const read = vi.spyOn(db.tournament, 'findUnique').mockResolvedValueOnce(stale as any);
    const response = await setStatus(post(`/api/tournaments/${id}`, { status: 'REGISTRATION_OPEN' }, headers), {
      params: Promise.resolve({ id }),
    });
    read.mockRestore();
    expect(response.status).toBe(409);
    expect((await db.tournament.findUnique({ where: { id } }))?.status).toBe('DRAW_READY');
  });

  it('refuses to change the winner of an earlier round, but accepts its score', async () => {
    const id = await createTournament('shashka', 4);
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    expect((await draw(post('/api/draw', { tournamentId: id }, headers))).status).toBe(201);
    const bracket = async () => ((await db.tournament.findUnique({ where: { id } }))?.rules as any).bracket;
    const pick = async (matchId: string, winner: string, score = {}) =>
      (
        await matchAction(post(`/api/tournaments/${id}/matches`, { action: 'PICK_WINNER', matchId, winner, ...score }, headers), {
          params: Promise.resolve({ id }),
        })
      ).status;

    const [first, second] = (await bracket()).rounds[0].matches;
    expect(await pick(first.id, first.b)).toBe(200);
    expect(await pick(first.id, first.a)).toBe(200);
    expect(await pick(second.id, second.a)).toBe(200);
    const advanced = structuredClone(await bracket());
    expect(advanced.rounds).toHaveLength(2);

    expect(await pick(first.id, first.b)).toBe(409);
    expect(await bracket()).toEqual(advanced);
    expect(await pick(first.id, first.a, { scoreA: 2, scoreB: 0 })).toBe(200);
    expect((await bracket()).rounds[0].matches[0]).toMatchObject({ winner: first.a, scoreA: 2, scoreB: 0 });
  });

  it.each([
    ['futbol', 3, 1],
    ['yugurish', 11.8, 12.4],
  ])('stores only a score that fits the picked winner (%s)', async (sport, best, worst) => {
    const id = await createTournament(sport, 2);
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    expect((await draw(post('/api/draw', { tournamentId: id }, headers))).status).toBe(201);
    const final = async () => ((await db.tournament.findUnique({ where: { id } }))?.rules as any).bracket.rounds[0].matches[0];
    const { id: matchId, b: winner } = await final();
    const pick = async (scoreA: unknown, scoreB: unknown) =>
      (
        await matchAction(post(`/api/tournaments/${id}/matches`, { action: 'PICK_WINNER', matchId, winner, scoreA, scoreB }, headers), {
          params: Promise.resolve({ id }),
        })
      ).status;

    for (const [a, b] of [[best, worst], [best, null], [-1, best], ['1', best], [1, 1e9]]) {
      expect(await pick(a, b)).toBe(400);
    }
    expect((await final()).winner).toBeNull();

    expect(await pick(worst, best)).toBe(200);
    expect(await final()).toMatchObject({ winner, scoreA: worst, scoreB: best });
    const notified = (await loadNotifications()).length;
    expect(await pick(best, best)).toBe(200);
    expect(await final()).toMatchObject({ winner, scoreA: best, scoreB: best });
    expect((await loadNotifications()).length).toBe(notified);
  });

  it('accepts only a real match and one of its two players', async () => {
    const id = await createTournament('voleybol', 3);
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    expect((await draw(post('/api/draw', { tournamentId: id }, headers))).status).toBe(201);
    const row = async () => (await db.tournament.findUnique({ where: { id } })) as any;
    const before = await row();
    const [match, bye] = before.rules.bracket.rounds[0].matches;
    for (const [matchId, winner] of [['r9-m9', match.a], [match.id, 'Begona'], [match.id, bye.a], [bye.id, bye.a]]) {
      const response = await matchAction(
        post(`/api/tournaments/${id}/matches`, { action: 'PICK_WINNER', matchId, winner }, headers),
        { params: Promise.resolve({ id }) },
      );
      expect(response.status).toBe(400);
    }
    expect(await row()).toEqual(before);
  });

  it('keeps the participant list and status in step with the bracket after a draw', async () => {
    const id = await createTournament('gandbol', 2);
    const late = await db.participant.create({ data: { firstName: 'Kech', lastName: 'Qolgan', consentAt: new Date() } });
    const pending = await db.registration.create({ data: { tournamentId: id, participantId: late.id, status: 'PENDING' } });
    const [approved] = await db.registration.findMany({ where: { tournamentId: id, status: 'APPROVED' } });
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    expect((await draw(post('/api/draw', { tournamentId: id }, headers))).status).toBe(201);

    const decide = async (regId: string, status: string) =>
      (await review(post(`/api/registrations/${regId}/review`, { status }, headers), { params: Promise.resolve({ id: regId }) })).status;
    const patch = async (status: string) =>
      (await setStatus(post(`/api/tournaments/${id}`, { status }, headers), { params: Promise.resolve({ id }) })).status;
    expect(await decide(pending.id, 'APPROVED')).toBe(409);
    expect(await decide(approved.id, 'REJECTED')).toBe(409);
    expect(await decide(pending.id, 'REJECTED')).toBe(200);
    expect(await patch('REGISTRATION_OPEN')).toBe(409);
    expect(await patch('CANCELLED')).toBe(200);
  });

  it('gives medals only when the tournament has a champion, and counts every tournament of a sport', async () => {
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    const stats = async () => {
      const { analytics } = await (await profileOverview(new Request('http://127.0.0.1:3000/api/profile/overview'))).json();
      const sum = (key: string) => analytics.facultyStats.reduce((n: number, f: any) => n + f[key], 0);
      const sport = analytics.sportStats.find((s: any) => s.sportSlug === 'stol-tennisi');
      return { silver: sum('silver'), bronze: sum('bronze'), done: sport?.completedMatches ?? 0, left: sport?.remainingMatches ?? 0 };
    };
    const start = await stats();
    const id = await createTournament('stol-tennisi', 8);
    await createTournament('stol-tennisi', 2);
    expect((await draw(post('/api/draw', { tournamentId: id }, headers))).status).toBe(201);
    const playRound = async () => {
      const { rounds } = ((await db.tournament.findUnique({ where: { id } }))?.rules as any).bracket;
      for (const m of rounds[rounds.length - 1].matches) {
        const response = await matchAction(
          post(`/api/tournaments/${id}/matches`, { action: 'PICK_WINNER', matchId: m.id, winner: m.a }, headers),
          { params: Promise.resolve({ id }) },
        );
        expect(response.status).toBe(200);
      }
    };

    await playRound();
    expect(await stats()).toEqual({ silver: start.silver, bronze: start.bronze, done: start.done + 4, left: start.left + 3 + 1 });
    await playRound();
    await playRound();
    expect(await stats()).toEqual({ silver: start.silver + 1, bronze: start.bronze + 2, done: start.done + 7, left: start.left + 1 });
  });

  it('ignores a bracket sent with a new tournament', async () => {
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await signSessionToken('draw.test')}` };
    const response = await createTournamentRoute(
      post('/api/tournaments', { name: 'Soxta', sportId: 'futbol', rules: { bracket: { champion: 'Soxta' } } }, headers),
    );
    expect(response.status).toBe(201);
    expect((await response.json()).rules).toEqual({});
  });
});
