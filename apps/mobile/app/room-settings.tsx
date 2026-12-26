import { useState } from 'react';
import { Avatar, Banner, Button, Card, Chips, Group, IconBadge, ListItem, QueryView, Screen, Segmented, SwitchRow, Text, TextField } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useFeedback } from '../context/FeedbackContext';
import { useAction } from '../hooks/useAction';
import { useRoom } from '../hooks/useRoom';
import { useRentHistory } from '../hooks/useRoomData';
import { api, ApiError, errorMessage } from '../lib/api';
import { addMonths, currentPeriod, formatMonth, formatPeriod } from '../lib/dates';
import { formatPaise, parseRupees } from '../lib/money';
import type { Member } from '../lib/types';

const DUE_DAYS = ['1', '5', '10', '15', '20', '25', '31'];

export default function RoomSettingsScreen() {
  const { user } = useAuth();
  const { room, members, isAdmin, isClosed } = useRoom();
  const { confirm, showSnackbar } = useFeedback();
  const path = `/rooms/${room?.id}`;
  const canEdit = isAdmin && !isClosed;

  const update = useAction((changes: object) => api.patch(path, changes), { success: 'Saved' });
  const setCollector = useAction((m: Member) => api.patch(`${path}/collector`, { collectorUserId: m.userId }), { success: 'Rent collector changed' });
  const transfer = useAction((m: Member) => api.post(`${path}/transfer-admin`, { newAdminUserId: m.userId }), { success: 'Admin role transferred' });
  const close = useAction(() => api.post(`${path}/close`, { force: true }), { success: 'Room closed' });
  const reopen = useAction(() => api.post(`${path}/reopen`), { success: 'Room reopened' });
  if (!room) return null;

  const rename = async () => {
    const name = await confirm({ title: 'Rename room', confirmLabel: 'Rename', input: { label: 'Room name', minLength: 2 } });
    if (name) void update.run({ name });
  };
  const askCollector = async (m: Member) => {
    if (m.userId === room.collectorId) return;
    const answer = await confirm({ title: `Make ${m.name} the rent collector?`, message: 'Roommates will pay them, and only they can confirm payments.', confirmLabel: 'Change collector' });
    if (answer !== null) void setCollector.run(m);
  };
  const askTransfer = async (m: Member) => {
    const answer = await confirm({ title: `Make ${m.name} the admin?`, message: "You become a regular roommate and can't undo this yourself.", confirmLabel: 'Transfer', destructive: true });
    if (answer !== null) void transfer.run(m);
  };
  const askClose = async () => {
    try {
      const check = await api.get<{ hasUnsettledBalances: boolean; unpaidPaise: number; unpaidMembers: string[]; unsettledExpenseCount: number }>(`${path}/close-check`);
      const warnings = [
        check.unpaidPaise > 0 && `${formatPaise(check.unpaidPaise)} is unpaid by ${check.unpaidMembers.join(', ')}.`,
        check.unsettledExpenseCount > 0 && `${check.unsettledExpenseCount} expenses are not settled.`,
      ].filter(Boolean);
      const answer = await confirm({
        title: `Close ${room.name}?`,
        message: `${warnings.join(' ')} The room becomes read-only for everyone. You can reopen it later.`.trim(),
        confirmLabel: warnings.length > 0 ? 'Close anyway' : 'Close room',
        destructive: true,
      });
      if (answer !== null) void close.run();
    } catch (error) {
      showSnackbar(error instanceof ApiError ? error.message : errorMessage(error));
    }
  };

  return (
    <Screen title="Room settings" leave="back">
      {!canEdit && (
        <Banner icon="lock" tone="neutral">
          {isClosed ? 'This room is closed.' : 'Only the room admin can change these.'}
        </Banner>
      )}
      <Group>
        <ListItem title={room.name} subtitle="Room name" leading={<IconBadge name="home-city" />} onPress={canEdit ? () => void rename() : undefined} />
        <SwitchRow
          title="Notifications"
          subtitle="For everyone in the room"
          leading={<IconBadge name="bell-outline" />}
          value={room.notificationsEnabled}
          disabled={!canEdit}
          onChange={(notificationsEnabled) => void update.run({ notificationsEnabled })}
        />
      </Group>

      <RentCard canEdit={canEdit} rentPaise={room.monthlyRentPaise} path={path} />

      <Card>
        <Text variant="subtitle">Payment due date</Text>
        {canEdit ? (
          <Chips
            label="Due date"
            options={[...new Set([...DUE_DAYS, String(room.settlementDay)])].sort((a, b) => Number(a) - Number(b)).map((d) => ({ value: d, label: d === '31' ? 'Last day' : d }))}
            value={String(room.settlementDay)}
            onChange={(day) => void update.run({ settlementDay: Number(day) })}
          />
        ) : (
          <Text tone="muted">{room.settlementDay === 31 ? 'Last day of the month' : `Day ${room.settlementDay} of the month`}</Text>
        )}
        <Text variant="small" tone="muted">
          A deadline only. Anyone can pay as soon as the settlement is finalized.
        </Text>
      </Card>

      {canEdit && (
        <>
          <Card>
            <Text variant="subtitle">Rent collector</Text>
            <Chips
              label="Rent collector"
              options={members.map((m) => ({ value: m.userId, label: m.userId === user?.id ? 'You' : m.name }))}
              value={room.collectorId}
              onChange={(id) => void askCollector(members.find((m) => m.userId === id)!)}
            />
          </Card>
          <Group title="Hand over the admin role">
            {members
              .filter((m) => m.userId !== user?.id)
              .map((m) => (
                <ListItem key={m.id} title={m.name} leading={<Avatar name={m.name} />} onPress={() => void askTransfer(m)} />
              ))}
          </Group>
          <Button title="Close room" variant="danger" icon="archive" size="lg" loading={close.isPending} onPress={() => void askClose()} />
        </>
      )}
      {isAdmin && isClosed && <Button title="Reopen room" size="lg" loading={reopen.isPending} onPress={() => void reopen.run()} />}
    </Screen>
  );
}

function RentCard({ canEdit, rentPaise, path }: { canEdit: boolean; rentPaise: number; path: string }) {
  const history = useRentHistory();
  const [isEditing, setIsEditing] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const thisMonth = currentPeriod();
  const [from, setFrom] = useState(addMonths(thisMonth, 1));
  const paise = parseRupees(amount);
  const save = useAction(() => api.post(`${path}/rent`, { newRentPaise: paise, effectivePeriod: from, reason: reason.trim() || undefined }), {
    success: 'Rent updated',
    onSuccess: () => {
      setIsEditing(false);
      setAmount('');
      setReason('');
    },
  });

  return (
    <>
      <Card>
        <Text variant="subtitle">Monthly rent</Text>
        <Text variant="headline">{formatPaise(rentPaise)}</Text>
        {isEditing ? (
          <>
            <TextField label="New rent" prefix="₹" inputMode="decimal" value={amount} onChangeText={setAmount} autoFocus />
            <Segmented label="Starts" options={[thisMonth, addMonths(thisMonth, 1)].map((p) => ({ value: p, label: `From ${formatMonth(p)}` }))} value={from} onChange={setFrom} />
            <TextField label="Reason (optional)" value={reason} onChangeText={setReason} maxLength={200} />
            <Button title="Save new rent" disabled={!paise} loading={save.isPending} onPress={() => void save.run()} />
            <Button title="Cancel" variant="text" onPress={() => setIsEditing(false)} />
          </>
        ) : (
          canEdit && <Button title="Change rent" variant="tonal" onPress={() => setIsEditing(true)} />
        )}
      </Card>
      {history.data && history.data.history.length > 0 && (
        <QueryView query={history}>
          {(data) => (
            <Group title="Rent changes">
              {data.history.map((h) => (
                <ListItem
                  key={h.id}
                  title={`${formatPaise(h.previousRentPaise)} to ${formatPaise(h.newRentPaise)}`}
                  subtitle={`From ${formatPeriod(h.effectivePeriod)}, by ${h.changedByName}${h.reason ? `\n${h.reason}` : ''}`}
                  leading={<IconBadge name="home-variant" />}
                />
              ))}
            </Group>
          )}
        </QueryView>
      )}
    </>
  );
}
