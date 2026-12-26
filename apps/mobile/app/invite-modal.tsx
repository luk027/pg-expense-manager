import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Platform, Share } from 'react-native';
import { Button, Card, EmptyState, Screen, Skeleton, Text } from '../components/ui';
import { useFeedback } from '../context/FeedbackContext';
import { useAction } from '../hooks/useAction';
import { useRoom } from '../hooks/useRoom';
import { api } from '../lib/api';
import { dateOf, formatDate } from '../lib/dates';

interface Invite {
  token: string;
  inviteUrl: string;
  expiresAt: string;
}

export default function InviteScreen() {
  const { room } = useRoom();
  const { showSnackbar } = useFeedback();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [failed, setFailed] = useState(false);
  const { run } = useAction(() => api.post<Invite>(`/rooms/${room!.id}/invite`), { onSuccess: setInvite });

  useEffect(() => {
    void run().then((ok) => setFailed(!ok));
  }, [run]);

  const message = invite && `Join ${room?.name} on PG Expense Manager.\n\nOpen this link on your phone:\n${invite.inviteUrl}\n\nOr enter this code in the app:\n${invite.token}`;
  const copy = async () => {
    await Clipboard.setStringAsync(invite!.token);
    showSnackbar('Code copied');
  };

  return (
    <Screen
      title="Invite a roommate"
      leave="close"
      refreshable={false}
      footer={
        invite && (
          <>
            {Platform.OS !== 'web' && <Button title="Share invite" icon="share-variant" size="lg" onPress={() => void Share.share({ message: message! })} />}
            <Button title="Copy code" icon="content-copy" size="lg" variant={Platform.OS === 'web' ? 'filled' : 'tonal'} onPress={() => void copy()} />
          </>
        )
      }
    >
      {invite ? (
        <Card>
          <Text variant="label" tone="muted">
            Invite code
          </Text>
          <Text variant="title" selectable>
            {invite.token}
          </Text>
          <Text variant="small" tone="muted">
            Works until {formatDate(dateOf(invite.expiresAt))} for any number of roommates. You approve each person before they get in.
          </Text>
        </Card>
      ) : failed ? (
        <EmptyState icon="alert-circle-outline" title="Couldn't create an invite" action={{ label: 'Try again', onPress: () => void run().then((ok) => setFailed(!ok)) }} />
      ) : (
        <Skeleton height={140} />
      )}
    </Screen>
  );
}
