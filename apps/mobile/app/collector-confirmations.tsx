import { Avatar, Banner, Button, EmptyState, Group, ListItem, QueryView, Screen, Text } from '../components/ui';
import { useFeedback } from '../context/FeedbackContext';
import { useAction } from '../hooks/useAction';
import { useRoom } from '../hooks/useRoom';
import { usePayments } from '../hooks/useRoomData';
import { api } from '../lib/api';
import { formatTimestamp } from '../lib/dates';
import { formatPaise } from '../lib/money';
import type { Payment } from '../lib/types';

export default function ConfirmPaymentsScreen() {
  const { room, isCollector, isClosed } = useRoom();
  const { confirm } = useFeedback();
  const query = usePayments();
  const approve = useAction((p: Payment) => api.post(`/rooms/${room!.id}/payments/${p.id}/confirm`), { success: 'Payment confirmed' });

  const ask = async (p: Payment) => {
    const answer = await confirm({
      title: `Received ${formatPaise(p.amountPaise)}?`,
      message: `Check that ${p.payerName}'s ${p.method === 'upi' ? 'UPI payment has reached your account' : 'cash is in your hands'} before you confirm.`,
      confirmLabel: 'Yes, confirm',
    });
    if (answer !== null) void approve.run(p);
  };

  return (
    <Screen title="Confirm payments" leave="back">
      {!isCollector && (
        <Banner icon="lock" tone="warning">
          Only the rent collector can confirm payments.
        </Banner>
      )}
      <QueryView query={query}>
        {({ payments }) => {
          const waiting = payments.filter((p) => p.status === 'sent');
          if (waiting.length === 0) return <EmptyState icon="cash-check" title="No payments waiting" message="When a roommate marks a payment as sent, it appears here." />;
          return (
            <Group>
              {waiting.map((p) => (
                <ListItem
                  key={p.id}
                  title={p.payerName}
                  subtitle={`${p.settlementTitle}\n${p.method === 'upi' ? 'UPI' : 'Cash'}, ${formatTimestamp(p.sentAt)}`}
                  leading={<Avatar name={p.payerName} />}
                  trailing={<Text variant="title">{formatPaise(p.amountPaise)}</Text>}
                  footer={isCollector && !isClosed && <Button title="Confirm" icon="check" loading={approve.isPending} onPress={() => void ask(p)} />}
                />
              ))}
            </Group>
          );
        }}
      </QueryView>
    </Screen>
  );
}
