import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, vi } from 'vitest';
import { createApp } from '../src/app';
import { schema, type Db } from '../src/db';
import { createLocalDatabase } from '../src/local/database';

export interface Person {
  id: string;
  name: string;
  token: string;
}

export interface Reply {
  status: number;
  body: any;
}

/** One database per test file. Each test creates its own room, so tests don't affect each other. */
export function setupApi() {
  let local: Awaited<ReturnType<typeof createLocalDatabase>>;
  let app: ReturnType<typeof createApp>;
  let counter = 0;

  beforeAll(async () => {
    local = await createLocalDatabase();
    app = createApp({ db: local.db });
  });
  afterAll(async () => {
    vi.useRealTimers();
    await local.close();
  });

  const api = {
    get db(): Db {
      return local.db;
    },
    async call(who: Person | string | null, method: string, path: string, body?: unknown): Promise<Reply> {
      const token = typeof who === 'string' ? who : who?.token;
      const response = await app.request(`/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    },
    /** Like call, but fails the test if the request does. */
    async ok(who: Person | string | null, method: string, path: string, body?: unknown): Promise<any> {
      const reply = await api.call(who, method, path, body);
      if (reply.status >= 400) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
      return reply.body;
    },
    async person(name: string): Promise<Person> {
      const email = `${name.toLowerCase()}${++counter}@example.com`;
      const { token, user } = await api.ok(null, 'POST', '/auth/register', { name, email, password: 'correct-horse' });
      return { id: user.id, name, token };
    },
    /** A room whose members all joined on `since`. The first person is admin and collector. */
    async room(names: string[], options: { rentPaise?: number; since?: string } = {}) {
      const people: Person[] = [];
      for (const name of names) people.push(await api.person(name));
      const [admin, ...others] = people;
      const { room } = await api.ok(admin, 'POST', '/rooms', { name: 'Test flat', monthlyRentPaise: options.rentPaise ?? 1000000 });
      const base = `/rooms/${room.id}`;
      for (const person of others) await api.addMember(base, admin, person);
      if (options.since) {
        const start = new Date(`${options.since}T09:00:00+05:30`);
        await local.db.update(schema.rooms).set({ createdAt: start }).where(eq(schema.rooms.id, room.id));
        await local.db.update(schema.roomMembers).set({ joinedAt: start }).where(eq(schema.roomMembers.roomId, room.id));
      }
      const { categories } = await api.ok(admin, 'GET', `${base}/categories`);
      const category = (name: string): string => categories.find((c: any) => c.name === name).id;
      return {
        id: room.id as string,
        base,
        people,
        category,
        expense: (who: Person, name: string, amountPaise: number, date: string, extra: object = {}) =>
          api.ok(who, 'POST', `${base}/expenses`, {
            name,
            amountPaise,
            categoryId: category('Groceries'),
            paidByUserId: who.id,
            expenseDate: date,
            ...extra,
          }).then((r) => r.expense),
        settlement: (period: string) => api.ok(admin, 'GET', `${base}/settlements/${period}`),
        finalize: (period: string) => api.ok(admin, 'POST', `${base}/settlements/${period}/finalize`),
      };
    },
    async addMember(base: string, admin: Person, person: Person) {
      const { token } = await api.ok(admin, 'POST', `${base}/invite`);
      await api.ok(person, 'POST', '/rooms/join', { token });
      const { pendingMembers } = await api.ok(admin, 'GET', '/rooms/current');
      await api.ok(admin, 'POST', `${base}/members/${pendingMembers.find((m: any) => m.userId === person.id).id}/approve`);
    },
  };
  return api;
}

/** Sets "now" without freezing timers, so the database keeps working. */
export function setToday(date: string, time = '12:00') {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${date}T${time}:00+05:30`) });
}

/** What each person owes, by name. */
export function owed(view: any): Record<string, number> {
  return Object.fromEntries(view.memberShares.map((s: any) => [s.userName, s.amountOwedPaise]));
}

export const total = (view: any): number => view.memberShares.reduce((sum: number, s: any) => sum + s.amountOwedPaise, 0);

export const key = () => crypto.randomUUID();
