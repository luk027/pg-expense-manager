import { useState } from 'react';
import { categoryIcon } from '../components/category-icon';
import { Banner, Button, Card, Group, IconBadge, IconButton, ListItem, Screen, SwitchRow, TextField } from '../components/ui';
import { useFeedback } from '../context/FeedbackContext';
import { useAction } from '../hooks/useAction';
import { useRoom } from '../hooks/useRoom';
import { api } from '../lib/api';
import type { Category } from '../lib/types';

export default function CategoriesScreen() {
  const { room, categories, isAdmin, isClosed } = useRoom();
  const { confirm, showSnackbar } = useFeedback();
  const [name, setName] = useState('');
  const canEdit = isAdmin && !isClosed;
  const path = `/rooms/${room?.id}/categories`;

  const add = useAction(() => api.post(path, { name }), { success: 'Category added', onSuccess: () => setName('') });
  const update = useAction((c: Category, changes: { name?: string; isActive?: boolean }) => api.patch(`${path}/${c.id}`, changes));
  const remove = useAction((c: Category) => api.delete<{ action: 'disabled' | 'deleted' }>(`${path}/${c.id}`), {
    onSuccess: ({ action }) => showSnackbar(action === 'deleted' ? 'Category deleted' : 'It has expenses, so it was disabled instead'),
  });

  const rename = async (c: Category) => {
    const answer = await confirm({ title: `Rename ${c.name}`, message: 'Past expenses show the new name too.', confirmLabel: 'Rename', input: { label: 'New name', minLength: 2 } });
    if (answer) void update.run(c, { name: answer });
  };
  const askRemove = async (c: Category) => {
    if ((await confirm({ title: `Delete ${c.name}?`, confirmLabel: 'Delete', destructive: true })) !== null) void remove.run(c);
  };

  return (
    <Screen title="Categories" leave="back">
      {canEdit ? (
        <Card>
          <TextField label="New category" placeholder="Pet food" value={name} onChangeText={setName} maxLength={50} />
          <Button title="Add category" variant="tonal" disabled={name.trim().length < 2} loading={add.isPending} onPress={() => void add.run()} />
        </Card>
      ) : (
        !isClosed && (
          <Banner icon="lock" tone="neutral">
            Only the room admin can change categories.
          </Banner>
        )
      )}
      <Group title="In this room">
        {categories.map((c) =>
          c.isRent ? (
            <ListItem key={c.id} title="Rent" subtitle="Added to every settlement for you" leading={<IconBadge name="home-variant" />} />
          ) : canEdit ? (
            <SwitchRow
              key={c.id}
              title={c.name}
              subtitle={c.isActive ? undefined : 'Not available for new expenses'}
              leading={<IconBadge name={categoryIcon(c.name)} />}
              value={c.isActive}
              onChange={(isActive) => void update.run(c, { isActive })}
            />
          ) : (
            <ListItem key={c.id} title={c.name} subtitle={c.isActive ? undefined : 'Disabled'} leading={<IconBadge name={categoryIcon(c.name)} />} />
          )
        )}
      </Group>
      {canEdit && (
        <Group title="Your own categories">
          {categories
            .filter((c) => !c.isDefault)
            .map((c) => (
              <ListItem
                key={c.id}
                title={c.name}
                trailing={
                  <>
                    <IconButton icon="pencil" label={`Rename ${c.name}`} onPress={() => void rename(c)} />
                    <IconButton icon="trash-can-outline" label={`Delete ${c.name}`} onPress={() => void askRemove(c)} />
                  </>
                }
              />
            ))}
        </Group>
      )}
    </Screen>
  );
}
