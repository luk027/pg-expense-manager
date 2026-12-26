import bcrypt from 'bcryptjs';
import { and, eq, gt } from 'drizzle-orm';
import { schema, type Db } from '../db';
import type { AuthUser } from '../lib/http';

const SESSION_DAYS = 90;
// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8Zr1x0E7n1Q8b6m1G4B0oQyq3o2u1W';

export type UserRow = typeof schema.users.$inferSelect;

export function toAuthUser(user: UserRow): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt.toISOString(),
  };
}

export const hashPassword = (password: string) => bcrypt.hash(password, 10);

export async function passwordMatches(password: string, hash: string | null | undefined): Promise<boolean> {
  const matches = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return matches && Boolean(hash);
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Returns the token to give the client. Only its hash is stored. */
export async function createSession(db: Db, userId: string): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = `pg_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  await db.insert(schema.sessions).values({
    userId,
    tokenHash: await hashToken(token),
    expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
  });
  return token;
}

export async function findSession(db: Db, token: string): Promise<{ sessionId: string; user: AuthUser } | null> {
  const [row] = await db
    .select({ sessionId: schema.sessions.id, user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, await hashToken(token)), gt(schema.sessions.expiresAt, new Date())));
  return row ? { sessionId: row.sessionId, user: toAuthUser(row.user) } : null;
}
