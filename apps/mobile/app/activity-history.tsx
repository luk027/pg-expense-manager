import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Button, Chips, EmptyState, Group, IconBadge, ListItem, QueryView, Screen, type IconName } from '../components/ui';
import { useActivity } from '../hooks/useRoomData';
import { dateOf, formatDay, formatTime, timeOf } from '../lib/dates';
import type { Activity, ActivityFilter } from '../lib/types';

const ICONS: Record<Activity['entityType'], IconName> = {
  expense: 'receipt-text',
  payment: 'cash',
  settlement: 'scale-balance',
  water: 'water',
  room: 'home-city',
  member: 'account-group',
};

const FILTERS: { value: ActivityFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'expenses', label: 'Expenses' },
  { value: 'payments', label: 'Payments' },
  { value: 'settlements', label: 'Settlements' },
  { value: 'water', label: 'Water' },
  { value: 'room', label: 'Room' },
];

export default function ActivityScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const query = useActivity(filter);

  return (
    <Screen title="Activity" leave="back">
      <Chips label="Type" scroll options={FILTERS} value={filter} onChange={setFilter} />
      <QueryView query={query}>
        {({ pages }) => {
          const items = pages.flatMap((p) => p.activities);
          if (items.length === 0) return <EmptyState icon="history" title="Nothing here yet" />;
          const days = [...new Set(items.map((a) => dateOf(a.createdAt)))];
          return (
            <>
              {days.map((day) => (
                <Group key={day} title={formatDay(day)}>
                  {items
                    .filter((a) => dateOf(a.createdAt) === day)
                    .map((a) => (
                      <ListItem
                        key={a.id}
                        title={a.title}
                        subtitle={`${a.description}\n${a.userName}, ${formatTime(timeOf(a.createdAt))}`}
                        leading={<IconBadge name={ICONS[a.entityType]} />}
                        onPress={a.deepLink ? () => router.push(a.deepLink as Href) : undefined}
                      />
                    ))}
                </Group>
              ))}
              {query.hasNextPage && <Button title="Show older" variant="tonal" loading={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} />}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}
