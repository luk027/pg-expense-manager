import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useRoom } from '../hooks/useRoom';
import { today } from '../lib/dates';
import { formatPaise, paiseToInput, parseRupees } from '../lib/money';
import { space } from '../lib/tokens';
import type { Expense, ExpenseInput, SettlementPreference } from '../lib/types';
import { categoryIcon } from './category-icon';
import { AmountField, Button, Card, Chips, DateField, Group, Screen, Segmented, SwitchRow, Text, TextField } from './ui';

export function ExpenseForm({ title, submitLabel, expense, isPending, onSubmit }: { title: string; submitLabel: string; expense?: Expense; isPending: boolean; onSubmit: (input: ExpenseInput) => void }) {
  const { user } = useAuth();
  const { members, categories } = useRoom();
  // A disabled category stays selectable only on the expense that already uses it.
  const choices = categories.filter((c) => !c.isRent && (c.isActive || c.id === expense?.categoryId));

  const [amount, setAmount] = useState(expense ? paiseToInput(expense.amountPaise) : '');
  const [name, setName] = useState(expense?.name ?? '');
  const [categoryId, setCategoryId] = useState(expense?.categoryId ?? '');
  const [paidBy, setPaidBy] = useState(expense?.paidByUserId ?? user?.id ?? '');
  const [date, setDate] = useState(expense?.expenseDate ?? today());
  const [preference, setPreference] = useState<SettlementPreference>(expense?.settlementPreference ?? 'monthly');
  const [hasBillingPeriod, setHasBillingPeriod] = useState(Boolean(expense?.billingPeriodEnd));
  const [billingStart, setBillingStart] = useState(expense?.billingPeriodStart ?? '');
  const [billingEnd, setBillingEnd] = useState(expense?.billingPeriodEnd ?? '');
  const [showErrors, setShowErrors] = useState(false);

  const paise = parseRupees(amount);
  const errors = {
    amount: paise === null || paise <= 0 ? 'Enter an amount' : null,
    name: name.trim().length < 2 ? 'Say what it was for' : null,
    category: choices.some((c) => c.id === categoryId) ? null : 'Choose a category',
    billing: !hasBillingPeriod ? null : !billingStart || !billingEnd ? 'Choose both dates' : billingStart > billingEnd ? 'The end must be after the start' : null,
  };
  const shown = <K extends keyof typeof errors>(key: K) => (showErrors ? errors[key] : null);

  const submit = () => {
    setShowErrors(true);
    if (Object.values(errors).some(Boolean)) return;
    onSubmit({
      name: name.trim(),
      amountPaise: paise!,
      categoryId,
      paidByUserId: paidBy,
      expenseDate: date,
      settlementPreference: preference,
      billingPeriodStart: hasBillingPeriod ? billingStart : null,
      billingPeriodEnd: hasBillingPeriod ? billingEnd : null,
    });
  };

  // Someone who has left can stay as the payer of an old expense.
  const payers = members.map((m) => ({ value: m.userId, label: m.userId === user?.id ? 'You' : m.name }));
  if (expense && !payers.some((p) => p.value === expense.paidByUserId)) payers.push({ value: expense.paidByUserId, label: expense.paidByName });

  return (
    <Screen title={title} leave="close" refreshable={false} footer={<Button title={submitLabel} size="lg" loading={isPending} onPress={submit} />}>
      <AmountField
        label="Amount"
        value={amount}
        onChangeText={setAmount}
        autoFocus={!expense}
        error={shown('amount')}
        hint={paise && members.length > 0 ? `About ${formatPaise(Math.round(paise / members.length))} each for ${members.length} ${members.length === 1 ? 'person' : 'people'}` : 'Split equally between roommates'}
      />
      <TextField label="What was it for?" placeholder="Groceries, electricity bill" value={name} onChangeText={setName} maxLength={100} error={shown('name')} />

      <Card>
        <Text variant="label" tone={shown('category') ? 'danger' : 'muted'}>
          {shown('category') ?? 'Category'}
        </Text>
        <Chips label="Category" options={choices.map((c) => ({ value: c.id, label: c.name, icon: categoryIcon(c.name) }))} value={categoryId} onChange={setCategoryId} />
      </Card>
      <Card>
        <Text variant="label" tone="muted">
          Paid by
        </Text>
        <Chips label="Paid by" options={payers} value={paidBy} onChange={setPaidBy} />
      </Card>

      <DateField label="Date" value={date} onChange={setDate} max={today()} />

      {!expense?.isSettled && (
        <Card>
          <Text variant="label" tone="muted">
            When to settle
          </Text>
          <Segmented
            label="When to settle"
            options={[
              { value: 'monthly', label: 'Monthly', icon: 'calendar-month' },
              { value: 'immediate', label: 'Right away', icon: 'flash' },
            ]}
            value={preference}
            onChange={setPreference}
          />
          <Text variant="small" tone="muted">
            {preference === 'monthly' ? "Added to next month's settlement with the rent." : 'Everyone can pay their share as soon as you add it.'}
          </Text>
        </Card>
      )}

      <Group>
        <SwitchRow
          title="Covers more than one month"
          subtitle="For bills such as electricity every two months"
          value={hasBillingPeriod}
          onChange={setHasBillingPeriod}
        />
      </Group>
      {hasBillingPeriod && (
        <View>
          <View style={styles.dates}>
            <DateField label="From" value={billingStart} onChange={setBillingStart} />
            <DateField label="To" value={billingEnd} onChange={setBillingEnd} />
          </View>
          {shown('billing') && (
            <Text variant="small" tone="danger" style={styles.error}>
              {shown('billing')}
            </Text>
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  dates: { flexDirection: 'row', gap: space.md },
  error: { paddingTop: 6, paddingHorizontal: space.xs },
});
