import { useState } from 'react';
import { Banner, Button, Card, DataRow, DateField, Group, IconBadge, ListItem, QueryView, Screen, Segmented, Text, TextField } from '../components/ui';
import { useAction } from '../hooks/useAction';
import { useRoom } from '../hooks/useRoom';
import { useServiceConfigs } from '../hooks/useRoomData';
import { api } from '../lib/api';
import { formatDate, today } from '../lib/dates';
import { formatPaise, parseRupees } from '../lib/money';

type Service = 'water' | 'cleaner';

export default function ServicePricesScreen() {
  const { room, isAdmin, isClosed } = useRoom();
  const query = useServiceConfigs();
  const [service, setService] = useState<Service>('water');
  const [price, setPrice] = useState('');
  const [from, setFrom] = useState(today());
  const paise = parseRupees(price);
  const save = useAction(() => api.put(`/rooms/${room!.id}/services/configs`, { serviceType: service, pricePaise: paise, effectiveFrom: from }), {
    success: 'Price saved',
    onSuccess: () => setPrice(''),
  });
  const show = (value: number | null) => (value === null || value === 0 ? 'Not charged' : formatPaise(value));

  return (
    <Screen title="Service prices" leave="back">
      <QueryView query={query}>
        {({ activePrices, configs }) => (
          <>
            <Card>
              <DataRow strong label="Water" note="Each delivery" value={activePrices.waterPricePaise === null ? 'Not set' : formatPaise(activePrices.waterPricePaise)} />
              <DataRow strong label="Cleaning" note="Each month" value={show(activePrices.cleanerPricePaise)} />
            </Card>
            {isClosed ? null : isAdmin ? (
              <Card>
                <Text variant="subtitle">Change a price</Text>
                <Segmented
                  label="Service"
                  options={[
                    { value: 'water', label: 'Water', icon: 'water' },
                    { value: 'cleaner', label: 'Cleaning', icon: 'broom' },
                  ]}
                  value={service}
                  onChange={setService}
                />
                <TextField
                  label={service === 'water' ? 'Price for each delivery' : 'Price for each month'}
                  hint={service === 'cleaner' ? 'Enter 0 to stop charging for cleaning.' : undefined}
                  prefix="₹"
                  inputMode="decimal"
                  value={price}
                  onChangeText={setPrice}
                />
                <DateField label="Starts from" value={from} onChange={setFrom} />
                <Button title="Save price" disabled={paise === null || (service === 'water' && paise === 0)} loading={save.isPending} onPress={() => void save.run()} />
              </Card>
            ) : (
              <Banner icon="lock" tone="neutral">
                Only the room admin can change prices.
              </Banner>
            )}
            <Group title="Price history">
              {configs.map((c) => (
                <ListItem
                  key={c.id}
                  title={c.serviceType === 'water' ? 'Water' : 'Cleaning'}
                  subtitle={`From ${formatDate(c.effectiveFrom)}, set by ${c.setByName}`}
                  leading={<IconBadge name={c.serviceType === 'water' ? 'water' : 'broom'} />}
                  trailing={<Text variant="subtitle">{show(c.pricePaise)}</Text>}
                />
              ))}
            </Group>
          </>
        )}
      </QueryView>
    </Screen>
  );
}
