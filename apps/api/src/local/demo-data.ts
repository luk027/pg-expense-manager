import { eq } from 'drizzle-orm';
import type { createApp } from '../app';
import { schema, type Db } from '../db';
import { addMonths, currentPeriod, istToday } from '../lib/dates';

export const DEMO_PASSWORD = 'password123';
const PEOPLE = ['Rahul Sharma', 'Aman Verma', 'Kunal Patel', 'Sameer Rao'];
export const demoEmail = (name: string) => `${name.split(' ')[0].toLowerCase()}@example.com`;

/** Builds a room with three months of history through the real API. Local use only. */
export async function addDemoData(app: ReturnType<typeof createApp>, db: Db): Promise<void> {
  const call = async (token: string | null, method: string, path: string, body?: unknown) => {
    const response = await app.request(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data: any = await response.json();
    if (!response.ok) throw new Error(`Demo data: ${method} ${path} failed: ${data.error}`);
    return data;
  };

  const people: { id: string; token: string }[] = [];
  for (const name of PEOPLE) {
    const { token, user } = await call(null, 'POST', '/auth/register', { name, email: demoEmail(name), password: DEMO_PASSWORD });
    people.push({ id: user.id, token });
  }
  const [rahul, aman, kunal, sameer] = people;

  const { room } = await call(rahul.token, 'POST', '/rooms', { name: 'Flat 302, Green Glen', monthlyRentPaise: 2800000 });
  const base = `/rooms/${room.id}`;
  const invite = await call(rahul.token, 'POST', `${base}/invite`);
  for (const person of [aman, kunal, sameer]) await call(person.token, 'POST', '/rooms/join', { token: invite.token });
  const current = await call(rahul.token, 'GET', '/rooms/current');
  for (const member of current.pendingMembers) await call(rahul.token, 'POST', `${base}/members/${member.id}/approve`);

  // Move the room's start back so there is history to show.
  const thisMonth = currentPeriod();
  const lastMonth = addMonths(thisMonth, -1);
  const twoMonthsAgo = addMonths(thisMonth, -2);
  const start = new Date(`${twoMonthsAgo}-01T09:00:00+05:30`);
  await db.update(schema.rooms).set({ createdAt: start }).where(eq(schema.rooms.id, room.id));
  await db.update(schema.roomMembers).set({ joinedAt: start }).where(eq(schema.roomMembers.roomId, room.id));

  await call(rahul.token, 'PUT', `${base}/services/configs`, { serviceType: 'water', pricePaise: 4000, effectiveFrom: `${twoMonthsAgo}-01` });
  await call(rahul.token, 'PUT', `${base}/services/configs`, { serviceType: 'cleaner', pricePaise: 300000, effectiveFrom: `${twoMonthsAgo}-01` });

  const { categories } = await call(rahul.token, 'GET', `${base}/categories`);
  const category = (name: string) => categories.find((c: { name: string }) => c.name === name).id;
  const today = istToday();
  const expense = (who: { id: string; token: string }, name: string, rupees: number, categoryName: string, date: string, extra = {}) =>
    date > today
      ? Promise.resolve()
      : call(who.token, 'POST', `${base}/expenses`, {
          name,
          amountPaise: Math.round(rupees * 100),
          categoryId: category(categoryName),
          paidByUserId: who.id,
          expenseDate: date,
          ...extra,
        });
  const water = (month: string, days: number[]) =>
    call(aman.token, 'POST', `${base}/water-deliveries/bulk`, {
      idempotencyKey: `demo-water-${month}`,
      entries: days
        .map((day) => ({ deliveryDate: `${month}-${String(day).padStart(2, '0')}`, deliveryTime: '09:00' }))
        .filter((e) => e.deliveryDate < today)
        .concat({ deliveryDate: `${month}-01`, deliveryTime: '00:00' }),
    });

  await expense(aman, 'Wi-Fi', 1199, 'Wi-Fi', `${twoMonthsAgo}-03`);
  await expense(kunal, 'Groceries', 2450, 'Groceries', `${twoMonthsAgo}-08`);
  await expense(rahul, 'Electricity bill', 3600, 'Electricity', `${twoMonthsAgo}-15`);
  await water(twoMonthsAgo, [2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25]);

  await call(rahul.token, 'POST', `${base}/settlements/${twoMonthsAgo}/finalize`);
  await call(rahul.token, 'POST', `${base}/settlements/${lastMonth}/finalize`);

  await expense(aman, 'Wi-Fi', 1199, 'Wi-Fi', `${lastMonth}-03`);
  await expense(kunal, 'Big Bazaar groceries', 3120.5, 'Groceries', `${lastMonth}-09`);
  await expense(sameer, 'Gas cylinder', 903, 'Gas', `${lastMonth}-12`);
  await expense(rahul, 'Electricity bill', 2840, 'Electricity', `${lastMonth}-18`);
  await expense(sameer, 'Tap repair', 650, 'Maintenance', `${lastMonth}-22`);
  await water(lastMonth, [2, 5, 8, 11, 12, 13, 16, 19, 22, 26]);

  await expense(aman, 'Wi-Fi', 1199, 'Wi-Fi', `${thisMonth}-03`);
  await expense(kunal, 'Weekly groceries', 1865, 'Groceries', `${thisMonth}-06`);
  await expense(rahul, 'Dinner for guests', 1480, 'Other', `${thisMonth}-10`, { settlementPreference: 'immediate' });
  await water(thisMonth, [2, 4, 6, 9, 12, 15, 18, 21]);

  // Last month: everyone paid except one person, and one payment is waiting for the collector.
  for (const month of [twoMonthsAgo, lastMonth]) {
    const { settlement, memberShares } = await call(rahul.token, 'GET', `${base}/settlements/${month}`);
    for (const [index, person] of people.entries()) {
      const share = memberShares.find((s: { userId: string }) => s.userId === person.id);
      if (!share || share.remainingPaise <= 0 || (month === lastMonth && person === sameer)) continue;
      const { payment } = await call(person.token, 'POST', `${base}/payments`, {
        settlementId: settlement.id,
        method: index % 2 ? 'cash' : 'upi',
        idempotencyKey: `demo-${month}-${index}`,
      });
      const leaveWaiting = month === lastMonth && person === kunal;
      if (payment.status === 'sent' && !leaveWaiting) await call(rahul.token, 'POST', `${base}/payments/${payment.id}/confirm`);
    }
    await call(rahul.token, 'POST', `${base}/landlord-payments`, { period: month, amountPaise: 2800000, method: 'upi' });
  }
}
