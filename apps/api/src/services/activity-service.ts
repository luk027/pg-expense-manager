import { schema, type Db } from '../db';
import { formatPaise } from '../lib/money';
import { periodLabel } from '../lib/dates';

export type ActivityEntity = 'expense' | 'payment' | 'settlement' | 'water' | 'room' | 'member';

/** Adds an audit entry. Pass the transaction so the entry is saved only if the change is. */
export async function logActivity(
  db: Db,
  entry: { roomId: string; userId: string; action: string; entityType: ActivityEntity; entityId?: string; details?: Record<string, unknown> }
): Promise<void> {
  await db.insert(schema.activityLog).values({ ...entry, details: entry.details ?? {} });
}

export interface ActivityText {
  title: string;
  description: string;
  deepLink?: string;
}

/** Turns a stored entry into the text shown in the app. */
export function describeActivity(action: string, actor: string, d: Record<string, any>): ActivityText {
  const money = (value: unknown) => formatPaise(typeof value === 'number' ? value : 0);
  const month = (value: unknown) => (typeof value === 'string' ? periodLabel(value) : 'the month');
  const expenseLink = d.expenseId ? `/expense-detail?id=${d.expenseId}` : '/expenses';

  switch (action) {
    case 'expense_created':
      return { title: `Added ${d.expenseName}`, description: `${money(d.amountPaise)}, paid by ${d.paidBy}`, deepLink: expenseLink };
    case 'expense_updated': {
      const changes = (d.changes ?? []) as string[];
      return { title: `Edited ${d.expenseName}`, description: changes.length ? changes.join(', ') : 'Details updated', deepLink: expenseLink };
    }
    case 'expense_deleted':
      return { title: `Deleted ${d.expenseName}`, description: `${money(d.amountPaise)} removed` };
    case 'category_created':
      return { title: `Added category ${d.categoryName}`, description: `By ${actor}` };
    case 'category_updated':
      return { title: `Updated category ${d.categoryName}`, description: d.isActive ? 'Available for new expenses' : 'Disabled for new expenses' };
    case 'category_disabled':
      return { title: `Disabled category ${d.categoryName}`, description: 'Past expenses keep it' };
    case 'category_deleted':
      return { title: `Deleted category ${d.categoryName}`, description: 'It was not used by any expense' };
    case 'payment_sent':
      return { title: `Sent ${money(d.amountPaise)}`, description: `By ${methodName(d.method)}, waiting for ${d.collector}`, deepLink: '/payment-history' };
    case 'payment_confirmed':
      if (d.isPayback) return { title: `Paid back ${money(d.amountPaise)}`, description: `To ${d.payer}, by ${methodName(d.method)}`, deepLink: '/payment-history' };
      return { title: `Confirmed ${money(d.amountPaise)}`, description: `From ${d.payer}, by ${methodName(d.method)}`, deepLink: '/payment-history' };
    case 'payment_cancelled':
      return { title: `Cancelled a payment of ${money(d.amountPaise)}`, description: 'Before it was confirmed', deepLink: '/payment-history' };
    case 'payment_reversed':
      return { title: `Reversed ${money(d.amountPaise)}`, description: `${d.isPayback ? 'Paid back to' : 'From'} ${d.payer}. Reason: ${d.reason}`, deepLink: '/payment-history' };
    case 'landlord_payment_recorded':
      return { title: `Paid landlord ${money(d.amountPaise)}`, description: `${month(d.period)} rent, by ${methodName(d.method)}`, deepLink: '/payment-history' };
    case 'settlement_finalized':
      return { title: `Finalized ${month(d.period)}`, description: `Room total ${money(d.grandTotalPaise)}`, deepLink: `/statement-detail?period=${d.period}` };
    case 'settlement_adjusted':
      return { title: `Adjusted ${month(d.settlementPeriod)}`, description: String(d.description ?? '') };
    case 'water_delivery_recorded':
      return { title: 'Logged a water delivery', description: `${d.deliveryDate} at ${d.deliveryTime}, ${money(d.pricePaise)}`, deepLink: '/water-delivery' };
    case 'water_deliveries_bulk_recorded':
      return { title: `Logged ${d.count} water deliveries`, description: 'Added for past dates', deepLink: '/water-delivery' };
    case 'water_delivery_deleted':
      return { title: 'Removed a water delivery', description: `${d.deliveryDate} at ${d.deliveryTime}`, deepLink: '/water-delivery' };
    case 'service_price_updated':
      return { title: `Set ${d.serviceType === 'water' ? 'water' : 'cleaning'} price to ${money(d.pricePaise)}`, description: `From ${d.effectiveFrom}`, deepLink: '/service-config' };
    case 'rent_changed':
      return { title: `Changed rent to ${money(d.newRentPaise)}`, description: `Was ${money(d.previousRentPaise)}, from ${month(d.effectivePeriod)}`, deepLink: '/room-settings' };
    case 'room_created':
      return { title: `Created ${d.name}`, description: `Rent ${money(d.monthlyRentPaise)} a month` };
    case 'room_updated':
      return { title: 'Updated room settings', description: `By ${actor}`, deepLink: '/room-settings' };
    case 'room_closed':
      return { title: 'Closed the room', description: 'The room is now read-only' };
    case 'room_reopened':
      return { title: 'Reopened the room', description: `By ${actor}` };
    case 'collector_assigned':
      return { title: `Made ${d.collectorName} the rent collector`, description: `By ${actor}` };
    case 'admin_transferred':
      return { title: `Made ${d.to} the room admin`, description: `Transferred by ${d.from}` };
    case 'invite_generated':
      return { title: 'Created an invite link', description: 'Valid for 7 days' };
    case 'join_requested':
      return { title: 'Asked to join', description: actor, deepLink: '/room' };
    case 'join_rejected':
      return { title: `Declined ${d.memberName}`, description: 'Join request declined' };
    case 'member_approved':
      return { title: `Approved ${d.memberName}`, description: 'Joined the room', deepLink: '/room' };
    case 'member_removed':
      return { title: `Removed ${d.memberName}`, description: 'Past records are kept' };
    case 'member_left':
      return { title: 'Left the room', description: 'Past records are kept' };
    default:
      return { title: action.replace(/_/g, ' '), description: `By ${actor}` };
  }
}

function methodName(method: unknown): string {
  return method === 'cash' ? 'cash' : 'UPI';
}
