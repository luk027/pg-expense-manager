import { ExpenseForm } from '../components/ExpenseForm';
import { useAction } from '../hooks/useAction';
import { useLeave } from '../hooks/useLeave';
import { useRoom } from '../hooks/useRoom';
import { api } from '../lib/api';
import type { ExpenseInput } from '../lib/types';

export default function AddExpenseScreen() {
  const { room } = useRoom();
  const leave = useLeave();
  const add = useAction((input: ExpenseInput) => api.post(`/rooms/${room!.id}/expenses`, input), { success: 'Expense added', onSuccess: leave });
  return <ExpenseForm title="Add expense" submitLabel="Add expense" isPending={add.isPending} onSubmit={(input) => void add.run(input)} />;
}
