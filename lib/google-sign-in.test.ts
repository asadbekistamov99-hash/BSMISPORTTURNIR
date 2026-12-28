import { expect, it, vi } from 'vitest';
import { POST as googleSignIn } from '@/app/api/auth/google/route';
import { db } from './db';

vi.mock('./firebase-token', () => ({
  verifyFirebaseIdToken: async () => ({ uid: 'uid-1', email: 'a@example.com', name: 'Ali Valiyev', picture: '' }),
}));

const signIn = () =>
  googleSignIn(
    new Request('http://127.0.0.1:3000/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ idToken: 'test' }),
    }),
  );

it('creates the User row that Participant.userId points to, and one participant per account', async () => {
  expect((await signIn()).status).toBe(200);
  expect(await db.user.findUnique({ where: { id: 'uid-1' } })).not.toBeNull();
  expect((await signIn()).status).toBe(200);
  expect(await db.participant.findMany({ where: { userId: 'uid-1' } })).toHaveLength(1);
});

it('does not create a second participant when the lookup fails', async () => {
  vi.spyOn(db.participant, 'findFirst').mockRejectedValueOnce(new Error('timeout'));
  expect((await signIn()).status).toBe(500);
  expect(await db.participant.findMany({ where: { userId: 'uid-1' } })).toHaveLength(1);
});
