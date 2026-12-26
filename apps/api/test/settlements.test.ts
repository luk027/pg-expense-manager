import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { schema } from '../src/db';
import { key, owed, setToday, setupApi, total } from './helpers';

const api = setupApi();
afterEach(() => vi.useRealTimers());

describe('monthly settlement', () => {
  it("follows the PRD example: November's settlement is November rent plus October's costs", async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala'], { rentPaise: 1000000, since: '2026-10-01' });
    const [asha, bala] = room.people;
    await api.ok(asha, 'PUT', `${room.base}/services/configs`, { serviceType: 'water', pricePaise: 4000, effectiveFrom: '2026-10-01' });
    await api.ok(asha, 'PUT', `${room.base}/services/configs`, { serviceType: 'cleaner', pricePaise: 100000, effectiveFrom: '2026-10-01' });
    await room.expense(bala, 'October groceries', 60000, '2026-10-20');
    await room.expense(asha, 'November groceries', 99999, '2026-11-02');
    for (const deliveryDate of ['2026-10-03', '2026-10-04', '2026-11-01']) {
      await api.ok(bala, 'POST', `${room.base}/water-deliveries`, { deliveryDate, deliveryTime: '09:00', idempotencyKey: key() });
    }

    const november = await room.settlement('2026-11');
    expect(november.settlement).toMatchObject({ totalRentPaise: 1000000, totalServicesPaise: 108000, totalExpensesPaise: 168000, grandTotalPaise: 1168000 });
    expect(november.statement.lineItems.map((l: any) => l.name)).toEqual(['Room rent', 'October groceries', 'Water, 2 deliveries', 'Cleaning']);
    // 5,000 rent + 840 costs each. Bala already paid 600.
    expect(owed(november)).toEqual({ Asha: 584000, Bala: 524000 });

    const december = await room.settlement('2026-12');
    expect(december.statement.lineItems.map((l: any) => l.name)).toEqual(['Room rent', 'November groceries', 'Water, 1 delivery', 'Cleaning']);
    expect(december.canFinalize).toBe(false);
  });

  it('does not charge for cleaning until the admin sets a price, and never adds rent twice', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala'], { since: '2026-10-01' });
    const november = await room.settlement('2026-11');
    expect(november.settlement.grandTotalPaise).toBe(1000000);
    const rent = await api.call(room.people[0], 'POST', `${room.base}/expenses`, {
      name: 'Rent', amountPaise: 1000000, categoryId: room.category('Rent'), paidByUserId: room.people[0].id, expenseDate: '2026-11-01',
    });
    expect(rent.status).toBe(400);
  });

  it('puts a late bill in the next open settlement, exactly once', async () => {
    setToday('2026-11-20');
    const room = await api.room(['Asha', 'Bala'], { since: '2026-10-01' });
    await room.finalize('2026-11');
    const bill = await room.expense(room.people[0], 'Late October power', 240000, '2026-11-18', { billingPeriodStart: '2026-09-01', billingPeriodEnd: '2026-10-31' });
    expect(bill).toMatchObject({ expensePeriod: '2026-10', settlementPeriod: '2026-12' });
    expect((await room.settlement('2026-11')).settlement.totalExpensesPaise).toBe(0);

    setToday('2026-12-05');
    expect((await room.settlement('2026-12')).settlement.totalExpensesPaise).toBe(240000);
    await room.finalize('2026-12');
    setToday('2027-01-05');
    expect((await room.settlement('2027-01')).settlement.totalExpensesPaise).toBe(0);
  });

  it('carries unpaid balances and credits forward once', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala'], { rentPaise: 1000, since: '2026-10-01' });
    const [asha, bala] = room.people;
    await room.expense(bala, 'Fridge', 400000, '2026-10-10');
    const november = await room.finalize('2026-11');
    expect(owed(november)).toEqual({ Asha: 200500, Bala: -199500 });

    setToday('2026-12-05');
    expect((await room.settlement('2026-12')).settlement.totalCarriedForwardPaise).toBe(1000);
    const december = await room.finalize('2026-12');
    expect(owed(december)).toEqual({ Asha: 201000, Bala: -199000 });

    // The old balance has moved, so it can't also be paid on the old settlement.
    const again = await api.call(asha, 'POST', `${room.base}/payments`, { settlementId: november.settlement.id, method: 'upi', idempotencyKey: key() });
    expect(again.status).toBe(400);
    const { members } = await api.ok(asha, 'GET', `${room.base}/balances`);
    expect(members.map((m: any) => [m.name, m.owedPaise, m.creditPaise])).toEqual([['Asha', 201000, 0], ['Bala', 0, 199000]]);
  });

  it('does not carry a balance while its payment waits for confirmation', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala'], { since: '2026-10-01' });
    const [asha, bala] = room.people;
    const november = await room.finalize('2026-11');
    const { payment } = await api.ok(bala, 'POST', `${room.base}/payments`, { settlementId: november.settlement.id, method: 'upi', idempotencyKey: key() });
    setToday('2026-12-05');
    const december = await room.finalize('2026-12');
    expect(owed(december)).toEqual({ Asha: 1000000, Bala: 500000 });
    await api.ok(asha, 'POST', `${room.base}/payments/${payment.id}/confirm`);
    expect((await room.settlement('2026-11')).memberShares.map((s: any) => s.status)).toEqual(['carried', 'paid']);
  });

  it('turns an edit or deletion after finalizing into an adjustment', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala', 'Chitra'], { rentPaise: 900000, since: '2026-10-01' });
    const [asha, bala] = room.people;
    const groceries = await room.expense(asha, 'Groceries', 30000, '2026-10-10');
    const gas = await room.expense(bala, 'Gas', 9000, '2026-10-11');
    const before = await room.finalize('2026-11');

    await api.ok(bala, 'PATCH', `${room.base}/expenses/${groceries.id}`, { amountPaise: 60000 });
    await api.ok(bala, 'DELETE', `${room.base}/expenses/${gas.id}`);
    expect(await room.settlement('2026-11')).toEqual(before);

    const december = await room.settlement('2026-12');
    const adjustments = Object.fromEntries(december.memberShares.map((s: any) => [s.userName, s.adjustmentPaise]));
    // Groceries +300: Asha paid it all and owes a third. Gas: everyone gets 30 back, Bala loses his 90 credit.
    expect(adjustments).toEqual({ Asha: 10000 - 30000 - 3000, Bala: 10000 + 9000 - 3000, Chitra: 10000 - 3000 });
    expect(december.settlement.totalAdjustmentsPaise).toBe(0);
  });

  it('splits an expense among whoever lived there at the end of its month', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala', 'Chitra'], { rentPaise: 900000, since: '2026-09-01' });
    const [asha, , chitra] = room.people;
    await room.expense(asha, 'October power', 60000, '2026-10-05');
    await api.db.update(schema.roomMembers).set({ status: 'departed', departedAt: new Date('2026-10-20T10:00:00+05:30') }).where(eq(schema.roomMembers.userId, chitra.id));

    // Chitra left on 20 October: no share of October's costs, and no November rent.
    expect(owed(await room.settlement('2026-11'))).toEqual({ Asha: 450000 + 30000 - 60000, Bala: 450000 + 30000 });
    // But a full share of October's rent.
    expect(owed(await room.settlement('2026-10')).Chitra).toBe(300000);
  });

  it('charges someone who left and came back only once', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala'], { since: '2026-10-01' });
    const [asha, bala] = room.people;
    await api.ok(bala, 'POST', `${room.base}/leave`);
    await api.addMember(room.base, asha, bala);
    expect(owed(await room.settlement('2026-11'))).toEqual({ Asha: 500000, Bala: 500000 });
  });

  it('uses the rent in force for each month and protects finalized months', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha'], { rentPaise: 1000000, since: '2026-10-01' });
    const [asha] = room.people;
    await room.finalize('2026-11');
    const change = (effectivePeriod: string) => api.call(asha, 'POST', `${room.base}/rent`, { newRentPaise: 1200000, effectivePeriod });
    expect((await change('2026-11')).status).toBe(400);
    expect((await change('2027-01')).status).toBe(201);
    expect((await room.settlement('2026-12')).settlement.totalRentPaise).toBe(1000000);
    expect((await room.settlement('2027-01')).settlement.totalRentPaise).toBe(1200000);
    expect((await api.ok(asha, 'GET', '/rooms/current')).room.monthlyRentPaise).toBe(1000000);
  });

  it('refuses to finalize twice or before the month starts', async () => {
    setToday('2026-11-30', '23:59');
    const room = await api.room(['Asha', 'Bala'], { since: '2026-10-01' });
    const [asha, bala] = room.people;
    expect((await api.call(asha, 'POST', `${room.base}/settlements/2026-12/finalize`)).status).toBe(400);
    const replies = await Promise.all([asha, bala].map((p) => api.call(p, 'POST', `${room.base}/settlements/2026-11/finalize`)));
    expect(replies.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('never gains or loses a paisa over several months of odd amounts and changes', async () => {
    setToday('2026-10-31');
    const room = await api.room(['Asha', 'Bala', 'Chitra'], { rentPaise: 1000001, since: '2026-09-01' });
    const [asha, bala, chitra] = room.people;
    await api.ok(asha, 'PUT', `${room.base}/services/configs`, { serviceType: 'cleaner', pricePaise: 100001, effectiveFrom: '2026-09-01' });
    const september = await room.expense(asha, 'September', 33331, '2026-09-10');
    await room.expense(bala, 'October', 77777, '2026-10-12');
    await room.finalize('2026-10');
    await api.ok(chitra, 'PATCH', `${room.base}/expenses/${september.id}`, { amountPaise: 10007, paidByUserId: chitra.id });
    setToday('2026-11-30');
    await room.finalize('2026-11');
    setToday('2026-12-30');
    const december = await room.finalize('2026-12');
    // Upfront payments cancel out, so all that is owed is rent and cleaning for three months.
    expect(total(december)).toBe(3 * 1000001 + 3 * 100001);
  });
});

describe('settle immediately', () => {
  it('creates a payable settlement and stays out of the monthly one', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala'], { since: '2026-10-01' });
    const [asha, bala] = room.people;
    const dinner = await room.expense(asha, 'Dinner', 80000, '2026-11-04', { settlementPreference: 'immediate' });
    const view = await api.ok(bala, 'GET', `${room.base}/settlements/by-id/${dinner.settlementId}`);
    expect(owed(view)).toEqual({ Asha: -40000, Bala: 40000 });
    expect((await room.settlement('2026-12')).settlement.totalExpensesPaise).toBe(0);

    await api.ok(bala, 'POST', `${room.base}/payments`, { settlementId: dinner.settlementId, method: 'cash', idempotencyKey: key(), amountPaise: 40000 });
  });

  it('recalculates while unpaid, then uses adjustments once someone has paid', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala'], { rentPaise: 1000, since: '2026-10-01' });
    const [asha, bala] = room.people;
    const dinner = await room.expense(asha, 'Dinner', 800000, '2026-11-04', { settlementPreference: 'immediate' });
    const path = `${room.base}/expenses/${dinner.id}`;
    await api.ok(asha, 'PATCH', path, { amountPaise: 80000 });
    const byId = () => api.ok(bala, 'GET', `${room.base}/settlements/by-id/${dinner.settlementId}`);
    expect(owed(await byId())).toEqual({ Asha: -40000, Bala: 40000 });

    await api.ok(bala, 'POST', `${room.base}/payments`, { settlementId: dinner.settlementId, method: 'upi', idempotencyKey: key() });
    await api.ok(asha, 'PATCH', path, { amountPaise: 60000 });
    expect(owed(await byId())).toEqual({ Asha: -40000, Bala: 40000 });
    const november = await room.settlement('2026-11');
    expect(november.memberShares.map((s: any) => [s.userName, s.adjustmentPaise])).toEqual([['Asha', 10000], ['Bala', -10000]]);
  });

  it('disappears when the expense is deleted before anyone pays', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala'], { since: '2026-10-01' });
    const [asha] = room.people;
    const dinner = await room.expense(asha, 'Dinner', 80000, '2026-11-04', { settlementPreference: 'immediate' });
    await api.ok(asha, 'DELETE', `${room.base}/expenses/${dinner.id}`);
    const { settlements } = await api.ok(asha, 'GET', `${room.base}/settlements`);
    expect(settlements.filter((s: any) => s.type === 'immediate')).toEqual([]);
    const { members } = await api.ok(asha, 'GET', `${room.base}/balances`);
    expect(members.every((m: any) => m.owedPaise === 0 && m.creditPaise === 0)).toBe(true);
  });
});
