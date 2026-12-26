import { useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import { categoryIcon } from '../components/category-icon';
import { SpendingChart } from '../components/SpendingChart';
import { Avatar, Card, DataRow, EmptyState, Group, IconBadge, IconButton, ListItem, MonthSwitcher, QueryView, Screen, Segmented, Skeleton, Text } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useRoom } from '../hooks/useRoom';
import { useComparison, useMonthReport, useOverview } from '../hooks/useRoomData';
import { addMonths, currentPeriod, formatMonth, formatPeriod } from '../lib/dates';
import { formatPaise } from '../lib/money';
import { useTheme } from '../lib/theme';
import type { MonthReport } from '../lib/types';

export default function ReportsScreen() {
  const { room } = useRoom();
  const [view, setView] = useState<'month' | 'compare'>('month');
  const [period, setPeriod] = useState(currentPeriod());
  const report = useMonthReport(period);

  return (
    <Screen
      title="Reports"
      leave="back"
      actions={view === 'month' && report.data && Platform.OS !== 'web' && <IconButton icon="share-variant" label="Share report" onPress={() => void Share.share({ message: asText(room?.name ?? '', report.data!.report) })} />}
    >
      <Segmented
        label="Report type"
        options={[
          { value: 'month', label: 'One month' },
          { value: 'compare', label: 'Compare' },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'month' ? <MonthView period={period} onChange={setPeriod} /> : <CompareView />}
    </Screen>
  );
}

function MonthView({ period, onChange }: { period: string; onChange: (period: string) => void }) {
  const { user } = useAuth();
  const { colors } = useTheme();
  const overview = useOverview();
  const query = useMonthReport(period);
  return (
    <>
      <MonthSwitcher period={period} onChange={onChange} />
      <QueryView query={query}>
        {({ report }) => (
          <>
            <Card>
              <View>
                <Text variant="small" tone="muted">
                  Spent in {formatMonth(period)}, without rent
                </Text>
                <Text variant="display" adjustsFontSizeToFit numberOfLines={1}>
                  {formatPaise(report.spendingPaise)}
                </Text>
              </View>
              <QueryView query={overview} loading={<Skeleton height={172} />}>
                {({ months }) => <SpendingChart months={months} selected={period} onSelect={onChange} />}
              </QueryView>
              <DataRow label="Rent" value={formatPaise(report.rentPaise)} />
              <DataRow strong label="Rent and spending" value={formatPaise(report.rentPaise + report.spendingPaise)} />
            </Card>
            {report.categories.length === 0 ? (
              <EmptyState icon="chart-bar" title={`No spending in ${formatMonth(period)}`} />
            ) : (
              <Group title="By category">
                {report.categories.map((c) => (
                  <ListItem
                    key={c.name}
                    title={c.name}
                    subtitle={`${c.percentage}% of spending`}
                    leading={<IconBadge name={categoryIcon(c.name)} />}
                    trailing={<Text variant="subtitle">{formatPaise(c.amountPaise)}</Text>}
                    footer={
                      <View style={styles.track}>
                        <View style={[styles.bar, { width: `${Math.max(1, c.percentage)}%`, backgroundColor: colors.primary }]} />
                      </View>
                    }
                  />
                ))}
              </Group>
            )}
            <Group title="Who paid upfront">
              {report.paidBy.map((p) => (
                <ListItem
                  key={p.userId}
                  title={p.userId === user?.id ? `${p.name} (you)` : p.name}
                  leading={<Avatar name={p.name} highlighted={p.userId === user?.id} />}
                  trailing={<Text variant="subtitle">{formatPaise(p.amountPaise)}</Text>}
                />
              ))}
            </Group>
          </>
        )}
      </QueryView>
    </>
  );
}

function CompareView() {
  const [base, setBase] = useState(addMonths(currentPeriod(), -1));
  const [compare, setCompare] = useState(currentPeriod());
  const query = useComparison(base, compare);
  return (
    <>
      <MonthSwitcher period={base} onChange={setBase} />
      <Text variant="small" tone="muted" align="center">
        compared with
      </Text>
      <MonthSwitcher period={compare} onChange={setCompare} />
      <QueryView query={query}>
        {(data) => (
          <>
            <Card>
              <Text variant="title">{changeSentence(data.spending.differencePaise, data.spending.percentage)}</Text>
              <DataRow label={formatPeriod(base)} value={formatPaise(data.base.spendingPaise)} />
              <DataRow label={formatPeriod(compare)} value={formatPaise(data.compare.spendingPaise)} />
              {data.rent.differencePaise !== 0 && <DataRow label="Change in rent" value={signed(data.rent.differencePaise)} />}
            </Card>
            <Group title="By category">
              {data.categories.map((c) => (
                <ListItem
                  key={c.name}
                  title={c.name}
                  subtitle={`${formatPaise(c.basePaise)} to ${formatPaise(c.comparePaise)}`}
                  leading={<IconBadge name={categoryIcon(c.name)} />}
                  trailing={<Text variant="subtitle">{signed(c.differencePaise)}</Text>}
                />
              ))}
            </Group>
          </>
        )}
      </QueryView>
    </>
  );
}

const signed = (paise: number) => (paise > 0 ? `+${formatPaise(paise)}` : formatPaise(paise));

function changeSentence(paise: number, percentage: number | null): string {
  if (paise === 0) return 'Spending stayed the same';
  const share = percentage === null ? '' : ` (${Math.abs(percentage)}%)`;
  return `${formatPaise(Math.abs(paise))} ${paise > 0 ? 'more' : 'less'} spent${share}`;
}

function asText(roomName: string, r: MonthReport): string {
  return [
    `${roomName}, ${formatPeriod(r.period)}`,
    `Rent: ${formatPaise(r.rentPaise)}`,
    `Spending: ${formatPaise(r.spendingPaise)}`,
    ...r.categories.map((c) => `  ${c.name}: ${formatPaise(c.amountPaise)}`),
    `Total: ${formatPaise(r.rentPaise + r.spendingPaise)}`,
  ].join('\n');
}

const styles = StyleSheet.create({
  track: { height: 8 },
  bar: { height: 8, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
});
