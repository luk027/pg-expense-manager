import { useRouter, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { BalanceCard } from '../../components/BalanceCard';
import { Avatar, Banner, Button, Group, IconBadge, IconButton, ListItem, Pill, QueryView, Screen, Skeleton, Text, Touchable, Icon, type IconName } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useRoom } from '../../hooks/useRoom';
import { useBalances, useMonthReport, useNotifications, usePayments, useSettlement } from '../../hooks/useRoomData';
import { currentPeriod, formatMonth } from '../../lib/dates';
import { formatPaise } from '../../lib/money';
import { useTheme } from '../../lib/theme';
import { radius, space } from '../../lib/tokens';
import type { MemberBalance } from '../../lib/types';

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { room, isAdmin, isCollector, isClosed, pendingMembers } = useRoom();
  const period = currentPeriod();
  const balances = useBalances();
  const settlement = useSettlement(period);
  const report = useMonthReport(period);
  const { data: payments } = usePayments();
  const { data: inbox } = useNotifications();

  const toConfirm = payments?.payments.filter((p) => p.status === 'sent') ?? [];
  const landlordDue = settlement.data?.isFinalized ? settlement.data.landlord.remainingPaise : 0;
  const top = {
    data: balances.data && settlement.data ? { balances: balances.data.members, thisMonth: settlement.data } : undefined,
    error: balances.error ?? settlement.error,
    refetch: () => Promise.all([balances.refetch(), settlement.refetch()]),
  };

  return (
    <Screen
      title={room?.name ?? ''}
      tab
      actions={<IconButton icon="bell-outline" label="Notifications" tonal count={inbox?.unreadCount} onPress={() => router.push('/notifications')} />}
    >
      {isClosed && (
        <Banner icon="archive" tone="neutral">
          This room is closed. You can look, but not change anything.
        </Banner>
      )}
      <QueryView query={top} loading={<Skeleton height={236} corner={radius.hero} />}>
        {(data) => <BalanceCard {...data} />}
      </QueryView>

      <Group>
        {isCollector && toConfirm.length > 0 ? (
          <ListItem
            title={toConfirm.length === 1 ? '1 payment to confirm' : `${toConfirm.length} payments to confirm`}
            subtitle={formatPaise(toConfirm.reduce((sum, p) => sum + p.amountPaise, 0))}
            leading={<IconBadge name="cash-check" tone="warning" />}
            onPress={() => router.push('/collector-confirmations')}
          />
        ) : null}
        {isAdmin && pendingMembers.length > 0 ? (
          <ListItem
            title={pendingMembers.length === 1 ? `${pendingMembers[0].name} wants to join` : `${pendingMembers.length} people want to join`}
            leading={<IconBadge name="account-plus" tone="warning" />}
            onPress={() => router.push('/room')}
          />
        ) : null}
        {isCollector && landlordDue > 0 && !isClosed ? (
          <ListItem
            title="Pay the landlord"
            subtitle={`${formatPaise(landlordDue)} left for ${formatMonth(period)}`}
            leading={<IconBadge name="home-variant" tone="warning" />}
            onPress={() => router.push({ pathname: '/pay-landlord', params: { period } })}
          />
        ) : null}
      </Group>

      <View style={styles.grid}>
        {!isClosed && <ActionTile icon="plus" label="Add expense" href="/add-expense" position={0} />}
        {!isClosed && <ActionTile icon="water" label="Water delivery" href="/water-delivery" position={1} />}
        <ActionTile icon="history" label="Payments" href="/payment-history" position={isClosed ? 4 : 2} />
        <ActionTile icon="chart-bar" label="Reports" href="/reports" position={isClosed ? 5 : 3} />
      </View>

      <QueryView query={report} loading={<Skeleton height={160} />}>
        {({ report: month }) => (
          <Group title={formatMonth(period)}>
            <ListItem title="Spent so far" subtitle={spendingNote(month.expenseCount, month.waterCount)} leading={<IconBadge name="receipt-text" />} trailing={<Text variant="title">{formatPaise(month.spendingPaise)}</Text>} />
            <ListItem title="Rent" subtitle="Split equally" leading={<IconBadge name="home-variant" />} trailing={<Text variant="title">{formatPaise(month.rentPaise)}</Text>} />
          </Group>
        )}
      </QueryView>

      {balances.data && (
        <Group title="Roommates" action={<Button title="Settlement" variant="text" onPress={() => router.push('/settlement')} />}>
          {balances.data.members.map((member) => (
            <ListItem
              key={member.userId}
              title={member.userId === user?.id ? `${member.name} (you)` : member.name}
              subtitle={balanceText(member)}
              leading={<Avatar name={member.name} highlighted={member.userId === user?.id} />}
              trailing={<BalancePill member={member} />}
            />
          ))}
        </Group>
      )}
    </Screen>
  );
}

function spendingNote(expenses: number, deliveries: number): string {
  const parts = [`${expenses} ${expenses === 1 ? 'expense' : 'expenses'}`];
  if (deliveries > 0) parts.push(`${deliveries} water ${deliveries === 1 ? 'delivery' : 'deliveries'}`);
  return parts.join(', ');
}

function balanceText(member: MemberBalance): string {
  const left = member.isActive ? '' : 'Left the room. ';
  if (member.owedPaise > 0) return `${left}Owes ${formatPaise(member.owedPaise)}`;
  if (member.creditPaise > 0) return `${left}Gets back ${formatPaise(member.creditPaise)}`;
  return 'Nothing to pay';
}

function BalancePill({ member }: { member: MemberBalance }) {
  if (member.items.some((i) => i.remainingPaise > 0 && !i.pendingPaymentId)) return <Pill label="Due" icon="alert-circle-outline" tone="danger" />;
  if (member.owedPaise > 0) return <Pill label="Awaiting" icon="clock-outline" tone="warning" />;
  if (member.creditPaise > 0) return <Pill label="Credit" icon="plus" tone="success" />;
  return <Pill label="Settled" icon="check" tone="success" />;
}

/** Positions 0-3 are the corners of a 2x2 block. 4 and 5 are the ends of a single row. */
function ActionTile({ icon, label, href, position }: { icon: IconName; label: string; href: Href; position: number }) {
  const router = useRouter();
  const { colors } = useTheme();
  const big = radius.group;
  const small = radius.inner;
  const isRow = position > 3;
  const left = position % 2 === 0;
  const topRow = position < 2;
  return (
    <View
      style={[
        styles.tile,
        {
          borderTopLeftRadius: left && (isRow || topRow) ? big : small,
          borderTopRightRadius: !left && (isRow || topRow) ? big : small,
          borderBottomLeftRadius: left && (isRow || !topRow) ? big : small,
          borderBottomRightRadius: !left && (isRow || !topRow) ? big : small,
        },
      ]}
    >
      <Touchable corner={0} pressedCorner={big} onPress={() => router.push(href)} style={[styles.tileButton, { backgroundColor: colors.secondarySoft }]}>
        <Icon name={icon} color={colors.onSecondarySoft} />
        <Text variant="label" style={{ color: colors.onSecondarySoft }}>
          {label}
        </Text>
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  tile: { flexGrow: 1, flexBasis: '48%', overflow: 'hidden' },
  tileButton: { padding: space.lg, gap: space.sm, minHeight: 84, justifyContent: 'center' },
});
