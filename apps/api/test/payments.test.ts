import { afterEach, describe, expect, it, vi } from 'vitest';
import { key, setToday, setupApi } from './helpers';

const api = setupApi();
afterEach(() => vi.useRealTimers());

async function finalizedRoom(names = ['Asha', 'Bala', 'Chitra']) {
  setToday('2026-11-05');
  const room = await api.room(names, { rentPaise: 900000, since: '2026-10-01' });
  const { settlement } = await room.finalize('2026-11');
  const pay = (who: any, extra: object = {}) =>
    api.call(who, 'POST', `${room.base}/payments`, { settlementId: settlement.id, method: 'upi', idempotencyKey: key(), ...extra });
  const act = (who: any, id: string, action: string, body?: object) => api.call(who, 'POST', `${room.base}/payments/${id}/${action}`, body);
  const share = async (name: string) => (await room.settlement('2026-11')).memberShares.find((s: any) => s.userName === name);
  return { ...room, settlementId: settlement.id as string, pay, act, share };
}

describe('payments', () => {
  it('goes from sent to confirmed, with the amount taken from the settlement', async () => {
    const room = await finalizedRoom();
    const [asha, bala] = room.people;
    const sent = await room.pay(bala);
    expect(sent.body.payment).toMatchObject({ status: 'sent', amountPaise: 300000, collectorName: 'Asha', settlementTitle: 'November 2026 settlement' });
    expect((await room.share('Bala')).status).toBe('awaiting');
    expect((await room.act(asha, sent.body.payment.id, 'confirm')).status).toBe(200);
    expect(await room.share('Bala')).toMatchObject({ status: 'paid', remainingPaise: 0 });
    expect((await room.settlement('2026-11')).collection).toEqual({ duePaise: 900000, collectedPaise: 300000, pendingPaise: 600000 });
    expect((await room.pay(bala)).status).toBe(400);
  });

  it("confirms the collector's own payment straight away", async () => {
    const room = await finalizedRoom();
    expect((await room.pay(room.people[0])).body.payment.status).toBe('confirmed');
  });

  it('rejects partial, duplicate and draft payments', async () => {
    const room = await finalizedRoom();
    const [, bala] = room.people;
    expect((await room.pay(bala, { amountPaise: 100 })).status).toBe(409);
    expect((await room.pay(bala, { settlementId: key() })).status).toBe(404);

    const idempotencyKey = key();
    const replies = await Promise.all([room.pay(bala, { idempotencyKey }), room.pay(bala, { idempotencyKey })]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(replies[0].body.payment.id).toBe(replies[1].body.payment.id);
    expect((await room.pay(bala)).status).toBe(409);
  });

  it('lets only the collector confirm and reverse, and only the payer cancel', async () => {
    const room = await finalizedRoom();
    const [asha, bala, chitra] = room.people;
    await api.ok(asha, 'PATCH', `${room.base}/collector`, { collectorUserId: chitra.id });
    const { payment } = (await room.pay(bala)).body;
    expect((await room.act(asha, payment.id, 'confirm')).status).toBe(403); // admin, but not collector
    expect((await room.act(bala, payment.id, 'confirm')).status).toBe(403);
    expect((await room.act(chitra, payment.id, 'cancel')).status).toBe(403);
    expect((await room.act(bala, payment.id, 'cancel')).status).toBe(200);
    expect((await room.act(chitra, payment.id, 'confirm')).status).toBe(409);
    expect((await room.pay(bala)).status).toBe(201);
  });

  it('needs a reason to reverse, then the balance is due again and everyone is told', async () => {
    const room = await finalizedRoom();
    const [asha, bala, chitra] = room.people;
    const { payment } = (await room.pay(bala)).body;
    await room.act(asha, payment.id, 'confirm');
    expect((await room.act(asha, payment.id, 'reverse', {})).status).toBe(400);
    expect((await room.act(asha, payment.id, 'reverse', { reason: 'Transfer failed' })).status).toBe(200);
    expect((await room.act(asha, payment.id, 'reverse', { reason: 'Again' })).status).toBe(409);
    expect(await room.share('Bala')).toMatchObject({ status: 'due', remainingPaise: 300000 });
    const { notifications } = await api.ok(chitra, 'GET', `${room.base}/notifications`);
    expect(notifications.map((n: any) => n.eventType)).toEqual(['payment_reversed', 'payment_confirmed', 'payment_sent', 'settlement_finalized', 'member_approved']);
  });

  it('lets the collector record a payment only for someone who has left', async () => {
    const room = await finalizedRoom();
    const [asha, bala, chitra] = room.people;
    expect((await room.pay(asha, { payerUserId: bala.id })).status).toBe(400);
    await api.ok(bala, 'POST', `${room.base}/leave`);
    expect((await room.pay(chitra, { payerUserId: bala.id })).status).toBe(403);
    expect((await room.pay(asha, { payerUserId: bala.id })).body.payment).toMatchObject({ status: 'confirmed', payerName: 'Bala' });
  });

  it('lets the collector pay back a credit, which then no longer carries over', async () => {
    setToday('2026-11-05');
    const room = await api.room(['Asha', 'Bala', 'Chitra'], { rentPaise: 3000, since: '2026-10-01' });
    const [asha, bala, chitra] = room.people;
    await room.expense(bala, 'Fridge', 300000, '2026-10-10');
    const { settlement } = await room.finalize('2026-11');
    const pay = (who: any, extra: object = {}) =>
      api.call(who, 'POST', `${room.base}/payments`, { settlementId: settlement.id, method: 'upi', idempotencyKey: key(), ...extra });

    expect((await pay(bala)).status).toBe(400);
    expect((await pay(chitra, { payerUserId: bala.id })).status).toBe(403);
    const { payment } = (await pay(asha, { payerUserId: bala.id })).body;
    expect(payment).toMatchObject({ amountPaise: -199000, status: 'confirmed', payerName: 'Bala' });
    const balaShare = async () => (await room.settlement('2026-11')).memberShares.find((s: any) => s.userName === 'Bala');
    expect(await balaShare()).toMatchObject({ remainingPaise: 0, status: 'settled' });
    expect((await room.settlement('2026-11')).collection.collectedPaise).toBe(0);
    expect((await pay(asha, { payerUserId: bala.id })).status).toBe(400);

    await api.ok(asha, 'POST', `${room.base}/payments/${payment.id}/reverse`, { reason: 'Sent twice' });
    expect(await balaShare()).toMatchObject({ remainingPaise: -199000, status: 'credit' });
  });

  it('tracks rent paid to the landlord and stops at the full rent', async () => {
    const room = await finalizedRoom();
    const [asha, bala] = room.people;
    const pay = (who: any, amountPaise: number) => api.call(who, 'POST', `${room.base}/landlord-payments`, { period: '2026-11', amountPaise, method: 'upi' });
    expect((await pay(bala, 900000)).status).toBe(403);
    expect((await pay(asha, 600000)).status).toBe(201);
    expect((await room.settlement('2026-11')).landlord).toEqual({ rentPaise: 900000, paidPaise: 600000, remainingPaise: 300000 });
    expect((await pay(asha, 600000)).status).toBe(400);
    expect((await pay(asha, 300000)).status).toBe(201);
  });
});
