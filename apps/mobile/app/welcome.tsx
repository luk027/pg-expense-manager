import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Button, Card, EmptyState, Group, IconBadge, ListItem, Screen } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAction } from '../hooks/useAction';
import { useRoom } from '../hooks/useRoom';
import { api } from '../lib/api';
import { pendingInvite } from '../lib/storage';

/** For someone who is signed in but not in a room yet. */
export default function WelcomeScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { pendingRequest } = useRoom();
  const withdraw = useAction(() => api.post(`/rooms/${pendingRequest!.roomId}/leave`), { success: 'Request withdrawn' });

  useEffect(() => {
    if (pendingRequest) return;
    void pendingInvite.get().then((token) => {
      if (token) router.push({ pathname: '/join-room', params: { token } });
    });
  }, [pendingRequest, router]);

  return (
    <Screen title={`Hi ${user?.name.split(' ')[0] ?? ''}`} tab footer={<Button title="Sign out" variant="text" onPress={() => void logout()} />}>
      {pendingRequest ? (
        <Card>
          <EmptyState
            icon="clock-outline"
            title="Waiting for approval"
            message={`The admin of ${pendingRequest.roomName} needs to approve your request. This page updates by itself.`}
            action={{ label: 'Withdraw request', onPress: () => void withdraw.run() }}
          />
        </Card>
      ) : (
        <Group title="Set up your room">
          <ListItem title="Create a room" subtitle="You'll be the admin and invite your roommates" leading={<IconBadge name="home-city" tone="primary" />} onPress={() => router.push('/create-room')} />
          <ListItem title="Join with an invite" subtitle="Use the code or link from your room's admin" leading={<IconBadge name="key-variant" tone="primary" />} onPress={() => router.push('/join-room')} />
        </Group>
      )}
    </Screen>
  );
}
