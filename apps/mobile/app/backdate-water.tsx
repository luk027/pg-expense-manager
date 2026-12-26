import * as Crypto from 'expo-crypto';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, DateField, Group, IconBadge, IconButton, ListItem, Screen, Text, TimeField } from '../components/ui';
import { useAction } from '../hooks/useAction';
import { useLeave } from '../hooks/useLeave';
import { useRoom } from '../hooks/useRoom';
import { api } from '../lib/api';
import { addDays, formatDay, formatTime, timeNow, today } from '../lib/dates';
import { space } from '../lib/tokens';

interface Entry {
  id: number;
  deliveryDate: string;
  deliveryTime: string;
}

export default function PastWaterScreen() {
  const leave = useLeave();
  const { room } = useRoom();
  const [date, setDate] = useState(addDays(today(), -1));
  const [time, setTime] = useState('09:00');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [idempotencyKey] = useState(() => Crypto.randomUUID());
  const isFuture = date === today() && time > timeNow();

  const save = useAction(
    () => api.post(`/rooms/${room!.id}/water-deliveries/bulk`, { idempotencyKey, entries: entries.map(({ deliveryDate, deliveryTime }) => ({ deliveryDate, deliveryTime })) }),
    { success: entries.length === 1 ? 'Delivery added' : `${entries.length} deliveries added`, onSuccess: leave }
  );
  const add = () => {
    setEntries([...entries, { id: Date.now(), deliveryDate: date, deliveryTime: time }].sort((a, b) => `${b.deliveryDate}${b.deliveryTime}`.localeCompare(`${a.deliveryDate}${a.deliveryTime}`)));
  };

  return (
    <Screen
      title="Past deliveries"
      leave="close"
      refreshable={false}
      footer={<Button title={entries.length > 1 ? `Save ${entries.length} deliveries` : 'Save delivery'} size="lg" disabled={entries.length === 0} loading={save.isPending} onPress={() => void save.run()} />}
    >
      <Card>
        <View style={styles.row}>
          <DateField label="Date" value={date} onChange={setDate} max={today()} />
          <TimeField label="Time" value={time} onChange={setTime} error={isFuture ? 'Not yet' : null} />
        </View>
        <Button title="Add to list" icon="plus" variant="tonal" disabled={isFuture || entries.length >= 50} onPress={add} />
      </Card>
      {entries.length === 0 ? (
        <Text variant="small" tone="muted">
          Add each delivery to the list, then save them together. Each one uses the price from its own date.
        </Text>
      ) : (
        <Group title="To save">
          {entries.map((e) => (
            <ListItem
              key={e.id}
              title={formatDay(e.deliveryDate)}
              subtitle={formatTime(e.deliveryTime)}
              leading={<IconBadge name="water" />}
              trailing={<IconButton icon="close" label="Take off the list" onPress={() => setEntries(entries.filter((x) => x.id !== e.id))} />}
            />
          ))}
        </Group>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', gap: space.md } });
