import { useLocalSearchParams, useRouter } from 'expo-router';
import { categoryIcon } from '../components/category-icon';
import { Avatar, Banner, Button, Card, DataRow, Group, IconBadge, IconButton, ListItem, QueryView, Screen, Text } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useFeedback } from '../context/FeedbackContext';
import { useAction } from '../hooks/useAction';
import { useLeave } from '../hooks/useLeave';
import { useRoom } from '../hooks/useRoom';
import { useExpense } from '../hooks/useRoomData';
import { api } from '../lib/api';
import { formatDate, formatDay, formatPeriod } from '../lib/dates';
import { formatPaise } from '../lib/money';
import type { Expense } from '../lib/types';

export default function ExpenseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const leave = useLeave();
  const { user } = useAuth();
  const { confirm } = useFeedback();
  const { room, isClosed } = useRoom();
  const query = useExpense(id);
  const remove = useAction(() => api.delete(`/rooms/${room!.id}/expenses/${id}`), { success: 'Expense deleted', onSuccess: leave });

  const askDelete = async (expense: Expense) => {
    const answer = await confirm({
      title: `Delete ${expense.name}?`,
      message: expense.isSettled ? 'It is already settled, so everyone gets a correction in the next settlement.' : 'It stops counting towards the settlement. The activity log keeps a record.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (answer !== null) void remove.run();
  };

  return (
    <Screen
      title="Expense"
      leave="back"
      actions={query.data && !isClosed && <IconButton icon="trash-can-outline" label="Delete expense" onPress={() => void askDelete(query.data!.expense)} />}
      footer={query.data && !isClosed && <Button title="Edit" icon="pencil" size="lg" variant="tonal" onPress={() => router.push({ pathname: '/edit-expense', params: { id } })} />}
    >
      <QueryView query={query}>
        {({ expense }) => (
          <>
            <Card>
              <IconBadge name={categoryIcon(expense.categoryName)} size={56} tone="primary" />
              <Text variant="title">{expense.name}</Text>
              <Text variant="display" adjustsFontSizeToFit numberOfLines={1}>
                {formatPaise(expense.amountPaise)}
              </Text>
              <DataRow label="Paid by" value={expense.paidByUserId === user?.id ? 'You' : expense.paidByName} />
              <DataRow label="Date" value={formatDay(expense.expenseDate)} />
              <DataRow label="Category" value={expense.categoryName} />
              {expense.billingPeriodStart && expense.billingPeriodEnd && (
                <DataRow label="Bill covers" value={`${formatDate(expense.billingPeriodStart)} to ${formatDate(expense.billingPeriodEnd)}`} />
              )}
              <DataRow label="Added by" value={expense.createdByName} />
            </Card>
            {expense.isSettled ? (
              <Banner icon="lock" tone="success">
                Already settled. Changes become a correction in the next settlement.
              </Banner>
            ) : expense.settlementPeriod ? (
              <Banner icon="calendar-month" tone="neutral">
                {`Will be settled with ${formatPeriod(expense.settlementPeriod)} rent`}
              </Banner>
            ) : null}
            <Group title={expense.isSettled ? 'Split between' : 'Split between, if nobody moves'}>
              {expense.shares.map((s) => (
                <ListItem
                  key={s.userId}
                  title={s.userId === user?.id ? `${s.userName} (you)` : s.userName}
                  leading={<Avatar name={s.userName} highlighted={s.userId === user?.id} />}
                  trailing={<Text variant="subtitle">{formatPaise(s.sharePaise)}</Text>}
                />
              ))}
            </Group>
            {expense.settlementPreference === 'immediate' && expense.settlementId && (
              <Group>
                <ListItem title="See who has paid" leading={<IconBadge name="cash" />} onPress={() => router.push({ pathname: '/statement-detail', params: { settlementId: expense.settlementId! } })} />
              </Group>
            )}
          </>
        )}
      </QueryView>
    </Screen>
  );
}
