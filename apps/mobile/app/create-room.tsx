import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { AmountField, Button, Screen, TextField } from '../components/ui';
import { useAction } from '../hooks/useAction';
import { useRoom } from '../hooks/useRoom';
import { api } from '../lib/api';
import { parseRupees } from '../lib/money';

export default function CreateRoomScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [rent, setRent] = useState('');
  const rentPaise = parseRupees(rent);
  const { room } = useRoom();
  const [createdId, setCreatedId] = useState<string | null>(null);
  const create = useAction(() => api.post<{ room: { id: string } }>('/rooms', { name, monthlyRentPaise: rentPaise }), {
    success: 'Room created',
    onSuccess: (result) => setCreatedId(result.room.id),
  });
  // The room's screens only exist once the app has loaded the room, so wait for that.
  const isOpen = createdId !== null && room?.id === createdId;
  useEffect(() => {
    if (isOpen) router.replace('/');
  }, [isOpen, router]);
  const isValid = name.trim().length >= 2 && rentPaise !== null && rentPaise > 0;
  return (
    <Screen title="Create a room" leave="close" refreshable={false} footer={<Button title="Create room" size="lg" disabled={!isValid} loading={create.isPending || createdId !== null} onPress={() => void create.run()} />}>
      <AmountField label="Total monthly rent" value={rent} onChangeText={setRent} hint="For the whole room. It's split equally between roommates." />
      <TextField label="Room name" placeholder="Flat 302" value={name} onChangeText={setName} maxLength={100} />
    </Screen>
  );
}
