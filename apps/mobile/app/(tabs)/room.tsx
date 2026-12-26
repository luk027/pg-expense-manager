import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Avatar, Banner, Button, Group, IconBadge, IconButton, ListItem, Pill, Screen, Text } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { useAction } from '../../hooks/useAction';
import { useRoom } from '../../hooks/useRoom';
import { api } from '../../lib/api';
import { dateOf, formatDate } from '../../lib/dates';
import { formatPaise } from '../../lib/money';
import { space } from '../../lib/tokens';
import type { Member } from '../../lib/types';

export default function RoomScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { confirm } = useFeedback();
  const { room, members, pendingMembers, departedMembers, pendingRequest, isAdmin, isClosed } = useRoom();
  const memberPath = (id: string) => `/rooms/${room!.id}/members/${id}`;
  const approve = useAction((m: Member) => api.post(`${memberPath(m.id)}/approve`), { success: 'Roommate added' });
  const decline = useAction((m: Member) => api.post(`${memberPath(m.id)}/remove`), { success: 'Request declined' });
  const remove = useAction((m: Member) => api.post(`${memberPath(m.id)}/remove`), { success: 'Roommate removed' });
  const leave = useAction(() => api.post(`/rooms/${room!.id}/leave`), { success: 'You left the room' });
  if (!room) return null;

  const askRemove = async (m: Member) => {
    const answer = await confirm({ title: `Remove ${m.name}?`, message: 'They lose access now. Their past expenses, payments and any unpaid balance are kept.', confirmLabel: 'Remove', destructive: true });
    if (answer !== null) void remove.run(m);
  };
  const askLeave = async () => {
    const answer = await confirm({ title: `Leave ${room.name}?`, message: 'You lose access now. Anything you still owe stays on record.', confirmLabel: 'Leave room', destructive: true });
    if (answer !== null) void leave.run();
  };

  return (
    <Screen title={room.name} subtitle={`Rent ${formatPaise(room.monthlyRentPaise)} a month`} tab>
      {isClosed && (
        <>
          <Banner icon="archive" tone="neutral">
            {`Closed ${room.closedAt ? formatDate(dateOf(room.closedAt)) : ''}. Records stay available to read.`}
          </Banner>
          {pendingRequest ? (
            <Banner icon="clock-outline" tone="warning">
              {`Waiting for ${pendingRequest.roomName} to approve your request`}
            </Banner>
          ) : (
            <Group title="Start again">
              <ListItem title="Create a new room" leading={<IconBadge name="home-city" tone="primary" />} onPress={() => router.push('/create-room')} />
              <ListItem title="Join another room" leading={<IconBadge name="key-variant" tone="primary" />} onPress={() => router.push('/join-room')} />
            </Group>
          )}
        </>
      )}

      {!isClosed && (
        <Group title="Join requests">
          {pendingMembers.map((m) => (
            <ListItem
              key={m.id}
              title={m.name}
              subtitle={m.email}
              leading={<Avatar name={m.name} />}
              trailing={null}
              footer={
                <View style={styles.buttons}>
                  <Button title="Decline" variant="tonal" onPress={() => void decline.run(m)} style={styles.button} />
                  <Button title="Approve" loading={approve.isPending} onPress={() => void approve.run(m)} style={styles.button} />
                </View>
              }
            />
          ))}
        </Group>
      )}

      <Group title="Roommates" action={isAdmin && !isClosed ? <Button title="Invite" icon="account-plus" variant="text" onPress={() => router.push('/invite-modal')} /> : undefined}>
        {members.map((m) => (
          <ListItem
            key={m.id}
            title={m.userId === user?.id ? `${m.name} (you)` : m.name}
            subtitle={m.email}
            leading={<Avatar name={m.name} highlighted={m.userId === user?.id} />}
            footer={
              m.userId === room.adminId || m.userId === room.collectorId ? (
                <View style={styles.pills}>
                  {m.userId === room.adminId && <Pill label="Admin" icon="shield-account" tone="primary" />}
                  {m.userId === room.collectorId && <Pill label="Rent collector" icon="wallet" tone="success" />}
                </View>
              ) : undefined
            }
            trailing={isAdmin && !isClosed && m.userId !== user?.id ? <IconButton icon="close" label={`Remove ${m.name}`} onPress={() => void askRemove(m)} /> : null}
          />
        ))}
      </Group>

      <Group title="Moved out">
        {departedMembers.map((m) => (
          <ListItem key={m.id} title={m.name} subtitle={m.departedAt ? `Left ${formatDate(dateOf(m.departedAt))}` : undefined} leading={<Avatar name={m.name} />} />
        ))}
      </Group>

      <Group title="Room">
        <ListItem title="Settings" subtitle="Rent, due date, collector, notifications" leading={<IconBadge name="cog" />} onPress={() => router.push('/room-settings')} />
        <ListItem title="Service prices" subtitle="Water and cleaning" leading={<IconBadge name="water" />} onPress={() => router.push('/service-config')} />
        <ListItem title="Categories" leading={<IconBadge name="tag" />} onPress={() => router.push('/category-management')} />
        <ListItem title="Activity" subtitle="Who changed what, and when" leading={<IconBadge name="history" />} onPress={() => router.push('/activity-history')} />
      </Group>

      <Group title="You">
        {!isClosed ? <ListItem title="Leave room" leading={<IconBadge name="exit-run" tone="danger" />} destructive onPress={() => void askLeave()} trailing={null} /> : null}
        <ListItem title="Sign out" subtitle={user?.email} leading={<IconBadge name="logout" />} onPress={() => void logout()} trailing={null} />
      </Group>
      <Text variant="caption" tone="muted" align="center">
        Version {Constants.expoConfig?.version}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingLeft: 56 },
  buttons: { flexDirection: 'row', gap: space.sm },
  button: { flex: 1 },
});
