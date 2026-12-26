import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useRoom } from '../hooks/useRoom';
import { currentPeriod, dueDate, formatDate, formatMonth } from '../lib/dates';
import { formatPaise } from '../lib/money';
import { useTheme } from '../lib/theme';
import { radius, space } from '../lib/tokens';
import type { MemberBalance, Settlement } from '../lib/types';
import { Button, Text } from './ui';

/** The one loud element in the app: what you owe right now, and the button to pay it. */
export function BalanceCard({ balances, thisMonth }: { balances: MemberBalance[]; thisMonth: Settlement }) {
  const router = useRouter();
  const { user } = useAuth();
  const { room, collector, isClosed } = useRoom();
  const { colors } = useTheme();
  const me = balances.find((m) => m.userId === user?.id);
  const owed = me?.items.filter((i) => i.remainingPaise > 0) ?? [];
  const unpaid = owed.filter((i) => !i.pendingPaymentId);
  const waiting = owed.filter((i) => i.pendingPaymentId);
  const sum = (items: typeof owed) => items.reduce((total, i) => total + i.remainingPaise, 0);
  // Already includes any credit or unpaid balance that carries over.
  const estimate = thisMonth.isFinalized ? undefined : thisMonth.memberShares.find((s) => s.userId === user?.id)?.amountOwedPaise;
  const period = currentPeriod();

  const view = (() => {
    if (unpaid.length > 0) {
      const [first] = unpaid;
      const due = first.type === 'monthly' ? `Due ${formatDate(dueDate(first.period, room!.settlementDay))}` : 'Due now';
      return {
        label: 'You owe',
        amount: formatPaise(sum(unpaid)),
        note: unpaid.length === 1 ? `${first.title}. ${due}.` : `${unpaid.length} balances to pay`,
        button: isClosed ? null : (
          <Button
            title={unpaid.length === 1 ? 'Pay now' : 'Choose what to pay'}
            variant="accent"
            size="lg"
            onPress={() => router.push(unpaid.length === 1 ? { pathname: '/pay-settlement', params: { settlementId: first.settlementId } } : '/pay-settlement')}
          />
        ),
      };
    }
    if (waiting.length > 0) {
      return {
        label: 'Payment sent',
        amount: formatPaise(sum(waiting)),
        note: `Waiting for ${collector?.name ?? 'the collector'} to confirm it`,
        button: <Button title="View payment" variant="onHero" size="lg" onPress={() => router.push('/payment-history')} />,
      };
    }
    const review = <Button title="See the breakdown" variant="onHero" size="lg" onPress={() => router.push('/settlement')} />;
    if (estimate !== undefined && estimate !== 0 && !isClosed) {
      return {
        label: estimate > 0 ? `Your share for ${formatMonth(period)} so far` : `You get back for ${formatMonth(period)} so far`,
        amount: formatPaise(Math.abs(estimate)),
        note: estimate > 0 ? 'Nothing to pay until the settlement is finalized' : 'You have paid more than your share',
        button: review,
      };
    }
    if (me && me.creditPaise > 0) {
      return { label: 'You get back', amount: formatPaise(me.creditPaise), note: 'The collector can pay it back, or it comes off your next settlement', button: review };
    }
    return { label: 'All settled', amount: formatPaise(0), note: 'You have nothing to pay', button: review };
  })();

  return (
    <View style={[styles.card, { backgroundColor: colors.hero }]}>
      <Text variant="subtitle" style={{ color: colors.onHeroMuted }}>
        {view.label}
      </Text>
      <Text variant="display" adjustsFontSizeToFit numberOfLines={1} style={{ color: colors.onHero }}>
        {view.amount}
      </Text>
      <Text variant="small" style={[styles.note, { color: colors.onHeroMuted }]}>
        {view.note}
      </Text>
      {view.button}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.hero, padding: space.xl },
  note: { marginBottom: space.xl },
});
