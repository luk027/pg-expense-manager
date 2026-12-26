import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Banner, Button, Screen, TextField } from '../components/ui';
import { useFeedback } from '../context/FeedbackContext';
import { useAction } from '../hooks/useAction';
import { useGoHome } from '../hooks/useLeave';
import { useRoom } from '../hooks/useRoom';
import { api } from '../lib/api';
import { pendingInvite } from '../lib/storage';

/** Accepts either the bare code or a whole pasted invite link. */
const readCode = (text: string) => /token=([^&\s]+)/.exec(text)?.[1] ?? text.trim();

export default function JoinRoomScreen() {
  const goHome = useGoHome();
  const params = useLocalSearchParams<{ token?: string }>();
  const { showSnackbar } = useFeedback();
  const { hasRoom, isClosed } = useRoom();
  const [text, setText] = useState(params.token ?? '');
  const join = useAction(() => api.post<{ roomName: string }>('/rooms/join', { token: readCode(text) }), {
    onSuccess: ({ roomName }) => {
      showSnackbar(`Request sent to ${roomName}`);
      goHome();
    },
  });

  useEffect(() => {
    void pendingInvite.clear();
  }, []);

  return (
    <Screen title="Join a room" leave="close" refreshable={false} footer={<Button title="Ask to join" size="lg" disabled={readCode(text).length < 10} loading={join.isPending} onPress={() => void join.run()} />}>
      {hasRoom && !isClosed && (
        <Banner icon="alert-circle-outline" tone="warning">
          You can be in one room at a time. Leave your current room first.
        </Banner>
      )}
      <TextField label="Invite code or link" hint="The admin approves your request before you get in." value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} />
    </Screen>
  );
}
