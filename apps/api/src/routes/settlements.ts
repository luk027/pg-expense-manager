import { Hono } from 'hono';
import { isValidPeriod, periodLabel } from '../lib/dates';
import { ApiError, idParam, runInBackground, type AppContext, type AppEnv } from '../lib/http';
import { formatPaise } from '../lib/money';
import { createNotifications, sendPush } from '../services/notification-service';
import { listMembers, lockOpenRoom, requireRoom } from '../services/room-service';
import { finalizeMonth, getMonthlySettlement, getSettlementById, listOpenShares, listSettlements } from '../services/settlement-service';

const settlements = new Hono<AppEnv>();

function periodParam(c: AppContext): string {
  const period = c.req.param('period') ?? '';
  if (!isValidPeriod(period)) throw new ApiError(400, 'Month must be YYYY-MM');
  return period;
}

settlements.get('/:roomId/settlements', async (c) => {
  const { room } = await requireRoom(c);
  return c.json({ settlements: await listSettlements(c.get('db'), room) });
});

/** Unpaid balances and credits across all finalized settlements, per person. */
settlements.get('/:roomId/balances', async (c) => {
  const { room } = await requireRoom(c);
  const db = c.get('db');
  const open = await listOpenShares(db, room.id);
  const seen = new Set<string>();
  const members = (await listMembers(db, room.id))
    .filter((m) => m.status !== 'pending')
    .reverse() // newest membership first, so someone who came back shows as active
    .filter((m) => !seen.has(m.userId) && seen.add(m.userId))
    .reverse()
    .map((m) => {
      const items = open.filter((s) => s.userId === m.userId);
      return {
        userId: m.userId,
        name: m.name,
        isActive: m.status !== 'departed',
        owedPaise: items.reduce((sum, s) => sum + Math.max(s.remainingPaise, 0), 0),
        creditPaise: items.reduce((sum, s) => sum + Math.max(-s.remainingPaise, 0), 0),
        items: items.map(({ shareId, userId, ...item }) => item),
      };
    })
    .filter((m) => m.isActive || m.items.length > 0);
  return c.json({ members });
});

settlements.get('/:roomId/settlements/by-id/:settlementId', async (c) => {
  const { room } = await requireRoom(c);
  return c.json(await getSettlementById(c.get('db'), room, idParam(c, 'settlementId', 'Settlement')));
});

settlements.get('/:roomId/settlements/:period', async (c) => {
  const { room } = await requireRoom(c);
  return c.json(await getMonthlySettlement(c.get('db'), room, periodParam(c)));
});

settlements.post('/:roomId/settlements/:period/finalize', async (c) => {
  const { room } = await requireRoom(c, { write: true });
  const period = periodParam(c);
  const user = c.get('user');
  const push = await c.get('db').transaction(async (tx) => {
    await lockOpenRoom(tx, room.id);
    const settlement = await finalizeMonth(tx, room, period, user);
    const total = settlement.totalRentPaise + settlement.totalExpensesPaise + settlement.totalCarriedForwardPaise + settlement.totalAdjustmentsPaise;
    return createNotifications(tx, room, user, {
      event: 'settlement_finalized',
      title: `${periodLabel(period)} settlement is ready`,
      body: `${user.name} finalized it. Room total ${formatPaise(total)}. Check your share.`,
      url: `/statement-detail?period=${period}`,
    });
  });
  runInBackground(c, sendPush(push));
  return c.json(await getMonthlySettlement(c.get('db'), room, period), 201);
});

export default settlements;
