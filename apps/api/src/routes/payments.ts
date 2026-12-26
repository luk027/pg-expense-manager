import { and, desc, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { schema, type Db } from '../db';
import { isValidDate, isValidPeriod, istToday, periodLabel } from '../lib/dates';
import { ApiError, idParam, parseBody, runInBackground, type AppContext, type AppEnv } from '../lib/http';
import { formatPaise } from '../lib/money';
import { logActivity } from '../services/activity-service';
import { createNotifications, sendPush, type PushMessage } from '../services/notification-service';
import { listMembers, lockOpenRoom, nameMap, requireRoom } from '../services/room-service';
import { landlordSummary } from '../services/settlement-service';

const method = z.enum(['upi', 'cash'], { errorMap: () => ({ message: 'Choose UPI or cash' }) });

const sendPaymentSchema = z.object({
  settlementId: z.string().uuid('Settlement is required'),
  method,
  idempotencyKey: z.string().min(8, 'Idempotency key is required').max(100),
  /** What the payer saw. Rejected if the balance has changed since. */
  amountPaise: z.number().int().optional(),
  /**
   * Only the collector may set this: to record a payment from someone who has left the room,
   * or to record paying back a roommate who is in credit.
   */
  payerUserId: z.string().uuid().optional(),
});

const landlordPaymentSchema = z.object({
  period: z.string().refine(isValidPeriod, 'Month must be YYYY-MM'),
  amountPaise: z.number().int().positive('Amount must be more than ₹0').max(1_000_000_000, 'Amount is too large'),
  method,
  paidOn: z.string().refine(isValidDate, 'Enter a valid date').refine((d) => d <= istToday(), "The date can't be in the future").optional(),
});

type Payment = typeof schema.payments.$inferSelect;

const payments = new Hono<AppEnv>();

async function listPayments(db: Db, roomId: string, paymentId?: string) {
  const names = nameMap(await listMembers(db, roomId));
  const name = (id: string) => names.get(id) ?? 'Former roommate';
  const rows = await db
    .select({ payment: schema.payments, settlement: schema.settlements, expenseName: schema.expenses.name })
    .from(schema.payments)
    .innerJoin(schema.settlements, eq(schema.settlements.id, schema.payments.settlementId))
    .leftJoin(schema.expenses, eq(schema.expenses.id, schema.settlements.expenseId))
    .where(and(eq(schema.payments.roomId, roomId), paymentId ? eq(schema.payments.id, paymentId) : undefined))
    .orderBy(desc(schema.payments.sentAt));
  return rows.map(({ payment: p, settlement, expenseName }) => ({
    id: p.id,
    roomId: p.roomId,
    settlementId: p.settlementId,
    settlementTitle: settlement.type === 'monthly' ? `${periodLabel(settlement.period)} settlement` : (expenseName ?? 'Expense'),
    period: settlement.period,
    payerUserId: p.payerUserId,
    payerName: name(p.payerUserId),
    collectorUserId: p.collectorUserId,
    collectorName: name(p.collectorUserId),
    amountPaise: p.amountPaise,
    method: p.method,
    status: p.status,
    sentAt: p.sentAt.toISOString(),
    confirmedAt: p.confirmedAt?.toISOString() ?? null,
    cancelledAt: p.cancelledAt?.toISOString() ?? null,
    reversedAt: p.reversedAt?.toISOString() ?? null,
    reversalReason: p.reversalReason,
  }));
}

payments.get('/:roomId/payments', async (c) => {
  const { room } = await requireRoom(c);
  const db = c.get('db');
  const landlord = await db
    .select({ payment: schema.landlordPayments, paidByName: schema.users.name })
    .from(schema.landlordPayments)
    .innerJoin(schema.users, eq(schema.users.id, schema.landlordPayments.paidByUserId))
    .where(eq(schema.landlordPayments.roomId, room.id))
    .orderBy(desc(schema.landlordPayments.paidAt), desc(schema.landlordPayments.createdAt));
  return c.json({
    payments: await listPayments(db, room.id),
    landlordPayments: landlord.map(({ payment, paidByName }) => ({ ...payment, paidByName })),
  });
});

/**
 * Marks the full outstanding balance of one settlement as sent.
 * The amount always comes from the settlement, never from the client.
 * When the balance is a credit, this records the collector paying it back, as a negative amount.
 */
payments.post('/:roomId/payments', async (c) => {
  const { room } = await requireRoom(c, { write: true });
  const input = await parseBody(c, sendPaymentSchema);
  const user = c.get('user');
  const db = c.get('db');
  const payerId = input.payerUserId ?? user.id;
  const isForSomeoneElse = payerId !== user.id;

  const result = await db.transaction(async (tx) => {
    const locked = await lockOpenRoom(tx, room.id);

    const [repeat] = await tx
      .select()
      .from(schema.payments)
      .where(and(eq(schema.payments.roomId, room.id), eq(schema.payments.idempotencyKey, input.idempotencyKey)));
    if (repeat) {
      if (repeat.payerUserId !== payerId || repeat.settlementId !== input.settlementId) {
        throw new ApiError(409, 'This payment request was already used');
      }
      return { paymentId: repeat.id, created: false, push: [] as PushMessage[] };
    }

    const members = await listMembers(tx, room.id);
    const isCollector = locked.collectorId === user.id;
    if (isForSomeoneElse && !isCollector) throw new ApiError(403, 'Only the rent collector can record a payment for someone else');

    const [row] = await tx
      .select({ share: schema.settlementMemberShares, settlement: schema.settlements })
      .from(schema.settlementMemberShares)
      .innerJoin(schema.settlements, eq(schema.settlements.id, schema.settlementMemberShares.settlementId))
      .where(
        and(
          eq(schema.settlements.id, input.settlementId),
          eq(schema.settlements.roomId, room.id),
          eq(schema.settlementMemberShares.userId, payerId)
        )
      );
    if (!row) throw new ApiError(404, 'There is no finalized settlement to pay');
    if (row.share.carriedToSettlementId) throw new ApiError(400, 'This balance has moved to a later settlement');

    const [pending] = await tx
      .select({ id: schema.payments.id })
      .from(schema.payments)
      .where(and(eq(schema.payments.settlementId, input.settlementId), eq(schema.payments.payerUserId, payerId), eq(schema.payments.status, 'sent')));
    if (pending) throw new ApiError(409, 'A payment is already waiting for confirmation');

    const amountPaise = row.share.amountOwedPaise - row.share.amountPaidPaise;
    const isPayback = amountPaise < 0;
    if (amountPaise === 0) throw new ApiError(400, 'Nothing is owed for this settlement');
    if (isPayback && !isCollector) throw new ApiError(400, 'You are in credit. The rent collector records it when they pay you back.');
    if (!isPayback && isForSomeoneElse && members.some((m) => m.userId === payerId && m.status === 'active')) {
      throw new ApiError(400, 'Roommates mark their own payments. You can only record one for someone who has left.');
    }
    if (input.amountPaise !== undefined && input.amountPaise !== amountPaise) {
      throw new ApiError(409, `The amount has changed to ${formatPaise(amountPaise)}. Check it and try again.`, { expectedAmountPaise: amountPaise });
    }

    // The collector receives the money, so anything they record needs no second confirmation.
    const isConfirmed = isCollector;
    const now = new Date();
    const [payment] = await tx
      .insert(schema.payments)
      .values({
        roomId: room.id,
        settlementId: input.settlementId,
        payerUserId: payerId,
        collectorUserId: locked.collectorId ?? locked.adminId,
        amountPaise,
        method: input.method,
        status: isConfirmed ? 'confirmed' : 'sent',
        sentAt: now,
        confirmedAt: isConfirmed ? now : null,
        idempotencyKey: input.idempotencyKey,
      })
      .returning();
    if (isConfirmed) await addToPaid(tx, payment, amountPaise);

    const names = nameMap(members);
    const payer = names.get(payerId) ?? user.name;
    const collector = names.get(payment.collectorUserId) ?? 'the collector';
    await logActivity(tx, {
      roomId: room.id,
      userId: user.id,
      action: isConfirmed ? 'payment_confirmed' : 'payment_sent',
      entityType: 'payment',
      entityId: payment.id,
      details: { amountPaise: Math.abs(amountPaise), method: input.method, payer, collector, isPayback },
    });
    const push = await createNotifications(tx, room, user, {
      event: isConfirmed ? 'payment_confirmed' : 'payment_sent',
      title: isConfirmed ? 'Payment recorded' : 'Payment sent',
      body: isPayback
        ? `${collector} paid back ${formatPaise(-amountPaise)} to ${payer}`
        : isConfirmed
          ? `${payer} paid ${formatPaise(amountPaise)}`
          : `${payer} sent ${formatPaise(amountPaise)} to ${collector}`,
      url: isConfirmed ? '/payment-history' : '/collector-confirmations',
    });
    return { paymentId: payment.id, created: true, push };
  });
  runInBackground(c, sendPush(result.push));
  const [payment] = await listPayments(db, room.id, result.paymentId);
  return c.json({ payment }, result.created ? 201 : 200);
});

async function addToPaid(tx: Db, payment: Payment, paise: number) {
  await tx
    .update(schema.settlementMemberShares)
    .set({ amountPaidPaise: sql`${schema.settlementMemberShares.amountPaidPaise} + ${paise}`, updatedAt: new Date() })
    .where(
      and(
        eq(schema.settlementMemberShares.settlementId, payment.settlementId),
        eq(schema.settlementMemberShares.userId, payment.payerUserId)
      )
    );
}

/** Shared by confirm, cancel and reverse: lock, load, check, change, log, notify. */
async function changePayment(
  c: AppContext,
  roomId: string,
  change: (tx: Db, payment: Payment, payerName: string) => Promise<{ action: string; details?: Record<string, unknown>; notify?: { event: 'payment_confirmed' | 'payment_reversed'; title: string; body: string } }>
) {
  const paymentId = idParam(c, 'paymentId', 'Payment');
  const user = c.get('user');
  const db = c.get('db');
  const push = await db.transaction(async (tx) => {
    const room = await lockOpenRoom(tx, roomId);
    const [payment] = await tx.select().from(schema.payments).where(and(eq(schema.payments.id, paymentId), eq(schema.payments.roomId, roomId)));
    if (!payment) throw new ApiError(404, 'Payment not found');
    const payer = nameMap(await listMembers(tx, roomId)).get(payment.payerUserId) ?? 'Former roommate';

    const { action, details, notify } = await change(tx, payment, payer);
    await logActivity(tx, {
      roomId,
      userId: user.id,
      action,
      entityType: 'payment',
      entityId: paymentId,
      details: { amountPaise: Math.abs(payment.amountPaise), method: payment.method, payer, isPayback: payment.amountPaise < 0, ...details },
    });
    return notify ? createNotifications(tx, room, user, { ...notify, url: '/payment-history' }) : [];
  });
  runInBackground(c, sendPush(push));
  const [payment] = await listPayments(db, roomId, paymentId);
  return c.json({ payment });
}

const setPayment = (tx: Db, id: string, values: Partial<typeof schema.payments.$inferInsert>) =>
  tx.update(schema.payments).set({ ...values, updatedAt: new Date() }).where(eq(schema.payments.id, id));

payments.post('/:roomId/payments/:paymentId/confirm', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'collector', action: 'confirm payments' });
  return changePayment(c, room.id, async (tx, payment, payer) => {
    if (payment.status !== 'sent') throw new ApiError(409, `This payment is already ${payment.status}`);
    await setPayment(tx, payment.id, { status: 'confirmed', confirmedAt: new Date() });
    await addToPaid(tx, payment, payment.amountPaise);
    return {
      action: 'payment_confirmed',
      notify: { event: 'payment_confirmed', title: 'Payment confirmed', body: `${c.get('user').name} confirmed ${formatPaise(payment.amountPaise)} from ${payer}` },
    };
  });
});

payments.post('/:roomId/payments/:paymentId/cancel', async (c) => {
  const { room } = await requireRoom(c, { write: true });
  return changePayment(c, room.id, async (tx, payment) => {
    if (payment.payerUserId !== c.get('user').id) throw new ApiError(403, 'Only the person who sent it can cancel this payment');
    if (payment.status !== 'sent') throw new ApiError(409, `This payment is already ${payment.status}`);
    await setPayment(tx, payment.id, { status: 'cancelled', cancelledAt: new Date() });
    return { action: 'payment_cancelled' };
  });
});

payments.post('/:roomId/payments/:paymentId/reverse', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'collector', action: 'reverse payments' });
  const { reason } = await parseBody(c, z.object({ reason: z.string({ required_error: 'Enter a reason' }).trim().min(3, 'Enter a reason').max(300) }));
  return changePayment(c, room.id, async (tx, payment, payer) => {
    if (payment.status !== 'confirmed') throw new ApiError(409, 'Only a confirmed payment can be reversed');
    await setPayment(tx, payment.id, { status: 'reversed', reversedAt: new Date(), reversalReason: reason });
    await addToPaid(tx, payment, -payment.amountPaise);
    return {
      action: 'payment_reversed',
      details: { reason },
      notify: { event: 'payment_reversed', title: 'Payment reversed', body: `${formatPaise(Math.abs(payment.amountPaise))} ${payment.amountPaise < 0 ? 'paid back to' : 'from'} ${payer} was reversed: ${reason}` },
    };
  });
});

payments.post('/:roomId/landlord-payments', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'collector', action: 'record rent paid to the landlord' });
  const input = await parseBody(c, landlordPaymentSchema);
  const user = c.get('user');
  const landlordPayment = await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const { remainingPaise } = await landlordSummary(tx, room, input.period);
    if (input.amountPaise > remainingPaise) {
      throw new ApiError(
        400,
        remainingPaise === 0 ? `${periodLabel(input.period)} rent is already fully paid` : `Only ${formatPaise(remainingPaise)} is left to pay for ${periodLabel(input.period)}`
      );
    }
    const [settlement] = await tx
      .select({ id: schema.settlements.id })
      .from(schema.settlements)
      .where(and(eq(schema.settlements.roomId, room.id), eq(schema.settlements.type, 'monthly'), eq(schema.settlements.period, input.period)));
    const [created] = await tx
      .insert(schema.landlordPayments)
      .values({
        roomId: room.id,
        settlementId: settlement?.id,
        period: input.period,
        paidByUserId: user.id,
        amountPaise: input.amountPaise,
        method: input.method,
        paidAt: new Date(`${input.paidOn ?? istToday()}T12:00:00+05:30`),
      })
      .returning();
    await logActivity(tx, {
      roomId: room.id,
      userId: user.id,
      action: 'landlord_payment_recorded',
      entityType: 'payment',
      entityId: created.id,
      details: { period: input.period, amountPaise: input.amountPaise, method: input.method },
    });
    return created;
  });
  return c.json({ landlordPayment: { ...landlordPayment, paidByName: user.name } }, 201);
});

export default payments;
