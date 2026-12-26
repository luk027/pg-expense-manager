import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ShareBreakdown } from '../../components/ShareBreakdown';
import { Avatar, Banner, Button, Card, DataRow, EmptyState, Group, IconBadge, ListItem, MonthSwitcher, Pill, ProgressBar, QueryView, Screen, ShareStatusPill, Text } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useRoom } from '../../hooks/useRoom';
import { useSettlement, useSettlements } from '../../hooks/useRoomData';
import { addMonths, currentPeriod, dateOf, formatDate, formatMonth } from '../../lib/dates';
import { formatPaise } from '../../lib/money';

export default function SettlementScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isCollector, isClosed, collector } = useRoom();
  const [period, setPeriod] = useState(currentPeriod());
  const query = useSettlement(period);
  const { data: all } = useSettlements();
  const separate = all?.settlements.filter((s) => s.type === 'immediate' && s.period === period) ?? [];
  const olderDraft = all?.settlements.find((s) => s.status === 'draft' && s.period < currentPeriod());

  return (
    <Screen title="Settlement" tab>
      <MonthSwitcher period={period} onChange={setPeriod} max={addMonths(currentPeriod(), 1)} />
      {olderDraft && olderDraft.period !== period && !isClosed && (
        <Banner icon="alert-circle-outline" tone="warning" action={{ label: 'Open', onPress: () => setPeriod(olderDraft.period) }}>
          {`${formatMonth(olderDraft.period)} was never finalized`}
        </Banner>
      )}
      <QueryView query={query}>
        {(data) => {
          const mine = data.memberShares.find((s) => s.userId === user?.id);
          const { settlement, collection, landlord } = data;
          if (data.memberShares.length === 0) {
            return <EmptyState icon="scale-balance" title={`Nothing to settle in ${formatMonth(period)}`} />;
          }
          return (
            <>
              <Card>
                {data.isFinalized ? (
                  <Pill label={`Finalized ${settlement.finalizedAt ? formatDate(dateOf(settlement.finalizedAt)) : ''} by ${settlement.finalizedByName}`} icon="lock" tone="success" />
                ) : (
                  <Pill label={period > currentPeriod() ? 'Upcoming, still changing' : 'Draft, still changing'} icon="clock-outline" tone="warning" />
                )}
                {mine ? <ShareBreakdown share={mine} period={period} /> : <Text tone="muted">You have no share in this settlement.</Text>}
                {mine?.status === 'due' && !isClosed && (
                  <Button title={`Pay ${formatPaise(mine.remainingPaise)}`} size="lg" onPress={() => router.push({ pathname: '/pay-settlement', params: { settlementId: settlement.id! } })} />
                )}
                {mine?.status === 'awaiting' && (
                  <Banner icon="clock-outline" tone="warning">
                    {`Waiting for ${collector?.name ?? 'the collector'} to confirm your payment`}
                  </Banner>
                )}
                {data.canFinalize && <Button title="Review and finalize" size="lg" onPress={() => router.push({ pathname: '/finalize-modal', params: { period } })} />}
              </Card>

              {data.isFinalized && collection.duePaise > 0 && (
                <Card>
                  <DataRow strong label="Collected" value={`${formatPaise(collection.collectedPaise)} of ${formatPaise(collection.duePaise)}`} />
                  <ProgressBar label="Collected from roommates" value={collection.collectedPaise} total={collection.duePaise} />
                  <DataRow label={`Rent paid to landlord`} value={`${formatPaise(landlord.paidPaise)} of ${formatPaise(landlord.rentPaise)}`} />
                  {isCollector && !isClosed && landlord.remainingPaise > 0 && (
                    <Button title="Record rent paid to landlord" variant="tonal" onPress={() => router.push({ pathname: '/pay-landlord', params: { period } })} />
                  )}
                </Card>
              )}

              <Group title="Everyone's share">
                {data.memberShares.map((share) => (
                  <ListItem
                    key={share.userId}
                    title={share.userId === user?.id ? `${share.userName} (you)` : share.userName}
                    subtitle={share.amountOwedPaise < 0 ? `Gets back ${formatPaise(-share.amountOwedPaise)}` : formatPaise(share.amountOwedPaise)}
                    leading={<Avatar name={share.userName} highlighted={share.userId === user?.id} />}
                    trailing={<ShareStatusPill status={share.status} />}
                  />
                ))}
              </Group>
            </>
          );
        }}
      </QueryView>

      <Group title="Settled separately">
        {separate.map((s) => (
          <ListItem
            key={s.id}
            title={s.title}
            subtitle="Split right away"
            leading={<IconBadge name="flash" />}
            trailing={<Text variant="subtitle">{formatPaise(s.grandTotalPaise)}</Text>}
            onPress={() => router.push({ pathname: '/statement-detail', params: { settlementId: s.id! } })}
          />
        ))}
      </Group>

      <Group>
        <ListItem title="Full statement" subtitle={`Every item in ${formatMonth(period)}`} leading={<IconBadge name="file-document-outline" />} onPress={() => router.push({ pathname: '/statement-detail', params: { period } })} />
        <ListItem title="Payment history" subtitle="Sent, confirmed and reversed" leading={<IconBadge name="history" />} onPress={() => router.push('/payment-history')} />
      </Group>
    </Screen>
  );
}
