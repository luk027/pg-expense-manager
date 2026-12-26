import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../lib/http';
import { findSession } from '../services/auth-service';

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization');
  if (!header?.startsWith('Bearer ')) return c.json({ error: 'Please sign in' }, 401);

  const session = await findSession(c.get('db'), header.slice(7));
  if (!session) return c.json({ error: 'Your session has expired. Please sign in again.' }, 401);

  c.set('user', session.user);
  c.set('sessionId', session.sessionId);
  await next();
});
