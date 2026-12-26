import { useRouter, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Banner, Button, EmptyState, Group, IconBadge, ListItem, QueryView, Screen, type IconName } from '../components/ui';
import { useAction } from '../hooks/useAction';
import { useRoom } from '../hooks/useRoom';
import { useNotifications } from '../hooks/useRoomData';
import { api } from '../lib/api';
import { formatTimestamp } from '../lib/dates';
import { useTheme } from '../lib/theme';
import type { AppNotification } from '../lib/types';

function iconFor(eventType: string): IconName {
  if (eventType.startsWith('expense')) return 'receipt-text';
  if (eventType.startsWith('payment')) return 'cash';
  if (eventType.startsWith('settlement')) return 'scale-balance';
  if (eventType.startsWith('water')) return 'water';
  return 'account-group';
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { room } = useRoom();
  const query = useNotifications();
  const markRead = useAction((ids?: string[]) => api.post(`/rooms/${room!.id}/notifications/read`, { ids }));

  const open = (n: AppNotification) => {
    if (!n.read) void markRead.run([n.id]);
    router.push(n.url as Href);
  };

  return (
    <Screen title="Notifications" leave="back" actions={(query.data?.unreadCount ?? 0) > 0 && <Button title="Mark all read" variant="text" onPress={() => void markRead.run()} />}>
      {room && !room.notificationsEnabled && (
        <Banner icon="bell-outline" tone="neutral">
          Notifications are off for this room. The admin can turn them on in Settings.
        </Banner>
      )}
      <QueryView query={query}>
        {({ notifications }) =>
          notifications.length === 0 ? (
            <EmptyState icon="bell-outline" title="No notifications" message="You'll hear when a roommate adds an expense, pays, or finalizes a settlement." />
          ) : (
            <Group>
              {notifications.map((n) => (
                <ListItem
                  key={n.id}
                  title={n.title}
                  subtitle={`${n.body}\n${formatTimestamp(n.createdAt)}`}
                  leading={<IconBadge name={iconFor(n.eventType)} tone={n.read ? 'neutral' : 'primary'} />}
                  trailing={n.read ? null : <View style={[styles.dot, { backgroundColor: colors.primary }]} role="img" accessibilityLabel="New" />}
                  onPress={() => open(n)}
                />
              ))}
            </Group>
          )
        }
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({ dot: { width: 10, height: 10, borderRadius: 5 } });
