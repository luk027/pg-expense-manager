import { and, desc, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { schema, type Db } from '../db';
import { istTime, istToday, isValidDate } from '../lib/dates';
import { ApiError, idParam, parseBody, runInBackground, type AppEnv, type AuthUser } from '../lib/http';
import { formatPaise } from '../lib/money';
import { logActivity } from '../services/activity-service';
import { createNotifications, sendPush } from '../services/notification-service';
import { listMembers, lockOpenRoom, nameMap, requireRoom, type Room } from '../services/room-service';
import { adjustForDeletedDelivery, servicePrice, settlementPeriodFor } from '../services/settlement-service';

const date = z.string().refine(isValidDate, 'Enter a valid date');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM');
const idempotencyKey = z.string().min(8, 'Idempotency key is required').max(80);

const configSchema = z.object({
  serviceType: z.enum(['water', 'cleaner']),
  pricePaise: z.number().int().min(0, "Price can't be negative").max(100_000_000, 'Price is too large'),
  effectiveFrom: date,
});

const deliverySchema = z.object({ deliveryDate: date.optional(), deliveryTime: time.optional(), idempotencyKey });

const bulkSchema = z.object({
  entries: z.array(z.object({ deliveryDate: date, deliveryTime: time })).min(1, 'Add at least one delivery').max(50, 'Add up to 50 deliveries at a time'),
  idempotencyKey,
});

const services = new Hono<AppEnv>();

async function activePrices(db: Db, roomId: string) {
  const today = istToday();
  return {
    waterPricePaise: await servicePrice(db, roomId, 'water', today),
    cleanerPricePaise: await servicePrice(db, roomId, 'cleaner', today),
  };
}

services.get('/:roomId/services/configs', async (c) => {
  const { room } = await requireRoom(c);
  const db = c.get('db');
  const rows = await db
    .select({ config: schema.serviceConfigs, setByName: schema.users.name })
    .from(schema.serviceConfigs)
    .innerJoin(schema.users, eq(schema.users.id, schema.serviceConfigs.setByUserId))
    .where(eq(schema.serviceConfigs.roomId, room.id))
    .orderBy(desc(schema.serviceConfigs.effectiveFrom), desc(schema.serviceConfigs.createdAt));
  return c.json({ activePrices: await activePrices(db, room.id), configs: rows.map((r) => ({ ...r.config, setByName: r.setByName })) });
});

services.put('/:roomId/services/configs', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'set service prices' });
  const input = await parseBody(c, configSchema);
  const user = c.get('user');
  await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const [config] = await tx.insert(schema.serviceConfigs).values({ ...input, roomId: room.id, setByUserId: user.id }).returning();
    await logActivity(tx, { roomId: room.id, userId: user.id, action: 'service_price_updated', entityType: 'water', entityId: config.id, details: input });
  });
  return c.json({ activePrices: await activePrices(c.get('db'), room.id) });
});

type Delivery = typeof schema.waterDeliveries.$inferSelect;

async function deliveryViews(db: Db, roomId: string, rows: Delivery[]) {
  const names = nameMap(await listMembers(db, roomId));
  return rows.map((d) => ({
    id: d.id,
    roomId: d.roomId,
    deliveryDate: d.deliveryDate,
    deliveryTime: d.deliveryTime,
    pricePaise: d.pricePaise,
    recordedByUserId: d.recordedByUserId,
    recordedByName: names.get(d.recordedByUserId) ?? 'Former roommate',
    expensePeriod: d.expensePeriod,
    settlementPeriod: d.settlementPeriod,
    isSettled: d.settlementId !== null,
    createdAt: d.createdAt.toISOString(),
  }));
}

services.get('/:roomId/water-deliveries', async (c) => {
  const { room } = await requireRoom(c);
  const db = c.get('db');
  const { period, date: onDate } = c.req.query();
  if (onDate && !isValidDate(onDate)) throw new ApiError(400, 'Enter a valid date');
  const rows = await db
    .select()
    .from(schema.waterDeliveries)
    .where(
      and(
        eq(schema.waterDeliveries.roomId, room.id),
        isNull(schema.waterDeliveries.deletedAt),
        period ? eq(schema.waterDeliveries.expensePeriod, period) : undefined,
        onDate ? eq(schema.waterDeliveries.deliveryDate, onDate) : undefined
      )
    )
    .orderBy(desc(schema.waterDeliveries.deliveryDate), desc(schema.waterDeliveries.deliveryTime));
  return c.json({
    deliveries: await deliveryViews(db, room.id, rows),
    count: rows.length,
    totalPaise: rows.reduce((sum, d) => sum + d.pricePaise, 0),
  });
});

async function insertDelivery(tx: Db, room: Room, user: AuthUser, entry: { deliveryDate: string; deliveryTime: string }, key: string) {
  const now = `${istToday()}T${istTime()}`;
  if (`${entry.deliveryDate}T${entry.deliveryTime}` > now) throw new ApiError(400, "Deliveries can't be in the future");
  const pricePaise = await servicePrice(tx, room.id, 'water', entry.deliveryDate);
  if (pricePaise === null) {
    throw new ApiError(400, `No water price is set for ${entry.deliveryDate}. The admin can set one in Service prices.`);
  }
  const expensePeriod = entry.deliveryDate.slice(0, 7);
  const [delivery] = await tx
    .insert(schema.waterDeliveries)
    .values({
      ...entry,
      roomId: room.id,
      pricePaise,
      recordedByUserId: user.id,
      expensePeriod,
      settlementPeriod: await settlementPeriodFor(tx, room, expensePeriod),
      idempotencyKey: key,
    })
    .returning();
  return delivery;
}

async function findByKey(tx: Db, roomId: string, key: string): Promise<Delivery | undefined> {
  const [row] = await tx
    .select()
    .from(schema.waterDeliveries)
    .where(and(eq(schema.waterDeliveries.roomId, roomId), eq(schema.waterDeliveries.idempotencyKey, key)));
  return row;
}

services.post('/:roomId/water-deliveries', async (c) => {
  const { room } = await requireRoom(c, { write: true });
  const input = await parseBody(c, deliverySchema);
  const user = c.get('user');
  const db = c.get('db');
  const result = await db.transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const repeat = await findByKey(tx, room.id, input.idempotencyKey);
    if (repeat) return { delivery: repeat, created: false, push: [] };

    const entry = { deliveryDate: input.deliveryDate ?? istToday(), deliveryTime: input.deliveryTime ?? istTime() };
    const delivery = await insertDelivery(tx, room, user, entry, input.idempotencyKey);
    await logActivity(tx, {
      roomId: room.id,
      userId: user.id,
      action: 'water_delivery_recorded',
      entityType: 'water',
      entityId: delivery.id,
      details: { ...entry, pricePaise: delivery.pricePaise },
    });
    const push = await createNotifications(tx, room, user, {
      event: 'water_delivery_logged',
      title: 'Water delivered',
      body: `${user.name} logged a delivery, ${formatPaise(delivery.pricePaise)}`,
      url: '/water-delivery',
    });
    return { delivery, created: true, push };
  });
  runInBackground(c, sendPush(result.push));
  const [delivery] = await deliveryViews(db, room.id, [result.delivery]);
  return c.json({ delivery }, result.created ? 201 : 200);
});

services.post('/:roomId/water-deliveries/bulk', async (c) => {
  const { room } = await requireRoom(c, { write: true });
  const input = await parseBody(c, bulkSchema);
  const user = c.get('user');
  const count = await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    if (await findByKey(tx, room.id, `${input.idempotencyKey}:0`)) return 0;
    for (const [index, entry] of input.entries.entries()) {
      await insertDelivery(tx, room, user, entry, `${input.idempotencyKey}:${index}`);
    }
    await logActivity(tx, {
      roomId: room.id,
      userId: user.id,
      action: 'water_deliveries_bulk_recorded',
      entityType: 'water',
      details: { count: input.entries.length, entries: input.entries },
    });
    return input.entries.length;
  });
  return c.json({ success: true, count }, count > 0 ? 201 : 200);
});

services.delete('/:roomId/water-deliveries/:deliveryId', async (c) => {
  const { room } = await requireRoom(c, { write: true });
  const deliveryId = idParam(c, 'deliveryId', 'Delivery');
  const user = c.get('user');
  await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const [delivery] = await tx
      .update(schema.waterDeliveries)
      .set({ deletedAt: new Date() })
      .where(and(eq(schema.waterDeliveries.id, deliveryId), eq(schema.waterDeliveries.roomId, room.id), isNull(schema.waterDeliveries.deletedAt)))
      .returning();
    if (!delivery) throw new ApiError(404, 'Delivery not found');
    await adjustForDeletedDelivery(tx, room, user, delivery);
    await logActivity(tx, {
      roomId: room.id,
      userId: user.id,
      action: 'water_delivery_deleted',
      entityType: 'water',
      entityId: deliveryId,
      details: { deliveryDate: delivery.deliveryDate, deliveryTime: delivery.deliveryTime, pricePaise: delivery.pricePaise },
    });
  });
  return c.json({ success: true });
});

export default services;
