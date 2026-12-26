import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { schema } from '../db';
import type { AppEnv } from '../lib/http';
import { describeActivity, type ActivityEntity } from '../services/activity-service';
import { requireRoom } from '../services/room-service';

const FILTERS: Record<string, ActivityEntity[]> = {
  expenses: ['expense'],
  payments: ['payment'],
  settlements: ['settlement'],
  water: ['water'],
  room: ['room', 'member'],
};

const activity = new Hono<AppEnv>();

activity.get('/:roomId/activity', async (c) => {
  const { room } = await requireRoom(c);
  const db = c.get('db');
  const page = Math.max(1, Number(c.req.query('page')) || 1);
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit')) || 20));
  const types = FILTERS[c.req.query('filter') ?? ''];

  const counts = await db
    .select({ entityType: schema.activityLog.entityType, count: sql<string>`count(*)` })
    .from(schema.activityLog)
    .where(eq(schema.activityLog.roomId, room.id))
    .groupBy(schema.activityLog.entityType);
  const countOf = (wanted?: ActivityEntity[]) =>
    counts.filter((r) => !wanted || wanted.includes(r.entityType as ActivityEntity)).reduce((sum, r) => sum + Number(r.count), 0);

  const rows = await db
    .select({ entry: schema.activityLog, userName: schema.users.name })
    .from(schema.activityLog)
    .innerJoin(schema.users, eq(schema.users.id, schema.activityLog.userId))
    .where(and(eq(schema.activityLog.roomId, room.id), types ? inArray(schema.activityLog.entityType, types) : undefined))
    .orderBy(desc(schema.activityLog.createdAt), desc(schema.activityLog.id))
    .limit(limit)
    .offset((page - 1) * limit);

  const total = countOf(types);
  return c.json({
    activities: rows.map(({ entry, userName }) => ({
      id: entry.id,
      userId: entry.userId,
      userName,
      action: entry.action,
      entityType: entry.entityType,
      ...describeActivity(entry.action, userName, (entry.details ?? {}) as Record<string, any>),
      createdAt: entry.createdAt.toISOString(),
    })),
    pagination: { page, limit, total, hasMore: page * limit < total },
    filterCounts: {
      all: countOf(),
      ...Object.fromEntries(Object.entries(FILTERS).map(([name, wanted]) => [name, countOf(wanted)])),
    },
  });
});

export default activity;
