import { useLocalSearchParams } from 'expo-router';
import { ExpenseForm } from '../components/ExpenseForm';
import { QueryView, Screen } from '../components/ui';
import { useAction } from '../hooks/useAction';
import { useLeave } from '../hooks/useLeave';
import { useRoom } from '../hooks/useRoom';
import { useExpense } from '../hooks/useRoomData';
import { api } from '../lib/api';
import type { ExpenseInput } from '../lib/types';

export default function EditExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { room } = useRoom();
  const leave = useLeave();
  const query = useExpense(id);
  const save = useAction((input: ExpenseInput) => api.patch(`/rooms/${room!.id}/expenses/${id}`, input), { success: 'Changes saved', onSuccess: leave });

  if (query.data) {
    return <ExpenseForm title="Edit expense" submitLabel="Save changes" expense={query.data.expense} isPending={save.isPending} onSubmit={(input) => void save.run(input)} />;
  }
  return (
    <Screen title="Edit expense" leave="close">
      <QueryView query={query}>{() => null}</QueryView>
    </Screen>
  );
}
