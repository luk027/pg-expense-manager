import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Avatar, Banner, Button, Card, DataRow, Group, ListItem, QueryView, Screen, SwitchRow, Text } from '../components/ui';
import { useAction } from '../hooks/useAction';
import { useLeave } from '../hooks/useLeave';
import { useRoom } from '../hooks/useRoom';
import { useSettlement } from '../hooks/useRoomData';
import { api } from '../lib/api';
import { addMonths, currentPeriod, formatMonth, formatPeriod } from '../lib/dates';
import { formatPaise } from '../lib/money';

export default function FinalizeScreen() {
  const params = useLocalSearchParams<{ period?: string }>();
  const period = params.period ?? currentPeriod();
  const leave = useLeave();
  const { room } = useRoom();
  const query = useSettlement(period);
  const [isChecked, setIsChecked] = useState(false);
  const finalize = useAction(() => api.post(`/rooms/${room!.id}/settlements/${period}/finalize`), {
    success: `${formatMonth(period)} finalized. Everyone can pay now.`,
    onSuccess: leave,
  });
  const costsMonth = formatMonth(addMonths(period, -1));

  return (
    <Screen
      title={`Finalize ${formatPeriod(period)}`}
      leave="close"
      footer={<Button title="Finalize settlement" icon="lock" size="lg" disabled={!isChecked || !query.data?.canFinalize} loading={finalize.isPending} onPress={() => void finalize.run()} />}
    >
      <QueryView query={query}>
        {({ settlement, memberShares, canFinalize }) => (
          <>
            {!canFinalize && (
              <Banner icon="lock" tone="warning">
                {settlement.status === 'finalized' ? 'Someone has already finalized this month.' : "This month can't be finalized yet."}
              </Banner>
            )}
            <Card>
              <DataRow label={`${formatMonth(period)} rent`} value={formatPaise(settlement.totalRentPaise)} />
              <DataRow label={`${costsMonth} expenses`} value={formatPaise(settlement.totalExpensesPaise - settlement.totalServicesPaise)} />
              {settlement.totalServicesPaise > 0 && <DataRow label={`${costsMonth} water and cleaning`} value={formatPaise(settlement.totalServicesPaise)} />}
              {settlement.totalCarriedForwardPaise !== 0 && <DataRow label="Balance from earlier" value={formatPaise(settlement.totalCarriedForwardPaise)} />}
              {settlement.totalAdjustmentsPaise !== 0 && <DataRow label="Corrections" value={formatPaise(settlement.totalAdjustmentsPaise)} />}
              <DataRow strong label="Room total" value={formatPaise(settlement.grandTotalPaise)} />
            </Card>
            <Group title="Each person's amount">
              {memberShares.map((s) => (
                <ListItem
                  key={s.userId}
                  title={s.userName}
                  subtitle={s.expensePaidPaise > 0 ? `After ${formatPaise(s.expensePaidPaise)} already paid` : undefined}
                  leading={<Avatar name={s.userName} />}
                  trailing={<Text variant="subtitle" tone={s.amountOwedPaise < 0 ? 'success' : 'default'}>{s.amountOwedPaise < 0 ? `Gets ${formatPaise(-s.amountOwedPaise)}` : formatPaise(s.amountOwedPaise)}</Text>}
                />
              ))}
            </Group>
            <Text variant="small" tone="muted">
              Bills added later, and changes to these expenses, go into the next settlement.
            </Text>
            <Group>
              <SwitchRow title="I've checked the bills" subtitle="Nothing is missing or wrong" value={isChecked} onChange={setIsChecked} />
            </Group>
          </>
        )}
      </QueryView>
    </Screen>
  );
}
