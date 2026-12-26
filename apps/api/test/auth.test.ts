import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { schema } from '../src/db';
import { setupApi } from './helpers';

const api = setupApi();

describe('sign-in', () => {
  it('accepts the right password and rejects a wrong one', async () => {
    await api.ok(null, 'POST', '/auth/register', { name: 'Asha', email: 'asha@example.com', password: 'correct-horse' });
    expect((await api.call(null, 'POST', '/auth/login', { email: 'ASHA@example.com', password: 'correct-horse' })).status).toBe(200);
    expect((await api.call(null, 'POST', '/auth/login', { email: 'asha@example.com', password: 'wrong-horse' })).status).toBe(401);
    expect((await api.call(null, 'POST', '/auth/login', { email: 'nobody@example.com', password: 'correct-horse' })).status).toBe(401);
  });

  it('never stores the password or the session token', async () => {
    const { token } = await api.ok(null, 'POST', '/auth/register', { name: 'Bala', email: 'bala@example.com', password: 'correct-horse' });
    const [user] = await api.db.select().from(schema.users).where(eq(schema.users.email, 'bala@example.com'));
    const sessions = await api.db.select().from(schema.sessions).where(eq(schema.sessions.userId, user.id));
    expect(user.passwordHash).not.toContain('correct-horse');
    expect(sessions.map((s) => s.tokenHash)).not.toContain(token);
  });

  it('rejects the old built-in demo tokens and accounts', async () => {
    for (const token of ['pg_mock_token_offline', 'pg_mock_token_offline_aman']) {
      expect((await api.call(token, 'GET', '/auth/session')).status).toBe(401);
      expect((await api.call(token, 'GET', '/rooms/current')).status).toBe(401);
    }
    expect((await api.call(null, 'POST', '/auth/login', { email: 'rahul@pgexpense.com', password: 'password123' })).status).toBe(401);
  });

  it('lets an account without a password set one by registering, but only once', async () => {
    await api.db.insert(schema.users).values({ name: 'Old name', email: 'legacy@example.com' });
    expect((await api.call(null, 'POST', '/auth/login', { email: 'legacy@example.com', password: 'anything-at-all' })).status).toBe(401);
    const details = { name: 'Chitra', email: 'legacy@example.com', password: 'correct-horse' };
    expect((await api.call(null, 'POST', '/auth/register', details)).status).toBe(201);
    expect((await api.call(null, 'POST', '/auth/register', { ...details, password: 'attacker-pass' })).status).toBe(409);
    expect((await api.call(null, 'POST', '/auth/login', details)).status).toBe(200);
  });

  it('ends the session on sign-out and when it expires', async () => {
    const person = await api.person('Dev');
    await api.ok(person, 'POST', '/auth/logout');
    expect((await api.call(person, 'GET', '/auth/session')).status).toBe(401);

    const other = await api.person('Esha');
    await api.db.update(schema.sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.sessions.userId, other.id));
    expect((await api.call(other, 'GET', '/auth/session')).status).toBe(401);
  });

  it('keeps sessions and rooms when the API restarts', async () => {
    const person = await api.person('Farah');
    await api.ok(person, 'POST', '/rooms', { name: 'Persistent flat', monthlyRentPaise: 500000 });
    const restarted = createApp({ db: api.db });
    const response = await restarted.request('/api/rooms/current', { headers: { Authorization: `Bearer ${person.token}` } });
    expect(((await response.json()) as any).room.name).toBe('Persistent flat');
  });

  it('gives a push token to whoever signed in last on that phone', async () => {
    const [first, second] = [await api.person('Gita'), await api.person('Hari')];
    const token = 'ExponentPushToken[abc123]';
    await api.ok(first, 'PUT', '/users/push-token', { token });
    await api.ok(second, 'PUT', '/users/push-token', { token });
    const owners = await api.db.select().from(schema.users).where(eq(schema.users.pushToken, token));
    expect(owners.map((u) => u.id)).toEqual([second.id]);
    expect((await api.call(first, 'PUT', '/users/push-token', { token: 'https://evil.example' })).status).toBe(400);
  });
});
