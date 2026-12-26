import { useLocalSearchParams, useRouter } from 'expo-router';
import { ShareBreakdown } from '../components/ShareBreakdown';
import { Avatar, Button, Card, DataRow, Group, ListItem, QueryView, Screen, ShareStatusPill } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useRoom } from '../hooks/useRoom';
import { useSettlement, useSettlementById } from '../hooks/useRoomData';
import { currentPeriod, formatPeriod } from '../lib/dates';
import { formatPaise } from '../lib/money';
import type { LineItem } from '../lib/types';

/** Every line of one settlement: a month (`period`) or a single expense (`settlementId`). */
export default function StatementScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isClosed } = useRoom();
  const params = useLocalSearchParams<{ period?: string; settlementId?: string }>();
  const byId = useSettlementById(params.settlementId ?? null);
  const byPeriod = useSettlement(params.settlementId ? null : (params.period ?? currentPeriod()));
  const query = params.settlementId ? byId : byPeriod;

  return (
    <Screen title={query.data?.settlement.title ?? 'Statement'} subtitle={query.data && (query.data.isFinalized ? 'Finalized' : 'Draft, still changing')} leave="back">
      <QueryView query={query}>
        {(data) => {
          const { settlement } = data;
          const isSeparate = settlement.type === 'immediate';
          const mine = data.memberShares.find((s) => s.userId === user?.id);
          return (
            <>
              {mine && (
                <Card>
                  <ShareBreakdown share={mine} period={settlement.period} isSeparate={isSeparate} />
                  {mine.status === 'due' && !isClosed && (
                    <Button title={`Pay ${formatPaise(mine.remainingPaise)}`} size="lg" onPress={() => router.push({ pathname: '/pay-settlement', params: { settlementId: settlement.id! } })} />
                  )}
                </Card>
              )}
              <Group title="Items">
                {data.statement.lineItems.map((item) => (
                  <ListItem key={item.id} title={item.name} subtitle={itemNote(item)} trailing={<AmountText paise={item.totalAmountPaise} />} />
                ))}
              </Group>
              <Card>
                <DataRow strong label="Room total" value={formatPaise(settlement.grandTotalPaise)} />
              </Card>
              <Group title="Everyone's share">
                {data.memberShares.map((s) => (
                  <ListItem
                    key={s.userId}
                    title={s.userId === user?.id ? `${s.userName} (you)` : s.userName}
                    subtitle={s.expensePaidPaise > 0 ? `Share ${formatPaise(s.totalSharePaise)}, already paid ${formatPaise(s.expensePaidPaise)}` : `Share ${formatPaise(s.totalSharePaise)}`}
                    leading={<Avatar name={s.userName} highlighted={s.userId === user?.id} />}
                    trailing={<ShareStatusPill status={s.status} />}
                    footer={<DataRow strong label={s.amountOwedPaise < 0 ? 'Gets back' : 'To pay'} value={formatPaise(Math.abs(s.amountOwedPaise))} />}
                  />
                ))}
              </Group>
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

function itemNote(item: LineItem): string {
  const month = item.expensePeriod ? formatPeriod(item.expensePeriod) : '';
  if (item.type === 'expense') return `${month}, paid by ${item.paidByName}`;
  if (item.type === 'rent' || item.type === 'service') return `${month}, split equally`;
  return `From ${month}`;
}

const AmountText = ({ paise }: { paise: number }) => <DataRow strong label="" value={formatPaise(paise)} />;
