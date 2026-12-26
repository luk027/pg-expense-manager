import { and, asc, desc, eq, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { schema, type Db } from '../db';
import { currentPeriod, lastDateOf, nextPeriod, periodLabel, previousPeriod, toIstDate } from '../lib/dates';
import { ApiError, type AuthUser } from '../lib/http';
import { logActivity } from './activity-service';
import { listMembers, nameMap, rentForPeriod, toSettlementMembers, type Room } from './room-service';
import {
  calculateEqualPaiseShares,
  calculateSettlement,
  expenseMemberIds,
  type MemberShare,
  type ServiceChargeInput,
  type SettlementStatement,
} from './settlement-engine';

export type Expense = typeof schema.expenses.$inferSelect;
export type Settlement = typeof schema.settlements.$inferSelect;
type ShareRow = typeof schema.settlementMemberShares.$inferSelect;

// -------------------------------------------------------------
// Which settlement does an item belong to?
// -------------------------------------------------------------

/** The first month at or after `from` that has not been finalized. */
export async function firstOpenPeriod(db: Db, room: Room, from: string): Promise<string> {
  const rows = await db
    .select({ period: schema.settlements.period })
    .from(schema.settlements)
    .where(and(eq(schema.settlements.roomId, room.id), eq(schema.settlements.type, 'monthly'), eq(schema.settlements.status, 'finalized')));
  const finalized = new Set(rows.map((r) => r.period));

  const roomStart = toIstDate(room.createdAt).slice(0, 7);
  let period = from < roomStart ? roomStart : from;
  while (finalized.has(period)) period = nextPeriod(period);
  return period;
}

/** Costs of a month are settled the month after, or later if that settlement is already final. */
export const settlementPeriodFor = (db: Db, room: Room, expensePeriod: string) =>
  firstOpenPeriod(db, room, nextPeriod(expensePeriod));

// -------------------------------------------------------------
// Service prices
// -------------------------------------------------------------

/** The price in force on a date, or null if the admin has not set one. */
export async function servicePrice(db: Db, roomId: string, serviceType: 'water' | 'cleaner', date: string): Promise<number | null> {
  const [row] = await db
    .select({ pricePaise: schema.serviceConfigs.pricePaise })
    .from(schema.serviceConfigs)
    .where(
      and(
        eq(schema.serviceConfigs.roomId, roomId),
        eq(schema.serviceConfigs.serviceType, serviceType),
        lte(schema.serviceConfigs.effectiveFrom, date)
      )
    )
    .orderBy(desc(schema.serviceConfigs.effectiveFrom), desc(schema.serviceConfigs.createdAt))
    .limit(1);
  return row?.pricePaise ?? null;
}

// -------------------------------------------------------------
// Building a statement
// -------------------------------------------------------------

interface BuiltSettlement {
  statement: SettlementStatement;
  expenseIds: string[];
  deliveryIds: string[];
  adjustmentIds: string[];
  carriedShareIds: string[];
}

async function buildMonthlySettlement(db: Db, room: Room, period: string): Promise<BuiltSettlement> {
  const members = toSettlementMembers(await listMembers(db, room.id));

  const expenses = await db
    .select()
    .from(schema.expenses)
    .where(
      and(
        eq(schema.expenses.roomId, room.id),
        eq(schema.expenses.settlementPeriod, period),
        eq(schema.expenses.settlementPreference, 'monthly'),
        isNull(schema.expenses.settlementId),
        isNull(schema.expenses.deletedAt)
      )
    )
    .orderBy(asc(schema.expenses.expenseDate), asc(schema.expenses.createdAt));

  const deliveries = await db
    .select()
    .from(schema.waterDeliveries)
    .where(
      and(
        eq(schema.waterDeliveries.roomId, room.id),
        eq(schema.waterDeliveries.settlementPeriod, period),
        isNull(schema.waterDeliveries.settlementId),
        isNull(schema.waterDeliveries.deletedAt)
      )
    );

  // One water line per month, since late entries can bring in an older month.
  const serviceCharges: ServiceChargeInput[] = [];
  for (const month of [...new Set(deliveries.map((d) => d.expensePeriod))].sort()) {
    const inMonth = deliveries.filter((d) => d.expensePeriod === month);
    serviceCharges.push({
      id: `water-${month}`,
      name: `Water, ${inMonth.length} ${inMonth.length === 1 ? 'delivery' : 'deliveries'}`,
      amountPaise: inMonth.reduce((sum, d) => sum + d.pricePaise, 0),
      expensePeriod: month,
    });
  }

  const cleaningMonth = previousPeriod(period);
  const roomExisted = members.some((m) => m.joinedAt <= lastDateOf(cleaningMonth));
  const cleaningPrice = roomExisted ? await servicePrice(db, room.id, 'cleaner', lastDateOf(cleaningMonth)) : null;
  if (cleaningPrice) {
    serviceCharges.push({ id: `cleaning-${cleaningMonth}`, name: 'Cleaning', amountPaise: cleaningPrice, expensePeriod: cleaningMonth });
  }

  const adjustments = await db
    .select()
    .from(schema.settlementAdjustments)
    .where(
      and(
        eq(schema.settlementAdjustments.roomId, room.id),
        eq(schema.settlementAdjustments.settlementPeriod, period),
        isNull(schema.settlementAdjustments.settlementId)
      )
    )
    .orderBy(asc(schema.settlementAdjustments.createdAt));

  const carried = (await listOpenShares(db, room.id)).filter(
    (s) => !s.pendingPaymentId && (s.type === 'monthly' ? s.period < period : s.period <= period)
  );

  const statement = calculateSettlement({
    roomId: room.id,
    period,
    monthlyRentPaise: await rentForPeriod(db, room, period),
    members,
    expenses,
    serviceCharges,
    carriedForwardItems: carried.map((s) => ({
      id: s.shareId,
      description: s.remainingPaise > 0 ? `Unpaid: ${s.title}` : `Credit: ${s.title}`,
      amountPaise: s.remainingPaise,
      userId: s.userId,
      originalPeriod: s.period,
    })),
    postFinalizationAdjustments: adjustments.map((a) => ({
      id: a.id,
      description: a.description,
      amountPaise: a.amountPaise,
      userId: a.userId,
      originalPeriod: a.originalPeriod,
    })),
  });

  return {
    statement,
    expenseIds: expenses.map((e) => e.id),
    deliveryIds: deliveries.map((d) => d.id),
    adjustmentIds: adjustments.map((a) => a.id),
    carriedShareIds: carried.map((s) => s.shareId),
  };
}

// -------------------------------------------------------------
// Balances
// -------------------------------------------------------------

export interface OpenShare {
  shareId: string;
  settlementId: string;
  type: 'monthly' | 'immediate';
  period: string;
  title: string;
  userId: string;
  remainingPaise: number; // positive = owes, negative = credit
  pendingPaymentId: string | null;
}

/** Every finalized balance that is not yet paid and has not moved to a later settlement. */
export async function listOpenShares(db: Db, roomId: string): Promise<OpenShare[]> {
  const share = schema.settlementMemberShares;
  const rows = await db
    .select({ share, settlement: schema.settlements, expenseName: schema.expenses.name, pendingPaymentId: schema.payments.id })
    .from(share)
    .innerJoin(schema.settlements, eq(schema.settlements.id, share.settlementId))
    .leftJoin(schema.expenses, eq(schema.expenses.id, schema.settlements.expenseId))
    .leftJoin(
      schema.payments,
      and(
        eq(schema.payments.settlementId, share.settlementId),
        eq(schema.payments.payerUserId, share.userId),
        eq(schema.payments.status, 'sent')
      )
    )
    .where(
      and(
        eq(schema.settlements.roomId, roomId),
        eq(schema.settlements.status, 'finalized'),
        isNull(share.carriedToSettlementId),
        ne(share.amountOwedPaise, share.amountPaidPaise)
      )
    )
    .orderBy(asc(schema.settlements.period), asc(schema.settlements.finalizedAt));

  return rows.map((r) => ({
    shareId: r.share.id,
    settlementId: r.settlement.id,
    type: r.settlement.type,
    period: r.settlement.period,
    title: r.settlement.type === 'monthly' ? `${periodLabel(r.settlement.period)} settlement` : (r.expenseName ?? 'Expense'),
    userId: r.share.userId,
    remainingPaise: r.share.amountOwedPaise - r.share.amountPaidPaise,
    pendingPaymentId: r.pendingPaymentId,
  }));
}

// -------------------------------------------------------------
// Reading settlements
// -------------------------------------------------------------

export type ShareStatus = 'estimate' | 'due' | 'awaiting' | 'paid' | 'settled' | 'credit' | 'carried';

function settlementSummary(s: Settlement, finalizedByName: string | null, title: string) {
  return {
    id: s.id as string | null,
    roomId: s.roomId,
    type: s.type,
    title,
    period: s.period,
    status: s.status,
    finalizedAt: s.finalizedAt?.toISOString() ?? null,
    finalizedByName,
    expenseId: s.expenseId,
    totalRentPaise: s.totalRentPaise,
    totalExpensesPaise: s.totalExpensesPaise,
    totalServicesPaise: s.totalServicesPaise,
    totalCarriedForwardPaise: s.totalCarriedForwardPaise,
    totalAdjustmentsPaise: s.totalAdjustmentsPaise,
    grandTotalPaise: s.totalRentPaise + s.totalExpensesPaise + s.totalCarriedForwardPaise + s.totalAdjustmentsPaise,
  };
}

export type SettlementSummary = ReturnType<typeof settlementSummary>;

function draftSummary(statement: SettlementStatement): SettlementSummary {
  return {
    id: null,
    roomId: statement.roomId,
    type: 'monthly',
    title: `${periodLabel(statement.period)} settlement`,
    period: statement.period,
    status: 'draft',
    finalizedAt: null,
    finalizedByName: null,
    expenseId: null,
    totalRentPaise: statement.totalRentPaise,
    totalExpensesPaise: statement.totalExpensesPaise,
    totalServicesPaise: statement.totalServicesPaise,
    totalCarriedForwardPaise: statement.totalCarriedForwardPaise,
    totalAdjustmentsPaise: statement.totalAdjustmentsPaise,
    grandTotalPaise: statement.grandTotalPaise,
  };
}

/** Everything the app shows for one month: totals, each person's share, and collection progress. */
export async function getMonthlySettlement(db: Db, room: Room, period: string) {
  const [stored] = await db
    .select({ settlement: schema.settlements, finalizedByName: schema.users.name })
    .from(schema.settlements)
    .leftJoin(schema.users, eq(schema.users.id, schema.settlements.finalizedByUserId))
    .where(and(eq(schema.settlements.roomId, room.id), eq(schema.settlements.type, 'monthly'), eq(schema.settlements.period, period)));

  if (stored) return finalizedView(db, room, stored.settlement, stored.finalizedByName);

  const { statement } = await buildMonthlySettlement(db, room, period);
  return {
    settlement: draftSummary(statement),
    isFinalized: false,
    canFinalize: room.status === 'active' && period <= currentPeriod() && statement.memberCount > 0,
    memberShares: statement.memberStatements.map((m) => ({
      userId: m.userId,
      userName: m.name,
      rentSharePaise: m.rentSharePaise,
      expenseSharePaise: m.expenseSharePaise,
      carriedForwardPaise: m.carriedForwardPaise,
      adjustmentPaise: m.adjustmentPaise,
      totalSharePaise: m.totalSharePaise,
      expensePaidPaise: m.expensePaidPaise,
      amountOwedPaise: m.netAmountOwedPaise,
      amountPaidPaise: 0,
      remainingPaise: m.netAmountOwedPaise,
      status: 'estimate' as ShareStatus,
    })),
    statement,
    collection: { duePaise: 0, collectedPaise: 0, pendingPaise: 0 },
    landlord: await landlordSummary(db, room, period),
  };
}

export async function getSettlementById(db: Db, room: Room, settlementId: string) {
  const [row] = await db
    .select({ settlement: schema.settlements, finalizedByName: schema.users.name })
    .from(schema.settlements)
    .leftJoin(schema.users, eq(schema.users.id, schema.settlements.finalizedByUserId))
    .where(and(eq(schema.settlements.roomId, room.id), eq(schema.settlements.id, settlementId)));
  if (!row) throw new ApiError(404, 'Settlement not found');
  return finalizedView(db, room, row.settlement, row.finalizedByName);
}

async function finalizedView(db: Db, room: Room, settlement: Settlement, finalizedByName: string | null) {
  const statement = settlement.statement as SettlementStatement;
  const shares = await db
    .select({ share: schema.settlementMemberShares, userName: schema.users.name })
    .from(schema.settlementMemberShares)
    .innerJoin(schema.users, eq(schema.users.id, schema.settlementMemberShares.userId))
    .where(eq(schema.settlementMemberShares.settlementId, settlement.id))
    .orderBy(asc(schema.users.name));
  const pending = await db
    .select({ userId: schema.payments.payerUserId })
    .from(schema.payments)
    .where(and(eq(schema.payments.settlementId, settlement.id), eq(schema.payments.status, 'sent')));
  const pendingUserIds = new Set(pending.map((p) => p.userId));

  const memberShares = shares.map(({ share, userName }) => ({
    userId: share.userId,
    userName,
    rentSharePaise: share.rentSharePaise,
    expenseSharePaise: share.expenseSharePaise,
    carriedForwardPaise: share.carriedForwardPaise,
    adjustmentPaise: share.adjustmentPaise,
    totalSharePaise: share.totalSharePaise,
    expensePaidPaise: share.expensePaidPaise,
    amountOwedPaise: share.amountOwedPaise,
    amountPaidPaise: share.amountPaidPaise,
    remainingPaise: share.carriedToSettlementId ? 0 : share.amountOwedPaise - share.amountPaidPaise,
    status: shareStatus(share, pendingUserIds.has(share.userId)),
  }));

  const title =
    settlement.type === 'monthly' ? `${periodLabel(settlement.period)} settlement` : (statement.lineItems[0]?.name ?? 'Expense');

  return {
    settlement: settlementSummary(settlement, finalizedByName, title),
    isFinalized: true,
    canFinalize: false,
    memberShares,
    statement,
    collection: {
      duePaise: memberShares.reduce((sum, s) => sum + Math.max(s.amountOwedPaise, 0), 0),
      collectedPaise: memberShares.reduce((sum, s) => sum + Math.max(s.amountPaidPaise, 0), 0),
      pendingPaise: memberShares.reduce((sum, s) => sum + Math.max(s.remainingPaise, 0), 0),
    },
    landlord: await landlordSummary(db, room, settlement.period),
  };
}

function shareStatus(share: ShareRow, hasPendingPayment: boolean): ShareStatus {
  const remaining = share.amountOwedPaise - share.amountPaidPaise;
  if (share.carriedToSettlementId) return 'carried';
  if (hasPendingPayment) return 'awaiting';
  if (remaining > 0) return 'due';
  if (remaining < 0) return 'credit';
  return share.amountOwedPaise > 0 ? 'paid' : 'settled';
}

export async function landlordSummary(db: Db, room: Room, period: string) {
  const [row] = await db
    .select({ paid: sql<string>`coalesce(sum(${schema.landlordPayments.amountPaise}), 0)` })
    .from(schema.landlordPayments)
    .where(and(eq(schema.landlordPayments.roomId, room.id), eq(schema.landlordPayments.period, period)));
  const rentPaise = await rentForPeriod(db, room, period);
  const paidPaise = Number(row.paid);
  return { rentPaise, paidPaise, remainingPaise: Math.max(0, rentPaise - paidPaise) };
}

/** Finalized settlements plus a draft for this month and for any older month still open. */
export async function listSettlements(db: Db, room: Room): Promise<SettlementSummary[]> {
  const rows = await db
    .select({ settlement: schema.settlements, finalizedByName: schema.users.name, expense: schema.expenses })
    .from(schema.settlements)
    .leftJoin(schema.users, eq(schema.users.id, schema.settlements.finalizedByUserId))
    .leftJoin(schema.expenses, eq(schema.expenses.id, schema.settlements.expenseId))
    .where(eq(schema.settlements.roomId, room.id));

  const list = rows
    .filter((r) => !(r.settlement.type === 'immediate' && r.expense?.deletedAt))
    .map((r) =>
      settlementSummary(
        r.settlement,
        r.finalizedByName,
        r.settlement.type === 'monthly' ? `${periodLabel(r.settlement.period)} settlement` : (r.expense?.name ?? 'Expense')
      )
    );

  if (room.status === 'active') {
    const finalized = new Set(list.filter((s) => s.type === 'monthly').map((s) => s.period));
    const thisMonth = currentPeriod();
    for (let p = toIstDate(room.createdAt).slice(0, 7); p <= thisMonth; p = nextPeriod(p)) {
      if (finalized.has(p)) continue;
      const { statement } = await buildMonthlySettlement(db, room, p);
      if (statement.memberCount > 0) list.push(draftSummary(statement));
    }
  }

  return list.sort((a, b) => b.period.localeCompare(a.period) || a.type.localeCompare(b.type));
}

// -------------------------------------------------------------
// Finalizing
// -------------------------------------------------------------

/** Call inside a transaction that holds the room lock. */
export async function finalizeMonth(tx: Db, room: Room, period: string, user: AuthUser): Promise<Settlement> {
  if (period > currentPeriod()) {
    throw new ApiError(400, `${periodLabel(period)} can't be finalized before it starts`);
  }
  const [existing] = await tx
    .select({ id: schema.settlements.id })
    .from(schema.settlements)
    .where(and(eq(schema.settlements.roomId, room.id), eq(schema.settlements.type, 'monthly'), eq(schema.settlements.period, period)));
  if (existing) throw new ApiError(409, `${periodLabel(period)} is already finalized`);

  const built = await buildMonthlySettlement(tx, room, period);
  if (built.statement.memberCount === 0) throw new ApiError(400, 'There is nothing to settle for this month');

  const settlement = await saveSettlement(tx, { type: 'monthly', statement: built.statement, userId: user.id });

  if (built.expenseIds.length > 0) {
    await tx.update(schema.expenses).set({ settlementId: settlement.id }).where(inArray(schema.expenses.id, built.expenseIds));
    for (const item of built.statement.lineItems) {
      if (item.type === 'expense') await saveExpenseShares(tx, item.id, item.memberShares);
    }
  }
  if (built.deliveryIds.length > 0) {
    await tx.update(schema.waterDeliveries).set({ settlementId: settlement.id }).where(inArray(schema.waterDeliveries.id, built.deliveryIds));
  }
  if (built.adjustmentIds.length > 0) {
    await tx.update(schema.settlementAdjustments).set({ settlementId: settlement.id }).where(inArray(schema.settlementAdjustments.id, built.adjustmentIds));
  }
  if (built.carriedShareIds.length > 0) {
    await tx
      .update(schema.settlementMemberShares)
      .set({ carriedToSettlementId: settlement.id, updatedAt: new Date() })
      .where(inArray(schema.settlementMemberShares.id, built.carriedShareIds));
  }

  await logActivity(tx, {
    roomId: room.id,
    userId: user.id,
    action: 'settlement_finalized',
    entityType: 'settlement',
    entityId: settlement.id,
    details: { period, grandTotalPaise: built.statement.grandTotalPaise },
  });
  return settlement;
}

async function saveSettlement(
  tx: Db,
  input: { type: 'monthly' | 'immediate'; statement: SettlementStatement; userId: string; expenseId?: string }
): Promise<Settlement> {
  const { statement } = input;
  const [settlement] = await tx
    .insert(schema.settlements)
    .values({
      roomId: statement.roomId,
      type: input.type,
      period: statement.period,
      expenseId: input.expenseId,
      status: 'finalized',
      finalizedByUserId: input.userId,
      finalizedAt: new Date(),
      ...statementTotals(statement),
    })
    .returning();
  await saveMemberShares(tx, settlement.id, statement);
  return settlement;
}

function statementTotals(statement: SettlementStatement) {
  return {
    totalRentPaise: statement.totalRentPaise,
    totalExpensesPaise: statement.totalExpensesPaise,
    totalServicesPaise: statement.totalServicesPaise,
    totalCarriedForwardPaise: statement.totalCarriedForwardPaise,
    totalAdjustmentsPaise: statement.totalAdjustmentsPaise,
    statement,
  };
}

async function saveMemberShares(tx: Db, settlementId: string, statement: SettlementStatement) {
  if (statement.memberStatements.length === 0) return;
  await tx.insert(schema.settlementMemberShares).values(
    statement.memberStatements.map((m) => ({
      settlementId,
      userId: m.userId,
      rentSharePaise: m.rentSharePaise,
      expenseSharePaise: m.expenseSharePaise,
      carriedForwardPaise: m.carriedForwardPaise,
      adjustmentPaise: m.adjustmentPaise,
      expensePaidPaise: m.expensePaidPaise,
      totalSharePaise: m.totalSharePaise,
      amountOwedPaise: m.netAmountOwedPaise,
    }))
  );
}

async function saveExpenseShares(tx: Db, expenseId: string, shares: MemberShare[]) {
  await tx.delete(schema.expenseShares).where(eq(schema.expenseShares.expenseId, expenseId));
  if (shares.length > 0) await tx.insert(schema.expenseShares).values(shares.map((s) => ({ expenseId, ...s })));
}

// -------------------------------------------------------------
// "Settle immediately" expenses
// -------------------------------------------------------------

function singleExpenseStatement(room: Room, members: ReturnType<typeof toSettlementMembers>, expense: Expense, shares: MemberShare[]) {
  return calculateSettlement({
    roomId: room.id,
    period: expense.expensePeriod,
    monthlyRentPaise: 0,
    members,
    expenses: [{ ...expense, settlementPreference: 'monthly', settlementPeriod: expense.expensePeriod, shares }],
  });
}

/** Creates a settlement for one expense, split among the current roommates. */
export async function settleImmediately(tx: Db, room: Room, expense: Expense, user: AuthUser): Promise<Settlement> {
  const members = toSettlementMembers(await listMembers(tx, room.id));
  const activeIds = [...new Set(members.filter((m) => m.status === 'active').map((m) => m.userId))];
  const shares = calculateEqualPaiseShares(expense.amountPaise, activeIds);
  const statement = withoutRentOnlyMembers(singleExpenseStatement(room, members, expense, shares), shares, expense.paidByUserId);

  const settlement = await saveSettlement(tx, { type: 'immediate', statement, userId: user.id, expenseId: expense.id });
  await saveExpenseShares(tx, expense.id, shares);
  await tx.update(schema.expenses).set({ settlementId: settlement.id, settlementPeriod: null }).where(eq(schema.expenses.id, expense.id));
  return settlement;
}

/** A one-expense statement lists only the people in that expense. */
function withoutRentOnlyMembers(statement: SettlementStatement, shares: MemberShare[], payerId: string): SettlementStatement {
  const ids = new Set([...shares.map((s) => s.userId), payerId]);
  const memberStatements = statement.memberStatements.filter((m) => ids.has(m.userId));
  return { ...statement, memberStatements, memberCount: memberStatements.length };
}

// -------------------------------------------------------------
// Changing something that is already settled
// -------------------------------------------------------------

/**
 * Keeps balances right after a settled expense is edited (`after`) or deleted (null).
 * An immediate settlement nobody has paid yet is simply recalculated. Anything else is left
 * as finalized, and the difference is added to the next open monthly settlement.
 */
export async function adjustForExpenseChange(tx: Db, room: Room, user: AuthUser, before: Expense, after: Expense | null): Promise<void> {
  if (!before.settlementId) return;
  const [settlement] = await tx.select().from(schema.settlements).where(eq(schema.settlements.id, before.settlementId));

  const oldShares: MemberShare[] = await tx
    .select({ userId: schema.expenseShares.userId, sharePaise: schema.expenseShares.sharePaise })
    .from(schema.expenseShares)
    .where(eq(schema.expenseShares.expenseId, before.id));
  // The same people keep sharing it, even if the room's members have changed since.
  const newShares = after ? calculateEqualPaiseShares(after.amountPaise, oldShares.map((s) => s.userId)) : [];

  if (settlement.type === 'immediate' && (await isUntouched(tx, settlement.id))) {
    await tx.delete(schema.settlementMemberShares).where(eq(schema.settlementMemberShares.settlementId, settlement.id));
    if (after) {
      const members = toSettlementMembers(await listMembers(tx, room.id));
      const statement = withoutRentOnlyMembers(singleExpenseStatement(room, members, after, newShares), newShares, after.paidByUserId);
      await tx
        .update(schema.settlements)
        .set({ ...statementTotals(statement), period: after.expensePeriod, updatedAt: new Date() })
        .where(eq(schema.settlements.id, settlement.id));
      await saveMemberShares(tx, settlement.id, statement);
    }
  } else {
    const change = new Map<string, number>();
    const add = (userId: string, paise: number) => change.set(userId, (change.get(userId) ?? 0) + paise);
    newShares.forEach((s) => add(s.userId, s.sharePaise));
    oldShares.forEach((s) => add(s.userId, -s.sharePaise));
    if (after) add(after.paidByUserId, -after.amountPaise);
    add(before.paidByUserId, before.amountPaise);

    await saveAdjustments(tx, room, user, settlement, change, `${after?.name ?? before.name} ${after ? 'edited' : 'deleted'} after settlement`);
  }
  await saveExpenseShares(tx, before.id, newShares);
}

/** Refunds a settled water delivery that was deleted. */
export async function adjustForDeletedDelivery(tx: Db, room: Room, user: AuthUser, delivery: typeof schema.waterDeliveries.$inferSelect) {
  if (!delivery.settlementId) return;
  const [settlement] = await tx.select().from(schema.settlements).where(eq(schema.settlements.id, delivery.settlementId));
  const members = toSettlementMembers(await listMembers(tx, room.id));
  const refund = calculateEqualPaiseShares(delivery.pricePaise, expenseMemberIds(members, delivery.expensePeriod));
  const change = new Map(refund.map((s) => [s.userId, -s.sharePaise]));
  await saveAdjustments(tx, room, user, settlement, change, `Water delivery on ${delivery.deliveryDate} removed after settlement`);
}

async function isUntouched(tx: Db, settlementId: string): Promise<boolean> {
  const [payment] = await tx
    .select({ id: schema.payments.id })
    .from(schema.payments)
    .where(and(eq(schema.payments.settlementId, settlementId), inArray(schema.payments.status, ['sent', 'confirmed'])))
    .limit(1);
  const [carried] = await tx
    .select({ id: schema.settlementMemberShares.id })
    .from(schema.settlementMemberShares)
    .where(and(eq(schema.settlementMemberShares.settlementId, settlementId), sql`${schema.settlementMemberShares.carriedToSettlementId} is not null`))
    .limit(1);
  return !payment && !carried;
}

async function saveAdjustments(tx: Db, room: Room, user: AuthUser, settlement: Settlement, change: Map<string, number>, description: string) {
  const rows = [...change].filter(([, paise]) => paise !== 0);
  if (rows.length === 0) return;

  const target = await firstOpenPeriod(tx, room, settlement.type === 'monthly' ? nextPeriod(settlement.period) : settlement.period);
  await tx.insert(schema.settlementAdjustments).values(
    rows.map(([userId, amountPaise]) => ({
      roomId: room.id,
      userId,
      amountPaise,
      description,
      originalPeriod: settlement.period,
      settlementPeriod: target,
      createdByUserId: user.id,
    }))
  );
  await logActivity(tx, {
    roomId: room.id,
    userId: user.id,
    action: 'settlement_adjusted',
    entityType: 'settlement',
    entityId: settlement.id,
    details: { description, originalPeriod: settlement.period, settlementPeriod: target },
  });
}

/** Shares shown for an expense: the saved ones once settled, otherwise what they would be today. */
export async function sharesForExpenses(db: Db, roomId: string, expenses: Expense[]) {
  const members = await listMembers(db, roomId);
  const names = nameMap(members);
  const engineMembers = toSettlementMembers(members);
  const settledIds = expenses.filter((e) => e.settlementId).map((e) => e.id);
  const saved = settledIds.length
    ? await db.select().from(schema.expenseShares).where(inArray(schema.expenseShares.expenseId, settledIds))
    : [];

  return new Map(
    expenses.map((e) => {
      const shares: MemberShare[] = e.settlementId
        ? saved.filter((s) => s.expenseId === e.id)
        : calculateEqualPaiseShares(e.amountPaise, expenseMemberIds(engineMembers, e.expensePeriod));
      return [
        e.id,
        shares
          .map((s) => ({ userId: s.userId, userName: names.get(s.userId) ?? 'Former roommate', sharePaise: s.sharePaise }))
          .sort((a, b) => a.userName.localeCompare(b.userName)),
      ] as const;
    })
  );
}
