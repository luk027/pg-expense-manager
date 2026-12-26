import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { categoryIcon } from '../../components/category-icon';
import { ExpenseRow } from '../../components/ExpenseRow';
import { Card, Chips, EmptyState, Group, IconBadge, ListItem, MonthSwitcher, QueryView, Screen, Text, type Option } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useExpenses, usePayments, useWaterDeliveries } from '../../hooks/useRoomData';
import { currentPeriod, dateOf, daysInMonth, formatDay, formatTime, today, weekdayOf } from '../../lib/dates';
import { haptics } from '../../lib/haptics';
import { formatPaise, formatPaiseShort } from '../../lib/money';
import { useTheme } from '../../lib/theme';
import { radius, space } from '../../lib/tokens';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function CalendarScreen() {
  const { user } = useAuth();
  const [period, setPeriod] = useState(currentPeriod());
  const [selected, setSelected] = useState(today());
  const [category, setCategory] = useState('all');
  const expenses = useExpenses(period);
  const water = useWaterDeliveries(period);
  const payments = usePayments();

  const query = {
    data: expenses.data && water.data && payments.data ? { expenses: expenses.data.expenses, deliveries: water.data.deliveries, rent: payments.data.landlordPayments } : undefined,
    error: expenses.error ?? water.error ?? payments.error,
    refetch: () => Promise.all([expenses.refetch(), water.refetch(), payments.refetch()]),
  };

  return (
    <Screen title="Calendar" tab>
      <MonthSwitcher
        period={period}
        onChange={(next) => {
          setPeriod(next);
          setSelected(next === currentPeriod() ? today() : `${next}-01`);
        }}
      />
      <QueryView query={query}>
        {(data) => {
          const names = new Set(data.expenses.map((e) => e.categoryName));
          if (data.deliveries.length > 0) names.add('Water');
          const rentThisMonth = data.rent.filter((p) => dateOf(p.paidAt).startsWith(period));
          if (rentThisMonth.length > 0) names.add('Rent');
          const filters: Option<string>[] = [{ value: 'all', label: 'All' }, ...[...names].sort().map((name) => ({ value: name, label: name, icon: categoryIcon(name) }))];
          const active = category === 'all' || names.has(category) ? category : 'all';
          const matches = (name: string) => active === 'all' || active === name;

          // A bill for several months belongs to its last month but may be dated after it.
          const shownExpenses = data.expenses.filter((e) => matches(e.categoryName));
          const shownWater = matches('Water') ? data.deliveries : [];
          const shownRent = matches('Rent') ? rentThisMonth : [];
          const totals = new Map<string, number>();
          const add = (date: string, paise: number) => totals.set(date, (totals.get(date) ?? 0) + paise);
          shownExpenses.forEach((e) => add(e.expenseDate, e.amountPaise));
          shownWater.forEach((d) => add(d.deliveryDate, d.pricePaise));
          shownRent.forEach((p) => add(dateOf(p.paidAt), p.amountPaise));

          const dayExpenses = shownExpenses.filter((e) => e.expenseDate === selected);
          const dayWater = shownWater.filter((d) => d.deliveryDate === selected);
          const dayRent = shownRent.filter((p) => dateOf(p.paidAt) === selected);
          const datedElsewhere = shownExpenses.filter((e) => !e.expenseDate.startsWith(period));
          const isEmpty = dayExpenses.length + dayWater.length + dayRent.length === 0;

          return (
            <>
              {names.size > 1 && <Chips label="Category" scroll options={filters} value={active} onChange={setCategory} />}
              <MonthGrid period={period} totals={totals} selected={selected} onSelect={setSelected} />
              {isEmpty ? (
                <EmptyState icon="calendar" title={formatDay(selected)} message="Nothing on this day." />
              ) : (
                <Group title={formatDay(selected)} action={<Text variant="subtitle">{formatPaise(totals.get(selected) ?? 0)}</Text>}>
                  {dayExpenses.map((e) => (
                    <ExpenseRow key={e.id} expense={e} currentUserId={user?.id} />
                  ))}
                  {dayWater.length > 0 ? (
                    <ListItem
                      title={dayWater.length === 1 ? 'Water delivery' : `${dayWater.length} water deliveries`}
                      subtitle={dayWater.map((d) => `${formatTime(d.deliveryTime)} by ${d.recordedByName}`).join('\n')}
                      leading={<IconBadge name="water" />}
                      trailing={<Text variant="subtitle">{formatPaise(dayWater.reduce((sum, d) => sum + d.pricePaise, 0))}</Text>}
                    />
                  ) : null}
                  {dayRent.map((p) => (
                    <ListItem key={p.id} title="Rent paid to landlord" subtitle={`By ${p.paidByName}`} leading={<IconBadge name="home-variant" />} trailing={<Text variant="subtitle">{formatPaise(p.amountPaise)}</Text>} />
                  ))}
                </Group>
              )}
              {datedElsewhere.length > 0 && (
                <Group title="Bills for this month, paid later">
                  {datedElsewhere.map((e) => (
                    <ExpenseRow key={e.id} expense={e} currentUserId={user?.id} />
                  ))}
                </Group>
              )}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

/** Days with spending are filled and show the amount. */
function MonthGrid({ period, totals, selected, onSelect }: { period: string; totals: Map<string, number>; selected: string; onSelect: (date: string) => void }) {
  const { colors } = useTheme();
  const cells: (string | null)[] = [
    ...Array<null>(weekdayOf(`${period}-01`)).fill(null),
    ...Array.from({ length: daysInMonth(period) }, (_, i) => `${period}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  return (
    <Card style={styles.grid}>
      <View style={styles.week}>
        {WEEKDAYS.map((day, i) => (
          <Text key={i} variant="caption" tone="muted" align="center" style={styles.weekday}>
            {day}
          </Text>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((date, d) => {
            if (!date) return <View key={d} style={styles.day} />;
            const paise = totals.get(date);
            const isSelected = date === selected;
            const color = isSelected ? colors.onPrimary : paise ? colors.onPrimarySoft : colors.text;
            return (
              <Pressable
                key={d}
                role="button"
                aria-selected={isSelected}
                accessibilityLabel={`${formatDay(date)}, ${paise ? formatPaise(paise) : 'nothing'}`}
                onPress={() => {
                  haptics.tap();
                  onSelect(date);
                }}
                style={[
                  styles.day,
                  {
                    backgroundColor: isSelected ? colors.primary : paise ? colors.primarySoft : 'transparent',
                    borderColor: date === today() && !isSelected ? colors.primary : 'transparent',
                  },
                ]}
              >
                <Text variant="label" maxFontSizeMultiplier={1.2} style={{ color }}>
                  {Number(date.slice(8))}
                </Text>
                <Text maxFontSizeMultiplier={1.1} numberOfLines={1} variant="caption" style={[styles.dayAmount, { color }]}>
                  {paise ? formatPaiseShort(paise) : ' '}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  grid: { padding: space.sm, gap: 3 },
  week: { flexDirection: 'row', gap: 3 },
  weekday: { flex: 1, paddingVertical: space.xs },
  day: { flex: 1, height: 52, borderRadius: radius.md, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dayAmount: { fontSize: 10, lineHeight: 13, letterSpacing: -0.2 },
});
