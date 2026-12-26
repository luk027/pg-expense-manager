import { and, desc, eq, gt, inArray, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { schema, type Db } from '../db';
import { currentPeriod, isValidPeriod, periodLabel } from '../lib/dates';
import { ApiError, idParam, parseBody, runInBackground, type AppEnv } from '../lib/http';
import { formatPaise } from '../lib/money';
import { logActivity } from '../services/activity-service';
import { createNotifications, sendPush } from '../services/notification-service';
import {
  DEFAULT_CATEGORIES,
  hasOpenMembership,
  isCurrentMember,
  listCategories,
  listMembers,
  listRentHistory,
  lockOpenRoom,
  lockRoom,
  rentForPeriod,
  requireRoom,
  type Room,
} from '../services/room-service';
import { listOpenShares } from '../services/settlement-service';

const paise = z.number().int().positive().max(1_000_000_000, 'Amount is too large');

const createRoomSchema = z.object({
  name: z.string().trim().min(2, 'Room name must be at least 2 characters').max(100),
  monthlyRentPaise: paise,
  settlementDay: z.number().int().min(1).max(31).default(31),
});

// strict(): rent changes must go through POST /rent, not be dropped silently here.
const updateRoomSchema = z
  .object({
    name: z.string().trim().min(2, 'Room name must be at least 2 characters').max(100),
    settlementDay: z.number().int().min(1).max(31),
    notificationsEnabled: z.boolean(),
  })
  .partial()
  .strict();

const changeRentSchema = z.object({
  newRentPaise: paise,
  effectivePeriod: z.string().refine(isValidPeriod, 'Effective month must be YYYY-MM'),
  reason: z.string().trim().max(200).optional(),
});

const ALREADY_IN_ROOM = 'You are already in a room or waiting to join one';

const rooms = new Hono<AppEnv>();

/** The room as the app sees it: monthlyRentPaise is always this month's rent. */
async function roomView(db: Db, room: Room) {
  return { ...room, monthlyRentPaise: await rentForPeriod(db, room, currentPeriod()) };
}

rooms.get('/current', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const memberships = await db
    .select({ membership: schema.roomMembers, room: schema.rooms })
    .from(schema.roomMembers)
    .innerJoin(schema.rooms, eq(schema.rooms.id, schema.roomMembers.roomId))
    .where(and(eq(schema.roomMembers.userId, user.id), inArray(schema.roomMembers.status, ['active', 'pending', 'archived'])))
    .orderBy(desc(schema.rooms.closedAt));

  const pending = memberships.find((m) => m.membership.status === 'pending');
  const pendingRequest = pending ? { roomId: pending.room.id, roomName: pending.room.name } : null;
  const current =
    memberships.find((m) => m.membership.status === 'active') ?? memberships.find((m) => m.membership.status === 'archived');
  if (!current) return c.json({ hasRoom: false, pendingRequest });

  const { room } = current;
  const members = await listMembers(db, room.id);
  return c.json({
    hasRoom: true,
    pendingRequest,
    room: await roomView(db, room),
    activeMembers: members.filter(isCurrentMember),
    // Only the admin acts on requests, so only the admin sees who is asking.
    pendingMembers: room.adminId === user.id ? members.filter((m) => m.status === 'pending') : [],
    departedMembers: members.filter((m) => m.status === 'departed' && m.joinedAt),
    categories: await listCategories(db, room.id),
    isAdmin: room.adminId === user.id,
    isCollector: room.collectorId === user.id,
  });
});

rooms.post('/', async (c) => {
  const user = c.get('user');
  const input = await parseBody(c, createRoomSchema);
  const room = await c.get('db').transaction(async (tx) => {
    if (await hasOpenMembership(tx, user.id)) throw new ApiError(409, ALREADY_IN_ROOM);
    const [created] = await tx.insert(schema.rooms).values({ ...input, adminId: user.id, collectorId: user.id }).returning();
    await tx.insert(schema.roomMembers).values({ roomId: created.id, userId: user.id, role: 'admin', status: 'active', joinedAt: new Date() });
    await tx.insert(schema.roomCategories).values(DEFAULT_CATEGORIES.map((name) => ({ roomId: created.id, name, isDefault: true })));
    await logActivity(tx, { roomId: created.id, userId: user.id, action: 'room_created', entityType: 'room', details: { name: input.name, monthlyRentPaise: input.monthlyRentPaise } });
    return created;
  });
  return c.json({ room }, 201);
});

rooms.post('/join', async (c) => {
  const user = c.get('user');
  const { token } = await parseBody(c, z.object({ token: z.string().trim().min(10, 'Enter a valid invite code').max(64) }));

  const result = await c.get('db').transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(schema.roomInvitations)
      .where(and(eq(schema.roomInvitations.token, token), gt(schema.roomInvitations.expiresAt, new Date())));
    if (!invite) throw new ApiError(404, 'This invite is not valid or has expired');

    const room = await lockRoom(tx, invite.roomId);
    if (room.status === 'closed') throw new ApiError(410, 'This room is closed');
    if (await hasOpenMembership(tx, user.id)) throw new ApiError(409, ALREADY_IN_ROOM);

    await tx.insert(schema.roomMembers).values({ roomId: room.id, userId: user.id, status: 'pending' });
    await logActivity(tx, { roomId: room.id, userId: user.id, action: 'join_requested', entityType: 'member' });
    const push = await createNotifications(tx, room, user, {
      event: 'join_requested',
      title: 'New join request',
      body: `${user.name} wants to join ${room.name}`,
      url: '/room',
      recipientIds: [room.adminId],
    });
    return { room, push };
  });
  runInBackground(c, sendPush(result.push));
  return c.json({ roomId: result.room.id, roomName: result.room.name });
});

rooms.patch('/:roomId', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'change room settings' });
  const updates = await parseBody(c, updateRoomSchema);
  if (Object.keys(updates).length === 0) throw new ApiError(400, 'Nothing to update');
  const updated = await c.get('db').transaction(async (tx) => {
    const [row] = await tx.update(schema.rooms).set({ ...updates, updatedAt: new Date() }).where(eq(schema.rooms.id, room.id)).returning();
    await logActivity(tx, { roomId: room.id, userId: c.get('user').id, action: 'room_updated', entityType: 'room', details: updates });
    return row;
  });
  return c.json({ room: await roomView(c.get('db'), updated) });
});

// ---------------- Rent ----------------

rooms.get('/:roomId/rent/history', async (c) => {
  const { room } = await requireRoom(c);
  const db = c.get('db');
  return c.json({ currentRentPaise: await rentForPeriod(db, room, currentPeriod()), history: await listRentHistory(db, room.id) });
});

rooms.post('/:roomId/rent', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'change the rent' });
  const input = await parseBody(c, changeRentSchema);
  const user = c.get('user');
  await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const [finalized] = await tx
      .select({ period: schema.settlements.period })
      .from(schema.settlements)
      .where(and(eq(schema.settlements.roomId, room.id), eq(schema.settlements.type, 'monthly')))
      .orderBy(desc(schema.settlements.period))
      .limit(1);
    if (finalized && input.effectivePeriod <= finalized.period) {
      throw new ApiError(400, `${periodLabel(finalized.period)} is already finalized. Choose a later month.`);
    }
    const previousRentPaise = await rentForPeriod(tx, room, input.effectivePeriod);
    await tx.insert(schema.rentHistory).values({
      roomId: room.id,
      previousRentPaise,
      newRentPaise: input.newRentPaise,
      effectivePeriod: input.effectivePeriod,
      reason: input.reason || null,
      changedByUserId: user.id,
    });
    await logActivity(tx, {
      roomId: room.id,
      userId: user.id,
      action: 'rent_changed',
      entityType: 'room',
      details: { previousRentPaise, newRentPaise: input.newRentPaise, effectivePeriod: input.effectivePeriod, reason: input.reason },
    });
  });
  return c.json({ room: await roomView(c.get('db'), room) }, 201);
});

// ---------------- Closing ----------------

async function closeCheck(db: Db, room: Room) {
  const names = new Map((await listMembers(db, room.id)).map((m) => [m.userId, m.name]));
  const unpaid = (await listOpenShares(db, room.id)).filter((s) => s.remainingPaise > 0);
  const unsettled = await db
    .select({ id: schema.expenses.id })
    .from(schema.expenses)
    .where(and(eq(schema.expenses.roomId, room.id), isNull(schema.expenses.deletedAt), isNull(schema.expenses.settlementId)));
  const unpaidPaise = unpaid.reduce((sum, s) => sum + s.remainingPaise, 0);
  return {
    hasUnsettledBalances: unpaid.length > 0 || unsettled.length > 0,
    unpaidPaise,
    unpaidMembers: [...new Set(unpaid.map((s) => names.get(s.userId) ?? 'Former roommate'))],
    unsettledExpenseCount: unsettled.length,
  };
}

rooms.get('/:roomId/close-check', async (c) => {
  const { room } = await requireRoom(c, { role: 'admin', action: 'close the room' });
  return c.json(await closeCheck(c.get('db'), room));
});

rooms.post('/:roomId/close', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'close the room' });
  const { force } = await parseBody(c, z.object({ force: z.boolean().default(false) }));
  await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const check = await closeCheck(tx, room);
    if (check.hasUnsettledBalances && !force) {
      throw new ApiError(
        409,
        `${formatPaise(check.unpaidPaise)} is unpaid and ${check.unsettledExpenseCount} expenses are not settled yet`,
        { requiresForce: true, ...check }
      );
    }
    await tx.update(schema.rooms).set({ status: 'closed', closedAt: new Date(), updatedAt: new Date() }).where(eq(schema.rooms.id, room.id));
    // Archived members keep read access and are free to join another room.
    await setMemberStatus(tx, room.id, 'active', { status: 'archived' });
    await setMemberStatus(tx, room.id, 'pending', { status: 'departed', departedAt: new Date() });
    await logActivity(tx, { roomId: room.id, userId: c.get('user').id, action: 'room_closed', entityType: 'room', details: { forced: force } });
  });
  return c.json({ success: true });
});

rooms.post('/:roomId/reopen', async (c) => {
  const { room } = await requireRoom(c, { role: 'admin', action: 'reopen the room' });
  const user = c.get('user');
  await c.get('db').transaction(async (tx) => {
    const locked = await lockRoom(tx, room.id);
    if (locked.status !== 'closed') throw new ApiError(400, 'This room is already open');
    if (await hasOpenMembership(tx, user.id)) throw new ApiError(409, 'Leave your current room before reopening this one');

    const archived = (await listMembers(tx, room.id)).filter((m) => m.status === 'archived');
    let collectorStays = false;
    for (const member of archived) {
      const movedOn = await hasOpenMembership(tx, member.userId);
      if (!movedOn && member.userId === locked.collectorId) collectorStays = true;
      await tx
        .update(schema.roomMembers)
        .set(movedOn ? { status: 'departed', departedAt: locked.closedAt ?? new Date() } : { status: 'active' })
        .where(eq(schema.roomMembers.id, member.id));
    }
    await tx
      .update(schema.rooms)
      .set({ status: 'active', closedAt: null, updatedAt: new Date(), ...(collectorStays ? {} : { collectorId: user.id }) })
      .where(eq(schema.rooms.id, room.id));
    await logActivity(tx, { roomId: room.id, userId: user.id, action: 'room_reopened', entityType: 'room' });
  });
  return c.json({ success: true });
});

async function setMemberStatus(tx: Db, roomId: string, from: 'active' | 'pending', set: Partial<typeof schema.roomMembers.$inferInsert>) {
  await tx.update(schema.roomMembers).set(set).where(and(eq(schema.roomMembers.roomId, roomId), eq(schema.roomMembers.status, from)));
}

// ---------------- Members ----------------

rooms.post('/:roomId/invite', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'invite roommates' });
  const user = c.get('user');
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await c.get('db').transaction(async (tx) => {
    await tx.insert(schema.roomInvitations).values({ roomId: room.id, token, createdByUserId: user.id, expiresAt });
    await logActivity(tx, { roomId: room.id, userId: user.id, action: 'invite_generated', entityType: 'room' });
  });
  return c.json({ token, expiresAt: expiresAt.toISOString(), inviteUrl: `pgexpense://join-room?token=${token}` }, 201);
});

async function findMember(tx: Db, roomId: string, memberId: string) {
  const member = (await listMembers(tx, roomId)).find((m) => m.id === memberId);
  if (!member) throw new ApiError(404, 'Roommate not found');
  return member;
}

rooms.post('/:roomId/members/:memberId/approve', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'approve roommates' });
  const memberId = idParam(c, 'memberId', 'Roommate');
  const user = c.get('user');
  const push = await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const member = await findMember(tx, room.id, memberId);
    if (member.status !== 'pending') throw new ApiError(400, 'This request was already handled');
    await tx.update(schema.roomMembers).set({ status: 'active', joinedAt: new Date() }).where(eq(schema.roomMembers.id, memberId));
    await logActivity(tx, { roomId: room.id, userId: user.id, action: 'member_approved', entityType: 'member', entityId: memberId, details: { memberName: member.name } });
    return createNotifications(tx, room, user, {
      event: 'member_approved',
      title: `Welcome to ${room.name}`,
      body: `${user.name} approved your request`,
      url: '/',
      recipientIds: [member.userId],
    });
  });
  runInBackground(c, sendPush(push));
  return c.json({ success: true });
});

/** Removes a roommate, or declines a pending request. */
rooms.post('/:roomId/members/:memberId/remove', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'remove roommates' });
  const memberId = idParam(c, 'memberId', 'Roommate');
  await c.get('db').transaction(async (tx) => {
    const locked = await lockOpenRoom(tx, room.id);
    const member = await findMember(tx, room.id, memberId);
    if (member.status !== 'active' && member.status !== 'pending') throw new ApiError(400, 'This roommate has already left');
    assertCanDepart(locked, member.userId);
    await depart(tx, memberId);
    await logActivity(tx, {
      roomId: room.id,
      userId: c.get('user').id,
      action: member.status === 'pending' ? 'join_rejected' : 'member_removed',
      entityType: 'member',
      entityId: memberId,
      details: { memberName: member.name },
    });
  });
  return c.json({ success: true });
});

/** Leaves the room, or withdraws a pending request. */
rooms.post('/:roomId/leave', async (c) => {
  const roomId = idParam(c, 'roomId', 'Room');
  const user = c.get('user');
  await c.get('db').transaction(async (tx) => {
    const room = await lockRoom(tx, roomId);
    const member = (await listMembers(tx, roomId)).find((m) => m.userId === user.id && (m.status === 'active' || m.status === 'pending'));
    if (!member) throw new ApiError(404, 'You are not in this room');
    if (member.status === 'active') assertCanDepart(room, user.id);
    await depart(tx, member.id);
    if (member.status === 'active') {
      await logActivity(tx, { roomId, userId: user.id, action: 'member_left', entityType: 'member', entityId: member.id });
    }
  });
  return c.json({ success: true });
});

function assertCanDepart(room: Room, userId: string) {
  if (room.adminId === userId) throw new ApiError(400, 'Transfer the admin role to another roommate first');
  if (room.collectorId === userId) throw new ApiError(400, 'Choose another rent collector first');
}

async function depart(tx: Db, memberId: string) {
  await tx.update(schema.roomMembers).set({ status: 'departed', departedAt: new Date() }).where(eq(schema.roomMembers.id, memberId));
}

rooms.post('/:roomId/transfer-admin', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'transfer the admin role' });
  const { newAdminUserId } = await parseBody(c, z.object({ newAdminUserId: z.string().uuid('Choose a roommate') }));
  const user = c.get('user');
  if (newAdminUserId === user.id) throw new ApiError(400, 'You are already the admin');
  await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const target = await activeMember(tx, room.id, newAdminUserId);
    await tx.update(schema.rooms).set({ adminId: newAdminUserId, updatedAt: new Date() }).where(eq(schema.rooms.id, room.id));
    await tx
      .update(schema.roomMembers)
      .set({ role: 'member' })
      .where(and(eq(schema.roomMembers.roomId, room.id), eq(schema.roomMembers.userId, user.id)));
    await tx.update(schema.roomMembers).set({ role: 'admin' }).where(eq(schema.roomMembers.id, target.id));
    await logActivity(tx, { roomId: room.id, userId: user.id, action: 'admin_transferred', entityType: 'room', details: { from: user.name, to: target.name } });
  });
  return c.json({ success: true });
});

rooms.patch('/:roomId/collector', async (c) => {
  const { room } = await requireRoom(c, { write: true, role: 'admin', action: 'choose the rent collector' });
  const { collectorUserId } = await parseBody(c, z.object({ collectorUserId: z.string().uuid('Choose a roommate') }));
  await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const target = await activeMember(tx, room.id, collectorUserId);
    await tx.update(schema.rooms).set({ collectorId: collectorUserId, updatedAt: new Date() }).where(eq(schema.rooms.id, room.id));
    await logActivity(tx, { roomId: room.id, userId: c.get('user').id, action: 'collector_assigned', entityType: 'room', details: { collectorName: target.name } });
  });
  return c.json({ success: true });
});

async function activeMember(tx: Db, roomId: string, userId: string) {
  const member = (await listMembers(tx, roomId)).find((m) => m.userId === userId && m.status === 'active');
  if (!member) throw new ApiError(400, 'Choose someone who lives in the room');
  return member;
}

export default rooms;
