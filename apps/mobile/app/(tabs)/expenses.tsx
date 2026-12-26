import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ExpenseRow } from '../../components/ExpenseRow';
import { Button, Card, Chips, DataRow, EmptyState, Group, MonthSwitcher, QueryView, Screen, type Option } from '../../components/ui';
import { categoryIcon } from '../../components/category-icon';
import { useAuth } from '../../context/AuthContext';
import { useRoom } from '../../hooks/useRoom';
import { useExpenses } from '../../hooks/useRoomData';
import { currentPeriod, formatDay, formatMonth } from '../../lib/dates';
import { formatPaise } from '../../lib/money';

export default function ExpensesScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isClosed } = useRoom();
  const [period, setPeriod] = useState(currentPeriod());
  const [category, setCategory] = useState('all');
  const query = useExpenses(period);
  const add = () => router.push('/add-expense');

  return (
    <Screen title="Expenses" tab floating={isClosed ? undefined : <Button title="Add expense" icon="plus" size="lg" onPress={add} />}>
      <MonthSwitcher
        period={period}
        onChange={(next) => {
          setPeriod(next);
          setCategory('all');
        }}
      />
      <QueryView query={query}>
        {({ expenses }) => {
          if (expenses.length === 0) {
            return (
              <EmptyState
                icon="receipt-text-outline"
                title={`No expenses in ${formatMonth(period)}`}
                message="Groceries, bills and repairs you add here are split equally."
                action={isClosed ? undefined : { label: 'Add an expense', onPress: add }}
              />
            );
          }
          const names = [...new Set(expenses.map((e) => e.categoryName))].sort();
          const filters: Option<string>[] = [{ value: 'all', label: 'All' }, ...names.map((name) => ({ value: name, label: name, icon: categoryIcon(name) }))];
          const shown = expenses.filter((e) => category === 'all' || e.categoryName === category);
          const days = [...new Set(shown.map((e) => e.expenseDate))];
          return (
            <>
              {names.length > 1 && <Chips label="Category" scroll options={filters} value={category} onChange={setCategory} />}
              <Card>
                <DataRow strong label={shown.length === 1 ? '1 expense' : `${shown.length} expenses`} value={formatPaise(shown.reduce((sum, e) => sum + e.amountPaise, 0))} />
              </Card>
              {days.map((day) => (
                <Group key={day} title={formatDay(day)}>
                  {shown
                    .filter((e) => e.expenseDate === day)
                    .map((e) => (
                      <ExpenseRow key={e.id} expense={e} currentUserId={user?.id} />
                    ))}
                </Group>
              ))}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}
