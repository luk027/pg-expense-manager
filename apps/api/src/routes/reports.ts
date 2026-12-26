import { and, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { schema, type Db } from '../db';
import { addMonths, currentPeriod, isValidPeriod, istToday, lastDateOf, previousPeriod, toIstDate } from '../lib/dates';
import { ApiError, type AppEnv } from '../lib/http';
import { listCategories, listMembers, nameMap, rentForPeriod, requireRoom, type Room } from '../services/room-service';
import { getMonthlySettlement, servicePrice } from '../services/settlement-service';

const reports = new Hono<AppEnv>();

/** What the room spent in a calendar month, regardless of when it is settled. */
async function monthlySpending(db: Db, room: Room, period: string) {
  const expenses = await db
    .select()
    .from(schema.expenses)
    .where(and(eq(schema.expenses.roomId, room.id), eq(schema.expenses.expensePeriod, period), isNull(schema.expenses.deletedAt)));
  const deliveries = await db
    .select()
    .from(schema.waterDeliveries)
    .where(and(eq(schema.waterDeliveries.roomId, room.id), eq(schema.waterDeliveries.expensePeriod, period), isNull(schema.waterDeliveries.deletedAt)));

  const categoryNames = new Map((await listCategories(db, room.id)).map((c) => [c.id, c.name]));
  const byCategory = new Map<string, { name: string; amountPaise: number; count: number }>();
  const addToCategory = (name: string, amountPaise: number, count: number) => {
    const entry = byCategory.get(name) ?? { name, amountPaise: 0, count: 0 };
    entry.amountPaise += amountPaise;
    entry.count += count;
    byCategory.set(name, entry);
  };

  const paid = new Map<string, number>();
  for (const e of expenses) {
    addToCategory(categoryNames.get(e.categoryId) ?? 'Other', e.amountPaise, 1);
    paid.set(e.paidByUserId, (paid.get(e.paidByUserId) ?? 0) + e.amountPaise);
  }
  const waterPaise = deliveries.reduce((sum, d) => sum + d.pricePaise, 0);
  if (deliveries.length > 0) addToCategory('Water', waterPaise, deliveries.length);

  const monthEnd = lastDateOf(period);
  const today = istToday();
  const roomExisted = toIstDate(room.createdAt) <= monthEnd && period <= currentPeriod();
  const cleaningPaise = roomExisted ? ((await servicePrice(db, room.id, 'cleaner', monthEnd < today ? monthEnd : today)) ?? 0) : 0;
  if (cleaningPaise > 0) addToCategory('Cleaning', cleaningPaise, 1);

  const spendingPaise = [...byCategory.values()].reduce((sum, c) => sum + c.amountPaise, 0);
  const names = nameMap(await listMembers(db, room.id));
  return {
    period,
    rentPaise: roomExisted ? await rentForPeriod(db, room, period) : 0,
    spendingPaise,
    waterCount: deliveries.length,
    waterPaise,
    cleaningPaise,
    expenseCount: expenses.length,
    categories: [...byCategory.values()]
      .sort((a, b) => b.amountPaise - a.amountPaise)
      .map((c) => ({ ...c, percentage: spendingPaise > 0 ? Math.round((c.amountPaise / spendingPaise) * 1000) / 10 : 0 })),
    paidBy: [...paid]
      .map(([userId, amountPaise]) => ({ userId, name: names.get(userId) ?? 'Former roommate', amountPaise }))
      .sort((a, b) => b.amountPaise - a.amountPaise),
  };
}

function periodQuery(value: string | undefined, fallback: string): string {
  const period = value || fallback;
  if (!isValidPeriod(period)) throw new ApiError(400, 'Month must be YYYY-MM');
  return period;
}

reports.get('/:roomId/reports/monthly', async (c) => {
  const { room } = await requireRoom(c);
  const period = periodQuery(c.req.query('period'), currentPeriod());
  const db = c.get('db');
  const { statement, ...settlement } = await getMonthlySettlement(db, room, period);
  return c.json({ report: { ...(await monthlySpending(db, room, period)), settlement } });
});

const change = (from: number, to: number) => ({
  differencePaise: to - from,
  // No percentage when there is nothing to compare with.
  percentage: from > 0 ? Math.round(((to - from) / from) * 1000) / 10 : null,
});

reports.get('/:roomId/reports/comparison', async (c) => {
  const { room } = await requireRoom(c);
  const comparePeriod = periodQuery(c.req.query('comparePeriod'), currentPeriod());
  const basePeriod = periodQuery(c.req.query('basePeriod'), previousPeriod(comparePeriod));
  const db = c.get('db');
  const base = await monthlySpending(db, room, basePeriod);
  const compare = await monthlySpending(db, room, comparePeriod);
  const amount = (r: typeof base, name: string) => r.categories.find((x) => x.name === name)?.amountPaise ?? 0;
  const names = [...new Set([...base.categories, ...compare.categories].map((x) => x.name))];
  return c.json({
    base,
    compare,
    spending: change(base.spendingPaise, compare.spendingPaise),
    rent: change(base.rentPaise, compare.rentPaise),
    total: change(base.rentPaise + base.spendingPaise, compare.rentPaise + compare.spendingPaise),
    categories: names
      .map((name) => ({ name, basePaise: amount(base, name), comparePaise: amount(compare, name), ...change(amount(base, name), amount(compare, name)) }))
      .sort((a, b) => Math.abs(b.differencePaise) - Math.abs(a.differencePaise)),
  });
});

/** Spending for the last six months, oldest first. */
reports.get('/:roomId/reports/overview', async (c) => {
  const { room } = await requireRoom(c);
  const db = c.get('db');
  const months = [];
  for (let back = 5; back >= 0; back--) {
    const { period, rentPaise, spendingPaise } = await monthlySpending(db, room, addMonths(currentPeriod(), -back));
    months.push({ period, rentPaise, spendingPaise });
  }
  return c.json({ months });
});

export default reports;
