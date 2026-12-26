import * as Crypto from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { MethodPicker } from '../components/MethodPicker';
import { Avatar, Button, Card, EmptyState, Group, IconBadge, ListItem, QueryView, Screen, Text } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAction } from '../hooks/useAction';
import { useLeave } from '../hooks/useLeave';
import { useRoom } from '../hooks/useRoom';
import { useBalances } from '../hooks/useRoomData';
import { api } from '../lib/api';
import { formatPaise } from '../lib/money';
import type { BalanceItem, PaymentMethod } from '../lib/types';

/** Marks one balance as paid. Without a `settlementId`, first asks which one. */
export default function PayScreen() {
  const params = useLocalSearchParams<{ settlementId?: string }>();
  const leave = useLeave();
  const { user } = useAuth();
  const { room, collector, isCollector } = useRoom();
  const query = useBalances();
  const [chosenId, setChosenId] = useState(params.settlementId ?? null);
  const [method, setMethod] = useState<PaymentMethod>('upi');
  // One key per visit, so retrying after a lost connection can't pay twice.
  const [idempotencyKey] = useState(() => Crypto.randomUUID());

  const unpaid = query.data?.members.find((m) => m.userId === user?.id)?.items.filter((i) => i.remainingPaise > 0 && !i.pendingPaymentId) ?? [];
  const chosen = unpaid.find((i) => i.settlementId === chosenId);
  const collectorName = collector?.name ?? 'the collector';

  const pay = useAction(
    (item: BalanceItem) =>
      api.post(`/rooms/${room!.id}/payments`, { settlementId: item.settlementId, amountPaise: item.remainingPaise, method, idempotencyKey: `${idempotencyKey}:${item.settlementId}` }),
    { success: isCollector ? 'Payment recorded' : `Sent. ${collectorName} will confirm it.`, onSuccess: leave }
  );

  return (
    <Screen
      title="Pay"
      leave="close"
      footer={chosen && <Button title={isCollector ? 'Record my payment' : "I've paid this"} size="lg" loading={pay.isPending} onPress={() => void pay.run(chosen)} />}
    >
      <QueryView query={query}>
        {() => {
          if (chosen) {
            return (
              <>
                <Card>
                  <Text variant="subtitle" tone="muted">
                    {chosen.title}
                  </Text>
                  <Text variant="display" adjustsFontSizeToFit numberOfLines={1}>
                    {formatPaise(chosen.remainingPaise)}
                  </Text>
                  <Text variant="small" tone="muted">
                    The full amount, in one payment
                  </Text>
                </Card>
                {!isCollector && collector && (
                  <Group title="Send it to">
                    <ListItem title={collector.name} subtitle="Rent collector" leading={<Avatar name={collector.name} />} />
                  </Group>
                )}
                <MethodPicker value={method} onChange={setMethod} />
                <Text variant="small" tone="muted">
                  {isCollector
                    ? "You're the collector, so this is confirmed right away."
                    : method === 'upi'
                      ? `Pay ${collectorName} in your UPI app first, then tap the button. This app doesn't move money.`
                      : `Hand the cash to ${collectorName} first, then tap the button.`}
                </Text>
              </>
            );
          }
          if (unpaid.length > 0) {
            return (
              <Group title="What are you paying?">
                {unpaid.map((item) => (
                  <ListItem
                    key={item.settlementId}
                    title={item.title}
                    subtitle={formatPaise(item.remainingPaise)}
                    leading={<IconBadge name={item.type === 'monthly' ? 'calendar-month' : 'flash'} />}
                    onPress={() => setChosenId(item.settlementId)}
                  />
                ))}
              </Group>
            );
          }
          return <EmptyState icon="check" title="Nothing to pay" message="This balance is paid, or waiting to be confirmed." action={{ label: 'Close', onPress: leave }} />;
        }}
      </QueryView>
    </Screen>
  );
}
