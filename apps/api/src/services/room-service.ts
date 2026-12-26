import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { schema, type Db } from '../db';
import { toIstDate } from '../lib/dates';
import { ApiError, idParam, type AppContext } from '../lib/http';
import type { SettlementMemberInput } from './settlement-engine';

export type Room = typeof schema.rooms.$inferSelect;
export type Membership = typeof schema.roomMembers.$inferSelect;

export const DEFAULT_CATEGORIES = ['Rent', 'Electricity', 'Water', 'Groceries', 'Cleaning', 'Wi-Fi', 'Gas', 'Maintenance', 'Other'];

/** Rent is charged from the room's rent setting, so its category only labels rent in lists and reports. */
export const isRentCategory = (c: { name: string; isDefault: boolean }) => c.isDefault && c.name === 'Rent';

/**
 * Loads the room in the URL and checks the caller may use it.
 * Closed rooms stay readable for the people who were in them, but reject every write.
 */
export async function requireRoom(
  c: AppContext,
  options: { write?: boolean; role?: 'admin' | 'collector'; action?: string } = {}
): Promise<{ room: Room; membership: Membership }> {
  const roomId = idParam(c, 'roomId', 'Room');
  const user = c.get('user');
  const [row] = await c
    .get('db')
    .select({ room: schema.rooms, membership: schema.roomMembers })
    .from(schema.roomMembers)
    .innerJoin(schema.rooms, eq(schema.rooms.id, schema.roomMembers.roomId))
    .where(
      and(
        eq(schema.roomMembers.roomId, roomId),
        eq(schema.roomMembers.userId, user.id),
        inArray(schema.roomMembers.status, ['active', 'archived'])
      )
    )
    .limit(1);

  if (!row) throw new ApiError(403, 'You are not a member of this room');
  assertRoomRules(row.room, user.id, options);
  return row;
}

function assertRoomRules(room: Room, userId: string, options: { write?: boolean; role?: 'admin' | 'collector'; action?: string }) {
  if (options.write && room.status === 'closed') {
    throw new ApiError(403, 'This room is closed and read-only');
  }
  if (options.role === 'admin' && room.adminId !== userId) {
    throw new ApiError(403, `Only the room admin can ${options.action ?? 'do this'}`);
  }
  if (options.role === 'collector' && room.collectorId !== userId) {
    throw new ApiError(403, `Only the rent collector can ${options.action ?? 'do this'}`);
  }
}

/**
 * Locks the room row until the transaction ends. Everything that moves money or changes
 * membership takes this lock, so a settlement can't be finalized halfway through an edit.
 */
export async function lockRoom(tx: Db, roomId: string): Promise<Room> {
  const [room] = await tx.select().from(schema.rooms).where(eq(schema.rooms.id, roomId)).for('update');
  if (!room) throw new ApiError(404, 'Room not found');
  return room;
}

/** Like lockRoom, but fails if the room was closed since requireRoom checked it. */
export async function lockOpenRoom(tx: Db, roomId: string): Promise<Room> {
  const room = await lockRoom(tx, roomId);
  if (room.status === 'closed') throw new ApiError(403, 'This room is closed and read-only');
  return room;
}

export interface MemberView {
  id: string;
  roomId: string;
  userId: string;
  name: string;
  email: string;
  role: 'admin' | 'member';
  status: 'pending' | 'active' | 'departed' | 'archived';
  joinedAt: string | null;
  departedAt: string | null;
  createdAt: string;
}

export async function listMembers(db: Db, roomId: string): Promise<MemberView[]> {
  const rows = await db
    .select({ member: schema.roomMembers, name: schema.users.name, email: schema.users.email })
    .from(schema.roomMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.roomMembers.userId))
    .where(eq(schema.roomMembers.roomId, roomId))
    .orderBy(asc(schema.roomMembers.createdAt));
  return rows.map(({ member, name, email }) => ({
    id: member.id,
    roomId: member.roomId,
    userId: member.userId,
    name,
    email,
    role: member.role,
    status: member.status,
    joinedAt: member.joinedAt?.toISOString() ?? null,
    departedAt: member.departedAt?.toISOString() ?? null,
    createdAt: member.createdAt.toISOString(),
  }));
}

export const isCurrentMember = (m: MemberView) => m.status === 'active' || m.status === 'archived';

/** Everyone who has ever lived in the room, with IST dates, as the settlement engine expects. */
export function toSettlementMembers(members: MemberView[]): SettlementMemberInput[] {
  return members
    .filter((m) => m.joinedAt !== null)
    .map((m) => ({
      userId: m.userId,
      name: m.name,
      joinedAt: toIstDate(new Date(m.joinedAt!)),
      departedAt: m.departedAt ? toIstDate(new Date(m.departedAt)) : null,
      status: isCurrentMember(m) ? 'active' : 'departed',
    }));
}

export function nameMap(members: MemberView[]): Map<string, string> {
  return new Map(members.map((m) => [m.userId, m.name]));
}

export async function requireActiveMember(db: Db, roomId: string, userId: string, message: string): Promise<MemberView> {
  const member = (await listMembers(db, roomId)).find((m) => m.userId === userId && m.status === 'active');
  if (!member) throw new ApiError(400, message);
  return member;
}

export async function listCategories(db: Db, roomId: string) {
  const rows = await db
    .select()
    .from(schema.roomCategories)
    .where(eq(schema.roomCategories.roomId, roomId))
    .orderBy(asc(schema.roomCategories.createdAt), asc(schema.roomCategories.name));
  return rows.map((c) => ({ ...c, isRent: isRentCategory(c) }));
}

/** Rent for a month: the latest change effective by then, otherwise the rent the room started with. */
export async function rentForPeriod(db: Db, room: Room, period: string): Promise<number> {
  const history = await listRentHistory(db, room.id);
  return history.find((h) => h.effectivePeriod <= period)?.newRentPaise ?? room.monthlyRentPaise;
}

export async function listRentHistory(db: Db, roomId: string) {
  const rows = await db
    .select({ entry: schema.rentHistory, changedByName: schema.users.name })
    .from(schema.rentHistory)
    .innerJoin(schema.users, eq(schema.users.id, schema.rentHistory.changedByUserId))
    .where(eq(schema.rentHistory.roomId, roomId))
    .orderBy(desc(schema.rentHistory.effectivePeriod), desc(schema.rentHistory.createdAt));
  return rows.map(({ entry, changedByName }) => ({ ...entry, changedByName }));
}

export async function hasOpenMembership(db: Db, userId: string, exceptMemberId?: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.roomMembers.id })
    .from(schema.roomMembers)
    .where(
      and(
        eq(schema.roomMembers.userId, userId),
        inArray(schema.roomMembers.status, ['active', 'pending']),
        exceptMemberId ? ne(schema.roomMembers.id, exceptMemberId) : undefined
      )
    )
    .limit(1);
  return rows.length > 0;
}
