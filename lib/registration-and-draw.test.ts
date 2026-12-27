import { describe, expect, it } from 'vitest';
import { POST as register } from '@/app/api/registrations/route';
import { db } from './db';

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://127.0.0.1:3000${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...headers },
    body: JSON.stringify(body),
  });

describe('registration', () => {
  it('is accepted only while the tournament registration is open', async () => {
    const tournamentId = 'bsmi-futbol-2025';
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
