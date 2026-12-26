import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { schema, type Db } from '../db';
import type { AuthUser } from '../lib/http';
import type { Room } from './room-service';

export type NotificationEvent =
  | 'expense_created'
  | 'expense_updated'
  | 'expense_deleted'
  | 'settlement_finalized'
  | 'payment_sent'
  | 'payment_confirmed'
  | 'payment_reversed'
  | 'water_delivery_logged'
  | 'join_requested'
  | 'member_approved';

interface NotificationInput {
  event: NotificationEvent;
  title: string;
  body: string;
  url: string;
  /** Defaults to every active roommate except the sender. */
  recipientIds?: string[];
}

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  channelId: string;
  data: { url: string; eventType: NotificationEvent; roomId: string };
}

/**
 * Saves a notification per recipient and returns the push messages to send once the
 * transaction has committed. Returns nothing when the room has notifications off.
 */
export async function createNotifications(tx: Db, room: Room, sender: AuthUser, input: NotificationInput): Promise<PushMessage[]> {
  if (!room.notificationsEnabled) return [];

  const recipientIds =
    input.recipientIds ??
    (
      await tx
        .select({ userId: schema.roomMembers.userId })
        .from(schema.roomMembers)
        .where(and(eq(schema.roomMembers.roomId, room.id), eq(schema.roomMembers.status, 'active')))
    )
      .map((m) => m.userId)
      .filter((id) => id !== sender.id);
  if (recipientIds.length === 0) return [];

  await tx.insert(schema.notifications).values(
    recipientIds.map((recipientUserId) => ({
      roomId: room.id,
      recipientUserId,
      senderUserId: sender.id,
      eventType: input.event,
      title: input.title,
      body: input.body,
      url: input.url,
    }))
  );

  const devices = await tx
    .select({ token: schema.users.pushToken })
    .from(schema.users)
    .where(and(inArray(schema.users.id, recipientIds), isNotNull(schema.users.pushToken)));
  return devices.map((d) => ({
    to: d.token!,
    title: input.title,
    body: input.body,
    sound: 'default',
    channelId: 'default',
    data: { url: input.url, eventType: input.event, roomId: room.id },
  }));
}

export const isExpoPushToken = (token: string) => /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token);

/** Expo accepts up to 100 messages per request. A failed push never fails the user's action. */
export async function sendPush(messages: PushMessage[]): Promise<void> {
  for (let i = 0; i < messages.length; i += 100) {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)),
    });
    if (!response.ok) console.error(`[push] Expo returned ${response.status}`);
  }
}
