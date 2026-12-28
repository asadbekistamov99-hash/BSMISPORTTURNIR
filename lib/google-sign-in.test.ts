import { expect, it, vi } from 'vitest';
import { POST as googleSignIn } from '@/app/api/auth/google/route';
import { db } from './db';
import { buildParticipantCookieHeader, signParticipantToken } from './session';

vi.mock('./firebase-token', () => ({
  verifyFirebaseIdToken: async (token: string) => ({ uid: token, email: 'a@example.com', name: 'Ali Valiyev', picture: '' }),
}));

const signIn = (uid = 'uid-1', cookie = '') =>
  googleSignIn(
    new Request('http://127.0.0.1:3000/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', cookie },
      body: JSON.stringify({ idToken: uid }),
    }),
  );

it('creates the User row that Participant.userId points to, and one participant per account', async () => {
  expect((await signIn()).status).toBe(200);
  expect(await db.user.findUnique({ where: { id: 'uid-1' } })).not.toBeNull();
  expect((await signIn()).status).toBe(200);
  expect(await db.participant.findMany({ where: { userId: 'uid-1' } })).toHaveLength(1);
});

it('takes over what the same person did on this device before signing in, but not a namesake’s account', async () => {
  const create = (firstName: string) =>
    db.participant.create({ data: { firstName, lastName: 'Valiyev', consentAt: new Date() } });
  const cookieFor = (id: string) => buildParticipantCookieHeader(new Request('http://127.0.0.1/'), signParticipantToken(id)).split(';')[0];
  const mine = await create('Ali');
  const other = await create('Vali');

  expect((await (await signIn('uid-2', cookieFor(mine.id))).json()).profile.id).toBe(mine.id);
  expect((await (await signIn('uid-3', cookieFor(other.id))).json()).profile.id).not.toBe(other.id);
  expect((await (await signIn('uid-4', cookieFor(mine.id))).json()).profile.id).not.toBe(mine.id);
});

it('does not create a second participant when the lookup fails', async () => {
  vi.spyOn(db.participant, 'findFirst').mockRejectedValueOnce(new Error('timeout'));
  expect((await signIn()).status).toBe(500);
  expect(await db.participant.findMany({ where: { userId: 'uid-1' } })).toHaveLength(1);
});
