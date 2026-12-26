import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { connect, type Db } from './db';
import { ApiError, type AppEnv } from './lib/http';
import { authMiddleware } from './middleware/auth';
import activity from './routes/activity';
import auth from './routes/auth';
import expenses from './routes/expenses';
import notifications, { users } from './routes/notifications';
import payments from './routes/payments';
import reports from './routes/reports';
import rooms from './routes/rooms';
import services from './routes/services';
import settlements from './routes/settlements';

export const APP_VERSION = '2.0.0';

/**
 * Pass `db` to share one connection (Node, tests). Without it, each request opens its own
 * from DATABASE_URL, because Workers can't reuse a socket across requests.
 */
export function createApp(options: { db?: Db } = {}) {
  const app = new Hono<AppEnv>();

  // Sign-in uses a bearer token, not cookies, so any origin is safe.
  app.use('*', cors({ origin: '*', allowHeaders: ['Content-Type', 'Authorization'] }));

  app.get('/', (c) => c.json({ name: 'PG Expense Manager API', version: APP_VERSION }));

  app.use('/api/*', async (c, next) => {
    if (options.db) {
      c.set('db', options.db);
      return next();
    }
    if (!c.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    const connection = connect(c.env.DATABASE_URL);
    c.set('db', connection.db);
    try {
      await next();
    } finally {
      c.executionCtx.waitUntil(connection.close());
    }
  });

  app.get('/api/health', async (c) => {
    let database: 'ok' | 'unavailable' = 'ok';
    try {
      await c.get('db').execute(sql`select 1`);
    } catch (err) {
      console.error('[health]', err);
      database = 'unavailable';
    }
    return c.json({ status: database === 'ok' ? 'ok' : 'degraded', database, version: APP_VERSION }, database === 'ok' ? 200 : 503);
  });

  app.route('/api/auth', auth);
  app.use('/api/users/*', authMiddleware);
  app.route('/api/users', users);
  app.use('/api/rooms/*', authMiddleware);
  for (const routes of [rooms, expenses, settlements, payments, services, reports, activity, notifications]) {
    app.route('/api/rooms', routes);
  }

  app.notFound((c) => c.json({ error: 'Not found' }, 404));
  app.onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.message, ...err.extra }, err.status);
    console.error('[error]', c.req.method, c.req.path, err);
    return c.json({ error: 'Something went wrong. Please try again.' }, 500);
  });

  return app;
}
