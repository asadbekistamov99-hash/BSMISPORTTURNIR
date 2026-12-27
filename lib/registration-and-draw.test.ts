import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { POST as draw } from '@/app/api/draw/route';
import { POST as register } from '@/app/api/registrations/route';
import { POST as matchAction } from '@/app/api/tournaments/[id]/matches/route';
import { db } from './db';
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
    expect(buildReminderFeed()).toEqual({ notifications: [], schedules: [] });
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

    expect((await runDraw()).status).toBe(409);
    expect(await rules()).toEqual(withResults);
    expect((await db.drawSession.findMany({ where: { tournamentId: id } })).length).toBe(1);

    expect((await act('RESET_TOURNAMENT')).status).toBe(200);
    expect((await runDraw()).status).toBe(201);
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
    const notified = buildReminderFeed().notifications.length;
    expect(await pick(best, best)).toBe(200);
    expect(await final()).toMatchObject({ winner, scoreA: best, scoreB: best });
    expect(buildReminderFeed().notifications.length).toBe(notified);
  });
});
