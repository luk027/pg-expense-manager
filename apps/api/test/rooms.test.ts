import { afterEach, describe, expect, it, vi } from 'vitest';
import { key, setToday, setupApi } from './helpers';

const api = setupApi();
afterEach(() => vi.useRealTimers());

describe('access between rooms', () => {
  it('blocks outsiders and people who are only waiting to join from every room route', async () => {
    const room = await api.room(['Asha', 'Bala']);
    const [asha] = room.people;
    const outsider = await api.person('Omar');
    const waiting = await api.person('Wina');
    const { token } = await api.ok(asha, 'POST', `${room.base}/invite`);
    await api.ok(waiting, 'POST', '/rooms/join', { token });
    const expense = await room.expense(asha, 'Milk', 5000, '2026-01-02');

    const paths = [
      'expenses', `expenses/${expense.id}`, 'categories', 'settlements', 'settlements/2026-11', 'balances', 'payments', 'services/configs',
      'water-deliveries', 'reports/monthly', 'reports/comparison', 'reports/overview', 'activity', 'notifications', 'rent/history', 'close-check',
    ];
    for (const path of paths) {
      for (const person of [outsider, waiting]) {
        expect((await api.call(person, 'GET', `${room.base}/${path}`)).status, path).toBe(403);
      }
      expect((await api.call(asha, 'GET', `${room.base}/${path}`)).status, path).toBe(200);
    }
    expect((await api.call(null, 'GET', `${room.base}/expenses`)).status).toBe(401);
    expect((await api.call(asha, 'GET', '/rooms/not-a-uuid/expenses')).status).toBe(404);
  });

  it("can't reach another room's data by id", async () => {
    const mine = await api.room(['Asha']);
    const theirs = await api.room(['Bala']);
    const expense = await theirs.expense(theirs.people[0], 'Secret', 5000, '2026-01-02');
    const [asha] = mine.people;
    expect((await api.call(asha, 'GET', `${mine.base}/expenses/${expense.id}`)).status).toBe(404);
    expect((await api.call(asha, 'DELETE', `${mine.base}/expenses/${expense.id}`)).status).toBe(404);
    const wrongCategory = await api.call(asha, 'POST', `${mine.base}/expenses`, {
      name: 'Milk', amountPaise: 100, categoryId: theirs.category('Gas'), paidByUserId: asha.id, expenseDate: '2026-01-02',
    });
    expect(wrongCategory.status).toBe(400);
  });
});

describe('membership', () => {
  it('invites with a link the app can open, and allows one room at a time', async () => {
    const room = await api.room(['Asha', 'Bala']);
    const other = await api.room(['Chitra']);
    const invite = await api.ok(other.people[0], 'POST', `${other.base}/invite`);
    expect(invite.inviteUrl).toBe(`pgexpense://join-room?token=${invite.token}`);
    expect((await api.call(room.people[1], 'POST', '/rooms/join', { token: invite.token })).status).toBe(409);
    expect((await api.call(room.people[1], 'POST', '/rooms', { name: 'Second', monthlyRentPaise: 100 })).status).toBe(409);
    expect((await api.call(room.people[1], 'POST', `${room.base}/invite`)).status).toBe(403);
  });

  it('shows a waiting request and lets the person withdraw it', async () => {
    const room = await api.room(['Asha']);
    const person = await api.person('Bala');
    const { token } = await api.ok(room.people[0], 'POST', `${room.base}/invite`);
    await api.ok(person, 'POST', '/rooms/join', { token });
    expect(await api.ok(person, 'GET', '/rooms/current')).toEqual({ hasRoom: false, pendingRequest: { roomId: room.id, roomName: 'Test flat' } });
    await api.ok(person, 'POST', `${room.base}/leave`);
    expect((await api.ok(person, 'GET', '/rooms/current')).pendingRequest).toBeNull();
  });

  it('makes the admin and collector hand over before leaving', async () => {
    const room = await api.room(['Asha', 'Bala', 'Chitra']);
    const [asha, bala, chitra] = room.people;
    expect((await api.call(asha, 'POST', `${room.base}/leave`)).status).toBe(400);
    await api.ok(asha, 'POST', `${room.base}/transfer-admin`, { newAdminUserId: bala.id });
    expect((await api.call(asha, 'POST', `${room.base}/leave`)).status).toBe(400); // still the collector
    await api.ok(bala, 'PATCH', `${room.base}/collector`, { collectorUserId: chitra.id });
    await api.ok(asha, 'POST', `${room.base}/leave`);
    expect((await api.call(asha, 'GET', `${room.base}/expenses`)).status).toBe(403);
    const current = await api.ok(bala, 'GET', '/rooms/current');
    expect(current).toMatchObject({ isAdmin: true, isCollector: false });
    expect(current.departedMembers.map((m: any) => m.name)).toEqual(['Asha']);
  });

  it('closes to read-only, frees members to join elsewhere, and reopens', async () => {
    const room = await api.room(['Asha', 'Bala']);
    const [asha, bala] = room.people;
    await room.expense(asha, 'Milk', 5000, '2026-01-02');
    expect((await api.call(asha, 'POST', `${room.base}/close`, {})).body.requiresForce).toBe(true);
    await api.ok(asha, 'POST', `${room.base}/close`, { force: true });

    expect((await api.ok(bala, 'GET', `${room.base}/expenses`)).totalCount).toBe(1);
    const write = await api.call(bala, 'POST', `${room.base}/expenses`, { name: 'Tea', amountPaise: 100, categoryId: room.category('Gas'), paidByUserId: bala.id, expenseDate: '2026-01-02' });
    expect(write.status).toBe(403);

    await api.ok(bala, 'POST', '/rooms', { name: 'New flat', monthlyRentPaise: 100 });
    expect((await api.ok(bala, 'GET', '/rooms/current')).room.name).toBe('New flat');
    await api.ok(asha, 'POST', `${room.base}/reopen`);
    expect((await api.ok(asha, 'GET', '/rooms/current')).activeMembers.map((m: any) => m.name)).toEqual(['Asha']);
  });
});

describe('categories, water and settings', () => {
  it('disables used categories and deletes unused ones', async () => {
    const room = await api.room(['Asha', 'Bala']);
    const [asha, bala] = room.people;
    const path = `${room.base}/categories`;
    const { category } = await api.ok(asha, 'POST', path, { name: 'Pets' });
    expect((await api.call(asha, 'POST', path, { name: 'pets' })).status).toBe(409);
    expect((await api.call(bala, 'POST', path, { name: 'Plants' })).status).toBe(403);
    expect((await api.ok(asha, 'DELETE', `${path}/${category.id}`)).action).toBe('deleted');
    await room.expense(asha, 'Milk', 5000, '2026-01-02');
    expect((await api.ok(asha, 'DELETE', `${path}/${room.category('Groceries')}`)).action).toBe('disabled');
    expect((await api.call(asha, 'PATCH', `${path}/${room.category('Rent')}`, { name: 'Hire' })).status).toBe(400);
  });

  it('records water at the price in force, once per tap, never in the future', async () => {
    setToday('2026-11-12', '19:00');
    const room = await api.room(['Asha', 'Bala'], { since: '2026-10-01' });
    const [asha, bala] = room.people;
    const log = (body: object) => api.call(bala, 'POST', `${room.base}/water-deliveries`, { idempotencyKey: key(), ...body });
    expect((await log({})).status).toBe(400); // no price yet
    const price = (pricePaise: number, effectiveFrom: string) => api.ok(asha, 'PUT', `${room.base}/services/configs`, { serviceType: 'water', pricePaise, effectiveFrom });
    await price(4000, '2026-10-01');
    await price(5000, '2026-11-12');

    const idempotencyKey = key();
    expect((await log({ idempotencyKey })).status).toBe(201);
    expect((await log({ idempotencyKey })).status).toBe(200);
    expect((await log({ deliveryDate: '2026-11-11', deliveryTime: '09:00' })).body.delivery.pricePaise).toBe(4000);
    expect((await log({ deliveryDate: '2026-11-13', deliveryTime: '09:00' })).status).toBe(400);
    expect((await log({ deliveryDate: '2026-11-12', deliveryTime: '19:30' })).status).toBe(400);

    const list = await api.ok(bala, 'GET', `${room.base}/water-deliveries?period=2026-11`);
    expect(list).toMatchObject({ count: 2, totalPaise: 9000 });
    await api.ok(asha, 'DELETE', `${room.base}/water-deliveries/${list.deliveries[0].id}`);
    expect((await api.ok(bala, 'GET', `${room.base}/water-deliveries?period=2026-11`)).totalPaise).toBe(4000);
  });

  it('refunds a settled water delivery that is removed', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala'], { since: '2026-10-01' });
    const [asha] = room.people;
    await api.ok(asha, 'PUT', `${room.base}/services/configs`, { serviceType: 'water', pricePaise: 4000, effectiveFrom: '2026-10-01' });
    const { delivery } = await api.ok(asha, 'POST', `${room.base}/water-deliveries`, { deliveryDate: '2026-10-05', deliveryTime: '09:00', idempotencyKey: key() });
    await room.finalize('2026-11');
    await api.ok(asha, 'DELETE', `${room.base}/water-deliveries/${delivery.id}`);
    expect((await room.settlement('2026-12')).settlement.totalAdjustmentsPaise).toBe(-4000);
  });

  it('sends no notifications while they are off, and tracks what was read', async () => {
    const room = await api.room(['Asha', 'Bala']);
    const [asha, bala] = room.people;
    const inbox = () => api.ok(bala, 'GET', `${room.base}/notifications`);
    await room.expense(asha, 'Milk', 5000, '2026-01-02');
    expect((await inbox()).unreadCount).toBe(2); // approval and milk
    await api.ok(bala, 'POST', `${room.base}/notifications/read`);
    expect((await inbox()).unreadCount).toBe(0);
    await api.ok(asha, 'PATCH', room.base, { notificationsEnabled: false });
    await room.expense(asha, 'Bread', 4000, '2026-01-02');
    expect((await inbox()).unreadCount).toBe(0);
    expect((await api.call(asha, 'PATCH', room.base, { monthlyRentPaise: 1 })).status).toBe(400);
  });
});

describe('reports and history', () => {
  it('reports spending by calendar month and compares two months', async () => {
    setToday('2026-11-20');
    const room = await api.room(['Asha', 'Bala'], { rentPaise: 1000000, since: '2026-10-01' });
    const [asha, bala] = room.people;
    await room.expense(asha, 'October food', 1800000, '2026-10-05');
    await room.expense(bala, 'November food', 2100000, '2026-11-05');
    await room.expense(bala, 'Dinner', 50000, '2026-11-06', { settlementPreference: 'immediate', categoryId: room.category('Other') });
    const comparison = await api.ok(asha, 'GET', `${room.base}/reports/comparison?basePeriod=2026-10&comparePeriod=2026-11`);
    expect(comparison.spending).toEqual({ differencePaise: 350000, percentage: 19.4 }); // the PRD's example
    const { report } = await api.ok(asha, 'GET', `${room.base}/reports/monthly?period=2026-11`);
    expect(report.categories.map((x: any) => [x.name, x.amountPaise])).toEqual([['Groceries', 2100000], ['Other', 50000]]);
    expect(report.settlement.settlement.totalExpensesPaise).toBe(1800000);
    expect((await api.ok(asha, 'GET', `${room.base}/reports/overview`)).months).toHaveLength(6);
  });

  it('logs who did what and what changed', async () => {
    const room = await api.room(['Asha', 'Bala']);
    const [asha, bala] = room.people;
    const milk = await room.expense(asha, 'Milk', 5000, '2026-01-02');
    await api.ok(bala, 'PATCH', `${room.base}/expenses/${milk.id}`, { amountPaise: 5550 });
    const { activities, filterCounts } = await api.ok(asha, 'GET', `${room.base}/activity?filter=expenses`);
    expect(activities.map((a: any) => [a.userName, a.title, a.description])).toEqual([
      ['Bala', 'Edited Milk', '₹50 to ₹55.50'],
      ['Asha', 'Added Milk', '₹50, paid by Asha'],
    ]);
    expect(filterCounts.expenses).toBe(2);
  });

  it('rejects bad input with a clear message', async () => {
    const room = await api.room(['Asha']);
    const [asha] = room.people;
    const add = (extra: object) =>
      api.call(asha, 'POST', `${room.base}/expenses`, { name: 'Milk', amountPaise: 100, categoryId: room.category('Gas'), paidByUserId: asha.id, expenseDate: '2026-01-02', ...extra });
    expect((await add({ amountPaise: 10.5 })).status).toBe(400);
    expect((await add({ amountPaise: 0 })).body.error).toBe('Amount must be more than ₹0');
    expect((await add({ expenseDate: '2026-02-31' })).status).toBe(400);
    expect((await add({ expenseDate: '2999-01-01' })).status).toBe(400);
    expect((await add({ billingPeriodStart: '2026-02-01', billingPeriodEnd: '2026-01-01' })).status).toBe(400);
  });
});
