import * as Crypto from 'expo-crypto';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar, Button, EmptyState, Group, IconBadge, ListItem, Pill, QueryView, Screen, Segmented, Text, type BadgeTone, type IconName } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useFeedback } from '../context/FeedbackContext';
import { useAction } from '../hooks/useAction';
import { useRoom } from '../hooks/useRoom';
import { useBalances, usePayments } from '../hooks/useRoomData';
import { api } from '../lib/api';
import { dateOf, formatDate, formatPeriod, formatTimestamp } from '../lib/dates';
import { formatPaise } from '../lib/money';
import { space } from '../lib/tokens';
import type { BalanceItem, MemberBalance, Payment, PaymentMethod } from '../lib/types';

const STATUS: Record<Payment['status'], { label: string; icon: IconName; tone: BadgeTone }> = {
  sent: { label: 'Awaiting', icon: 'clock-outline', tone: 'warning' },
  confirmed: { label: 'Confirmed', icon: 'check', tone: 'success' },
  cancelled: { label: 'Cancelled', icon: 'close', tone: 'neutral' },
  reversed: { label: 'Reversed', icon: 'undo', tone: 'danger' },
};

export default function PaymentHistoryScreen() {
  const { user } = useAuth();
  const { room, isCollector, isClosed } = useRoom();
  const { confirm } = useFeedback();
  const [view, setView] = useState<'roommates' | 'landlord'>('roommates');
  const query = usePayments();
  const { data: balances } = useBalances();
  const path = `/rooms/${room?.id}/payments`;
  const cancel = useAction((p: Payment) => api.post(`${path}/${p.id}/cancel`), { success: 'Payment cancelled' });
  const reverse = useAction((p: Payment, reason: string) => api.post(`${path}/${p.id}/reverse`, { reason }), { success: 'Payment reversed' });
  const recordFor = useAction(
    (member: MemberBalance, item: BalanceItem, method: PaymentMethod) =>
      api.post(path, { settlementId: item.settlementId, amountPaise: item.remainingPaise, payerUserId: member.userId, method, idempotencyKey: Crypto.randomUUID() }),
    { success: 'Payment recorded' }
  );

  const askCancel = async (p: Payment) => {
    if ((await confirm({ title: 'Cancel this payment?', message: `${formatPaise(p.amountPaise)} becomes due again.`, confirmLabel: 'Cancel payment', destructive: true })) !== null) void cancel.run(p);
  };
  const askReverse = async (p: Payment) => {
    const reason = await confirm({
      title: `Reverse ${formatPaise(Math.abs(p.amountPaise))}?`,
      message: p.amountPaise < 0 ? `${p.payerName} is in credit again, and everyone is told why.` : `${p.payerName} will owe it again, and everyone is told why.`,
      confirmLabel: 'Reverse',
      destructive: true,
      input: { label: 'Reason', minLength: 3 },
    });
    if (reason) void reverse.run(p, reason);
  };
  const askRecord = async (member: MemberBalance, item: BalanceItem, method: PaymentMethod) => {
    const isPayback = item.remainingPaise < 0;
    const amount = formatPaise(Math.abs(item.remainingPaise));
    const name = member.userId === user?.id ? 'yourself' : member.name;
    const answer = await confirm({
      title: isPayback ? `Paid back ${amount} to ${name}?` : `Did ${member.name} pay ${amount}?`,
      message: `This clears ${item.title}. Recorded as ${method === 'upi' ? 'UPI' : 'cash'}.`,
      confirmLabel: 'Yes, record it',
    });
    if (answer !== null) void recordFor.run(member, item, method);
  };

  // What only the collector can record: money owed by people who moved out, and credits to pay back.
  const toRecord =
    isCollector && !isClosed
      ? (balances?.members ?? []).flatMap((member) =>
          member.items.filter((i) => !i.pendingPaymentId && (i.remainingPaise < 0 || !member.isActive)).map((item) => ({ member, item }))
        )
      : [];

  return (
    <Screen title="Payments" leave="back">
      <Segmented
        label="Which payments"
        options={[
          { value: 'roommates', label: 'From roommates' },
          { value: 'landlord', label: 'To landlord' },
        ]}
        value={view}
        onChange={setView}
      />
      <QueryView query={query}>
        {({ payments, landlordPayments }) => {
          if (view === 'landlord') {
            if (landlordPayments.length === 0) return <EmptyState icon="home-variant" title="No rent recorded yet" message="Rent the collector pays to the landlord appears here." />;
            return (
              <Group>
                {landlordPayments.map((p) => (
                  <ListItem
                    key={p.id}
                    title={p.period ? `${formatPeriod(p.period)} rent` : 'Rent'}
                    subtitle={`${p.paidByName}, ${formatDate(dateOf(p.paidAt))}, ${p.method === 'upi' ? 'UPI' : 'cash'}`}
                    leading={<IconBadge name="home-variant" />}
                    trailing={<Text variant="subtitle">{formatPaise(p.amountPaise)}</Text>}
                  />
                ))}
              </Group>
            );
          }
          return (
            <>
              <Group title="For you to record">
                {toRecord.map(({ member, item }) => (
                  <ListItem
                    key={item.settlementId + member.userId}
                    title={member.userId === user?.id ? 'You' : member.name}
                    subtitle={`${item.remainingPaise < 0 ? 'Pay back' : 'Moved out, still owes'}\n${item.title}`}
                    leading={<Avatar name={member.name} />}
                    trailing={<Text variant="subtitle">{formatPaise(Math.abs(item.remainingPaise))}</Text>}
                    footer={
                      <View style={styles.record}>
                        <Button title="Paid by UPI" variant="tonal" style={styles.recordButton} onPress={() => void askRecord(member, item, 'upi')} />
                        <Button title="Paid in cash" variant="tonal" style={styles.recordButton} onPress={() => void askRecord(member, item, 'cash')} />
                      </View>
                    }
                  />
                ))}
              </Group>
              {payments.length === 0 ? (
                <EmptyState icon="cash" title="No payments yet" message="Payments start once a settlement is finalized." />
              ) : (
                <Group>
                  {payments.map((p) => (
                    <ListItem
                      key={p.id}
                      title={p.payerUserId === user?.id ? 'You' : p.payerName}
                      subtitle={`${p.amountPaise < 0 ? 'Paid back by the collector\n' : ''}${p.settlementTitle}\n${p.method === 'upi' ? 'UPI' : 'Cash'}, ${formatTimestamp(p.sentAt)}${p.reversalReason ? `\nReason: ${p.reversalReason}` : ''}`}
                      leading={<Avatar name={p.payerName} highlighted={p.payerUserId === user?.id} />}
                      trailing={<Text variant="subtitle">{formatPaise(Math.abs(p.amountPaise))}</Text>}
                      footer={
                        <View style={styles.footer}>
                          <View>
                            <Pill {...STATUS[p.status]} />
                          </View>
                          {!isClosed && p.status === 'sent' && p.payerUserId === user?.id && <Button title="Cancel payment" variant="text" onPress={() => void askCancel(p)} />}
                          {!isClosed && p.status === 'confirmed' && isCollector && <Button title="Reverse" variant="text" onPress={() => void askReverse(p)} />}
                        </View>
                      }
                    />
                  ))}
                </Group>
              )}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  record: { flexDirection: 'row', gap: space.sm },
  recordButton: { flex: 1, paddingHorizontal: space.sm },
  // Lines the status up with the text above it, past the avatar.
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', paddingLeft: 56, marginBottom: -4 },
});
