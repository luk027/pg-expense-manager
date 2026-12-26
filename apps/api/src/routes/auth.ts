import { and, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { schema } from '../db';
import { ApiError, parseBody, type AppEnv } from '../lib/http';
import { authMiddleware } from '../middleware/auth';
import { createSession, hashPassword, passwordMatches, toAuthUser } from '../services/auth-service';

const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(255);

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email,
  // bcrypt ignores everything after 72 bytes.
  password: z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password must be at most 72 characters'),
});

const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password') });

const auth = new Hono<AppEnv>();

auth.post('/register', async (c) => {
  const input = await parseBody(c, registerSchema);
  const db = c.get('db');
  const passwordHash = await hashPassword(input.password);

  let [user] = await db
    .insert(schema.users)
    .values({ name: input.name, email: input.email, passwordHash })
    .onConflictDoNothing({ target: schema.users.email })
    .returning();
  if (!user) {
    // Accounts from before passwords were stored have none and hold no data: let the owner set one.
    [user] = await db
      .update(schema.users)
      .set({ name: input.name, passwordHash, updatedAt: new Date() })
      .where(and(eq(schema.users.email, input.email), isNull(schema.users.passwordHash)))
      .returning();
  }
  if (!user) throw new ApiError(409, 'An account with this email already exists');

  return c.json({ token: await createSession(db, user.id), user: toAuthUser(user) }, 201);
});

auth.post('/login', async (c) => {
  const input = await parseBody(c, loginSchema);
  const db = c.get('db');
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, input.email));
  if (!(await passwordMatches(input.password, user?.passwordHash))) {
    throw new ApiError(401, 'Incorrect email or password');
  }
  return c.json({ token: await createSession(db, user.id), user: toAuthUser(user) });
});

auth.get('/session', authMiddleware, (c) => c.json({ user: c.get('user') }));

auth.post('/logout', authMiddleware, async (c) => {
  const db = c.get('db');
  await db.delete(schema.sessions).where(eq(schema.sessions.id, c.get('sessionId')));
  // This phone should stop getting alerts for an account that signed out.
  await db.update(schema.users).set({ pushToken: null }).where(eq(schema.users.id, c.get('user').id));
  return c.json({ success: true });
});

export default auth;
