import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { schema, type Db } from '../db';
import { isValidDate, istToday } from '../lib/dates';
import { ApiError, idParam, isUuid, parseBody, runInBackground, type AppEnv } from '../lib/http';
import { formatPaise } from '../lib/money';
import { logActivity } from '../services/activity-service';
import { createNotifications, sendPush } from '../services/notification-service';
import { isRentCategory, listCategories, listMembers, lockOpenRoom, nameMap, requireActiveMember, requireRoom } from '../services/room-service';
import { deriveExpensePeriod } from '../services/settlement-engine';
import { adjustForExpenseChange, settleImmediately, settlementPeriodFor, sharesForExpenses, type Expense } from '../services/settlement-service';

const date = z.string().refine(isValidDate, 'Enter a valid date');

const expenseFields = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  amountPaise: z.number().int('Amount must be in whole paise').positive('Amount must be more than ₹0').max(1_000_000_000, 'Amount is too large'),
  categoryId: z.string().uuid('Choose a category'),
  paidByUserId: z.string().uuid('Choose who paid'),
  expenseDate: date.refine((d) => d <= istToday(), "The date can't be in the future"),
  settlementPreference: z.enum(['monthly', 'immediate']),
  billingPeriodStart: date.nullable(),
  billingPeriodEnd: date.nullable(),
});

const createExpenseSchema = expenseFields.extend({
  settlementPreference: expenseFields.shape.settlementPreference.default('monthly'),
  billingPeriodStart: expenseFields.shape.billingPeriodStart.default(null),
  billingPeriodEnd: expenseFields.shape.billingPeriodEnd.default(null),
});

const categoryName = z.string().trim().min(2, 'Name must be at least 2 characters').max(50);

const expenses = new Hono<AppEnv>();

function checkBillingPeriod(start: string | null, end: string | null) {
  if (Boolean(start) !== Boolean(end)) throw new ApiError(400, 'Enter both billing dates');
  if (start && end && start > end) throw new ApiError(400, 'The billing period must end after it starts');
}

async function requireUsableCategory(db: Db, roomId: string, categoryId: string) {
  const category = (await listCategories(db, roomId)).find((c) => c.id === categoryId);
  if (!category) throw new ApiError(400, 'Choose a category from this room');
  if (category.isRent) throw new ApiError(400, "Rent is added to every settlement automatically, so it can't be an expense too");
  if (!category.isActive) throw new ApiError(400, `${category.name} is disabled`);
  return category;
}

async function toViews(db: Db, roomId: string, rows: Expense[]) {
  const names = nameMap(await listMembers(db, roomId));
  const categories = new Map((await listCategories(db, roomId)).map((c) => [c.id, c.name]));
  const shares = await sharesForExpenses(db, roomId, rows);
  return rows.map((e) => ({
    id: e.id,
    roomId: e.roomId,
    name: e.name,
    amountPaise: e.amountPaise,
    categoryId: e.categoryId,
    categoryName: categories.get(e.categoryId) ?? 'Other',
    paidByUserId: e.paidByUserId,
    paidByName: names.get(e.paidByUserId) ?? 'Former roommate',
    createdByName: names.get(e.createdByUserId) ?? 'Former roommate',
    expenseDate: e.expenseDate,
    expensePeriod: e.expensePeriod,
    settlementPeriod: e.settlementPeriod,
    billingPeriodStart: e.billingPeriodStart,
    billingPeriodEnd: e.billingPeriodEnd,
    settlementPreference: e.settlementPreference,
    settlementId: e.settlementId,
    isSettled: e.settlementId !== null,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
    shares: shares.get(e.id) ?? [],
  }));
}

expenses.get('/:roomId/expenses', async (c) => {
  const { room } = await requireRoom(c);
  const db = c.get('db');
  const { period, categoryId } = c.req.query();
  if (categoryId && !isUuid(categoryId)) throw new ApiError(400, 'Unknown category');
  const page = Math.max(1, Number(c.req.query('page')) || 1);
  const limit = Math.min(500, Math.max(1, Number(c.req.query('limit')) || 100));

  const where = and(
    eq(schema.expenses.roomId, room.id),
    isNull(schema.expenses.deletedAt),
    period ? eq(schema.expenses.expensePeriod, period) : undefined,
    categoryId ? eq(schema.expenses.categoryId, categoryId) : undefined
  );
  const [totals] = await db
    .select({ count: sql<string>`count(*)`, sum: sql<string>`coalesce(sum(${schema.expenses.amountPaise}), 0)` })
    .from(schema.expenses)
    .where(where);
  const rows = await db
    .select()
    .from(schema.expenses)
    .where(where)
    .orderBy(desc(schema.expenses.expenseDate), desc(schema.expenses.createdAt))
    .limit(limit)
    .offset((page - 1) * limit);

  return c.json({
    expenses: await toViews(db, room.id, rows),
    totalCount: Number(totals.count),
    totalAmountPaise: Number(totals.sum),
    page,
    limit,
  });
});

async function findExpense(db: Db, roomId: string, expenseId: string): Promise<Expense> {
  const [expense] = await db
    .select()
    .from(schema.expenses)
    .where(and(eq(schema.expenses.id, expenseId), eq(schema.expenses.roomId, roomId), isNull(schema.expenses.deletedAt)));
  if (!expense) throw new ApiError(404, 'Expense not found');
  return expense;
}

expenses.get('/:roomId/expenses/:expenseId', async (c) => {
  const { room } = await requireRoom(c);
  const expense = await findExpense(c.get('db'), room.id, idParam(c, 'expenseId', 'Expense'));
  const [view] = await toViews(c.get('db'), room.id, [expense]);
  return c.json({ expense: view });
});

expenses.post('/:roomId/expenses', async (c) => {
  const { room } = await requireRoom(c, { write: true });
  const input = await parseBody(c, createExpenseSchema);
  checkBillingPeriod(input.billingPeriodStart, input.billingPeriodEnd);
  const user = c.get('user');
  const db = c.get('db');

  const { expense, push } = await db.transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    await requireUsableCategory(tx, room.id, input.categoryId);
    const payer = await requireActiveMember(tx, room.id, input.paidByUserId, 'The person who paid must live in the room');
    const expensePeriod = deriveExpensePeriod(input.expenseDate, input.billingPeriodEnd);
    const isMonthly = input.settlementPreference === 'monthly';

    const [created] = await tx
      .insert(schema.expenses)
      .values({
        ...input,
        roomId: room.id,
        expensePeriod,
        settlementPeriod: isMonthly ? await settlementPeriodFor(tx, room, expensePeriod) : null,
        createdByUserId: user.id,
      })
      .returning();
    if (!isMonthly) await settleImmediately(tx, room, created, user);

    await logActivity(tx, {
      roomId: room.id,
      userId: user.id,
      action: 'expense_created',
      entityType: 'expense',
      entityId: created.id,
      details: { expenseId: created.id, expenseName: created.name, amountPaise: created.amountPaise, paidBy: payer.name },
    });
    const messages = await createNotifications(tx, room, user, {
      event: 'expense_created',
      title: 'New expense',
      body: `${user.name} added ${created.name}, ${formatPaise(created.amountPaise)}`,
      url: `/expense-detail?id=${created.id}`,
    });
    return { expense: await findExpense(tx, room.id, created.id), push: messages };
  });
  runInBackground(c, sendPush(push));
  const [view] = await toViews(db, room.id, [expense]);
  return c.json({ expense: view }, 201);
});

expenses.patch('/:roomId/expenses/:expenseId', async (c) => {
  const { room } = await requireRoom(c, { write: true });
  const expenseId = idParam(c, 'expenseId', 'Expense');
  const updates = await parseBody(c, expenseFields.partial());
  const user = c.get('user');
  const db = c.get('db');

  const { expense, push } = await db.transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const before = await findExpense(tx, room.id, expenseId);
    const next = { ...before, ...updates };
    checkBillingPeriod(next.billingPeriodStart, next.billingPeriodEnd);
    if (next.categoryId !== before.categoryId) await requireUsableCategory(tx, room.id, next.categoryId);
    if (next.paidByUserId !== before.paidByUserId) {
      await requireActiveMember(tx, room.id, next.paidByUserId, 'The person who paid must live in the room');
    }
    if (before.settlementId && next.settlementPreference !== before.settlementPreference) {
      throw new ApiError(400, "This expense is already settled, so how it's settled can't change");
    }

    const expensePeriod = deriveExpensePeriod(next.expenseDate, next.billingPeriodEnd);
    const becomesImmediate = !before.settlementId && next.settlementPreference === 'immediate';
    const settlementPeriod =
      before.settlementId || (expensePeriod === before.expensePeriod && before.settlementPeriod)
        ? before.settlementPeriod
        : await settlementPeriodFor(tx, room, expensePeriod);

    const [after] = await tx
      .update(schema.expenses)
      .set({ ...updates, expensePeriod, settlementPeriod, updatedAt: new Date() })
      .where(eq(schema.expenses.id, expenseId))
      .returning();
    if (becomesImmediate) await settleImmediately(tx, room, after, user);
    else await adjustForExpenseChange(tx, room, user, before, after);

    await logActivity(tx, {
      roomId: room.id,
      userId: user.id,
      action: 'expense_updated',
      entityType: 'expense',
      entityId: expenseId,
      details: {
        expenseId,
        expenseName: after.name,
        changes: await describeChanges(tx, room.id, before, after),
        previousValues: pickLogged(before),
        updatedValues: pickLogged(after),
      },
    });
    const messages = await createNotifications(tx, room, user, {
      event: 'expense_updated',
      title: 'Expense edited',
      body: `${user.name} edited ${after.name}, ${formatPaise(after.amountPaise)}`,
      url: `/expense-detail?id=${expenseId}`,
    });
    return { expense: await findExpense(tx, room.id, expenseId), push: messages };
  });
  runInBackground(c, sendPush(push));
  const [view] = await toViews(db, room.id, [expense]);
  return c.json({ expense: view });
});

const pickLogged = (e: Expense) => ({
  name: e.name,
  amountPaise: e.amountPaise,
  categoryId: e.categoryId,
  paidByUserId: e.paidByUserId,
  expenseDate: e.expenseDate,
  settlementPreference: e.settlementPreference,
  billingPeriodStart: e.billingPeriodStart,
  billingPeriodEnd: e.billingPeriodEnd,
});

async function describeChanges(tx: Db, roomId: string, before: Expense, after: Expense): Promise<string[]> {
  const changes: string[] = [];
  if (before.name !== after.name) changes.push(`Name was ${before.name}`);
  if (before.amountPaise !== after.amountPaise) changes.push(`${formatPaise(before.amountPaise)} to ${formatPaise(after.amountPaise)}`);
  if (before.expenseDate !== after.expenseDate) changes.push(`Date ${before.expenseDate} to ${after.expenseDate}`);
  if (before.paidByUserId !== after.paidByUserId) {
    const names = nameMap(await listMembers(tx, roomId));
    changes.push(`Paid by ${names.get(before.paidByUserId)} to ${names.get(after.paidByUserId)}`);
  }
  if (before.categoryId !== after.categoryId) {
    const names = new Map((await listCategories(tx, roomId)).map((c) => [c.id, c.name]));
    changes.push(`${names.get(before.categoryId)} to ${names.get(after.categoryId)}`);
  }
  return changes;
}

expenses.delete('/:roomId/expenses/:expenseId', async (c) => {
  const { room } = await requireRoom(c, { write: true });
  const expenseId = idParam(c, 'expenseId', 'Expense');
  const user = c.get('user');
  const push = await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const expense = await findExpense(tx, room.id, expenseId);
    await tx.update(schema.expenses).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(schema.expenses.id, expenseId));
    await adjustForExpenseChange(tx, room, user, expense, null);
    await logActivity(tx, {
      roomId: room.id,
      userId: user.id,
      action: 'expense_deleted',
      entityType: 'expense',
      entityId: expenseId,
      details: { expenseName: expense.name, amountPaise: expense.amountPaise },
    });
    return createNotifications(tx, room, user, {
      event: 'expense_deleted',
      title: 'Expense deleted',
      body: `${user.name} deleted ${expense.name}, ${formatPaise(expense.amountPaise)}`,
      url: '/expenses',
    });
  });
  runInBackground(c, sendPush(push));
  return c.json({ success: true });
});

// ---------------- Categories ----------------

expenses.get('/:roomId/categories', async (c) => {
  const { room } = await requireRoom(c);
  return c.json({ categories: await listCategories(c.get('db'), room.id) });
});

async function requireFreeName(db: Db, roomId: string, name: string, exceptId?: string) {
  const taken = (await listCategories(db, roomId)).some((c) => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase());
  if (taken) throw new ApiError(409, 'A category with this name already exists');
}

async function findEditableCategory(db: Db, roomId: string, categoryId: string) {
  const category = (await listCategories(db, roomId)).find((c) => c.id === categoryId);
  if (!category) throw new ApiError(404, 'Category not found');
  if (isRentCategory(category)) throw new ApiError(400, "The Rent category can't be changed");
  return category;
}

expenses.post('/:roomId/categories', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'add categories' });
  const { name } = await parseBody(c, z.object({ name: categoryName }));
  const category = await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    await requireFreeName(tx, room.id, name);
    const [created] = await tx.insert(schema.roomCategories).values({ roomId: room.id, name }).returning();
    await logActivity(tx, { roomId: room.id, userId: c.get('user').id, action: 'category_created', entityType: 'room', entityId: created.id, details: { categoryName: name } });
    return created;
  });
  return c.json({ category: { ...category, isRent: false } }, 201);
});

expenses.patch('/:roomId/categories/:categoryId', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'change categories' });
  const categoryId = idParam(c, 'categoryId', 'Category');
  const updates = await parseBody(c, z.object({ name: categoryName, isActive: z.boolean() }).partial());
  const category = await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    await findEditableCategory(tx, room.id, categoryId);
    if (updates.name) await requireFreeName(tx, room.id, updates.name, categoryId);
    const [updated] = await tx.update(schema.roomCategories).set({ ...updates, updatedAt: new Date() }).where(eq(schema.roomCategories.id, categoryId)).returning();
    await logActivity(tx, {
      roomId: room.id,
      userId: c.get('user').id,
      action: 'category_updated',
      entityType: 'room',
      entityId: categoryId,
      details: { categoryName: updated.name, isActive: updated.isActive },
    });
    return updated;
  });
  return c.json({ category: { ...category, isRent: false } });
});

/** Deletes an unused custom category. Used and default categories are only disabled. */
expenses.delete('/:roomId/categories/:categoryId', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'delete categories' });
  const categoryId = idParam(c, 'categoryId', 'Category');
  const action = await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const category = await findEditableCategory(tx, room.id, categoryId);
    // Deleted expenses still reference the category, so they count as usage too.
    const [used] = await tx.select({ id: schema.expenses.id }).from(schema.expenses).where(eq(schema.expenses.categoryId, categoryId)).limit(1);
    const disableOnly = Boolean(used) || category.isDefault;
    if (disableOnly) await tx.update(schema.roomCategories).set({ isActive: false, updatedAt: new Date() }).where(eq(schema.roomCategories.id, categoryId));
    else await tx.delete(schema.roomCategories).where(eq(schema.roomCategories.id, categoryId));
    await logActivity(tx, {
      roomId: room.id,
      userId: c.get('user').id,
      action: disableOnly ? 'category_disabled' : 'category_deleted',
      entityType: 'room',
      details: { categoryName: category.name },
    });
    return disableOnly ? 'disabled' : 'deleted';
  });
  return c.json({ success: true, action });
});

export default expenses;
