import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { MethodPicker } from '../components/MethodPicker';
import { AmountField, Banner, Button, Card, DataRow, DateField, QueryView, Screen } from '../components/ui';
import { useAction } from '../hooks/useAction';
import { useLeave } from '../hooks/useLeave';
import { useRoom } from '../hooks/useRoom';
import { useSettlement } from '../hooks/useRoomData';
import { api } from '../lib/api';
import { currentPeriod, formatMonth, today } from '../lib/dates';
import { formatPaise, paiseToInput, parseRupees } from '../lib/money';
import type { PaymentMethod } from '../lib/types';

export default function PayLandlordScreen() {
  const params = useLocalSearchParams<{ period?: string }>();
  const period = params.period ?? currentPeriod();
  const leave = useLeave();
  const { room, isCollector } = useRoom();
  const query = useSettlement(period);
  const remaining = query.data?.landlord.remainingPaise ?? 0;
  // Starts as the full amount left, until the person types something.
  const [typed, setTyped] = useState<string | null>(null);
  const amount = typed ?? (remaining > 0 ? paiseToInput(remaining) : '');
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [paidOn, setPaidOn] = useState(today());

  const paise = parseRupees(amount);
  const tooMuch = paise !== null && paise > remaining;
  const record = useAction(() => api.post(`/rooms/${room!.id}/landlord-payments`, { period, amountPaise: paise, method, paidOn }), {
    success: 'Rent payment recorded',
    onSuccess: leave,
  });

  return (
    <Screen
      title="Rent paid to landlord"
      subtitle={formatMonth(period)}
      leave="close"
      footer={<Button title="Record payment" size="lg" disabled={!isCollector || !paise || tooMuch} loading={record.isPending} onPress={() => void record.run()} />}
    >
      <QueryView query={query}>
        {({ landlord }) => (
          <>
            {!isCollector && (
              <Banner icon="lock" tone="warning">
                Only the rent collector can record this.
              </Banner>
            )}
            <AmountField label="Amount paid" value={amount} onChangeText={setTyped} error={tooMuch ? `Only ${formatPaise(remaining)} is left to pay` : null} />
            <Card>
              <DataRow label="Rent" value={formatPaise(landlord.rentPaise)} />
              <DataRow label="Already paid" value={formatPaise(landlord.paidPaise)} />
              <DataRow strong label="Left to pay" value={formatPaise(landlord.remainingPaise)} />
            </Card>
            <MethodPicker value={method} onChange={setMethod} />
            <DateField label="Paid on" value={paidOn} onChange={setPaidOn} max={today()} />
          </>
        )}
      </QueryView>
    </Screen>
  );
}
