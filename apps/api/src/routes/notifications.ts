import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { schema } from '../db';
import { parseBody, type AppEnv } from '../lib/http';
import { isExpoPushToken } from '../services/notification-service';
import { requireRoom } from '../services/room-service';

/** Mounted at /api/users */
export const users = new Hono<AppEnv>();

users.put('/push-token', async (c) => {
  const { token } = await parseBody(c, z.object({ token: z.string().max(200).refine(isExpoPushToken, 'Not an Expo push token') }));
  const userId = c.get('user').id;
  const db = c.get('db');
  // A phone belongs to whoever signed in last.
  await db.update(schema.users).set({ pushToken: null }).where(and(eq(schema.users.pushToken, token), ne(schema.users.id, userId)));
  await db.update(schema.users).set({ pushToken: token }).where(eq(schema.users.id, userId));
  return c.json({ success: true });
});

const notifications = new Hono<AppEnv>();

notifications.get('/:roomId/notifications', async (c) => {
  const { room } = await requireRoom(c);
  const db = c.get('db');
  const mine = and(eq(schema.notifications.roomId, room.id), eq(schema.notifications.recipientUserId, c.get('user').id));
  const rows = await db.select().from(schema.notifications).where(mine).orderBy(desc(schema.notifications.createdAt)).limit(50);
  const [unread] = await db.select({ count: sql<string>`count(*)` }).from(schema.notifications).where(and(mine, isNull(schema.notifications.readAt)));
  return c.json({
    notifications: rows.map((n) => ({
      id: n.id,
      eventType: n.eventType,
      title: n.title,
      body: n.body,
      url: n.url,
      read: n.readAt !== null,
      createdAt: n.createdAt.toISOString(),
    })),
    unreadCount: Number(unread.count),
    notificationsEnabled: room.notificationsEnabled,
  });
});

/** Marks the given notifications as read, or all of them when no ids are sent. */
notifications.post('/:roomId/notifications/read', async (c) => {
  const { room } = await requireRoom(c);
  const { ids } = await parseBody(c, z.object({ ids: z.array(z.string().uuid()).max(100).optional() }));
  await c
    .get('db')
    .update(schema.notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(schema.notifications.roomId, room.id),
        eq(schema.notifications.recipientUserId, c.get('user').id),
        isNull(schema.notifications.readAt),
        ids ? inArray(schema.notifications.id, ids) : undefined
      )
    );
  return c.json({ success: true });
});

export default notifications;
