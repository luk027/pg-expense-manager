import { useRouter } from 'expo-router';
import { formatPaise } from '../lib/money';
import type { Expense } from '../lib/types';
import { categoryIcon } from './category-icon';
import { IconBadge, ListItem, Text } from './ui';

export function ExpenseRow({ expense, currentUserId }: { expense: Expense; currentUserId?: string }) {
  const router = useRouter();
  return (
    <ListItem
      title={expense.name}
      subtitle={`Paid by ${expense.paidByUserId === currentUserId ? 'you' : expense.paidByName}${expense.settlementPreference === 'immediate' ? ', settled separately' : ''}`}
      leading={<IconBadge name={categoryIcon(expense.categoryName)} />}
      trailing={<Text variant="subtitle">{formatPaise(expense.amountPaise)}</Text>}
      onPress={() => router.push({ pathname: '/expense-detail', params: { id: expense.id } })}
    />
  );
}
