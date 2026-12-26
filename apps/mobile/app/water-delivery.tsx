import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Banner, Button, Card, EmptyState, Group, IconBadge, IconButton, ListItem, MonthSwitcher, QueryView, Screen, Text } from '../components/ui';
import { useFeedback } from '../context/FeedbackContext';
import { useAction } from '../hooks/useAction';
import { useRoom } from '../hooks/useRoom';
import { useServiceConfigs, useWaterDeliveries } from '../hooks/useRoomData';
import { api } from '../lib/api';
import { currentPeriod, formatDay, formatTime } from '../lib/dates';
import { formatPaise } from '../lib/money';
import type { WaterDelivery } from '../lib/types';

export default function WaterScreen() {
  const router = useRouter();
  const { room, isAdmin, isClosed } = useRoom();
  const { showSnackbar, confirm } = useFeedback();
  const [period, setPeriod] = useState(currentPeriod());
  const query = useWaterDeliveries(period);
  const { data: prices } = useServiceConfigs();
  const price = prices?.activePrices.waterPricePaise;
  const path = `/rooms/${room?.id}/water-deliveries`;

  const remove = useAction((id: string) => api.delete(`${path}/${id}`), { success: 'Delivery removed' });
  const log = useAction(() => api.post<{ delivery: WaterDelivery }>(path, { idempotencyKey: Crypto.randomUUID() }), {
    onSuccess: ({ delivery }) => {
      setPeriod(currentPeriod());
      showSnackbar(`Logged at ${formatTime(delivery.deliveryTime)}`, { action: { label: 'Undo', onPress: () => void remove.run(delivery.id) } });
    },
  });

  const askRemove = async (d: WaterDelivery) => {
    const answer = await confirm({
      title: 'Remove this delivery?',
      message: `${formatDay(d.deliveryDate)} at ${formatTime(d.deliveryTime)}.${d.isSettled ? ' It is already settled, so everyone gets a correction next time.' : ''}`,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (answer !== null) void remove.run(d.id);
  };

  return (
    <Screen
      title="Water delivery"
      leave="back"
      footer={
        !isClosed && (
          <>
            <Button title="Water arrived now" icon="water" size="lg" disabled={!price} loading={log.isPending} onPress={() => void log.run()} />
            <Button title="Add past deliveries" variant="text" disabled={!price} onPress={() => router.push('/backdate-water')} />
          </>
        )
      }
    >
      {price === null && (
        <Banner icon="alert-circle-outline" tone="warning" action={isAdmin ? { label: 'Set price', onPress: () => router.push('/service-config') } : undefined}>
          {isAdmin ? 'Set the price of a delivery to start logging.' : 'The room admin needs to set the price of a delivery first.'}
        </Banner>
      )}
      <MonthSwitcher period={period} onChange={setPeriod} />
      <QueryView query={query}>
        {({ deliveries, count, totalPaise }) => {
          if (count === 0) return <EmptyState icon="water" title="No deliveries this month" message="Tap the button each time water arrives." />;
          const days = [...new Set(deliveries.map((d) => d.deliveryDate))];
          return (
            <>
              <Card>
                <Text variant="small" tone="muted">
                  {count === 1 ? '1 delivery' : `${count} deliveries`}
                </Text>
                <Text variant="display">{formatPaise(totalPaise)}</Text>
                {price ? (
                  <Text variant="small" tone="muted">
                    {formatPaise(price)} each now
                  </Text>
                ) : null}
              </Card>
              {days.map((day) => (
                <Group key={day} title={formatDay(day)}>
                  {deliveries
                    .filter((d) => d.deliveryDate === day)
                    .map((d) => (
                      <ListItem
                        key={d.id}
                        title={formatTime(d.deliveryTime)}
                        subtitle={`${formatPaise(d.pricePaise)}, logged by ${d.recordedByName}`}
                        leading={<IconBadge name="water" />}
                        trailing={isClosed ? null : <IconButton icon="trash-can-outline" label={`Remove delivery at ${formatTime(d.deliveryTime)}`} onPress={() => void askRemove(d)} />}
                      />
                    ))}
                </Group>
              ))}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}
