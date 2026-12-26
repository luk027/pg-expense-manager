import { StyleSheet, View } from 'react-native';
import { addMonths, formatMonth } from '../lib/dates';
import { formatPaise } from '../lib/money';
import { useTheme } from '../lib/theme';
import { space } from '../lib/tokens';
import type { MemberShare } from '../lib/types';
import { DataRow, Text } from './ui';

/** How one person's amount is made up. Lines that are zero are left out. */
export function ShareBreakdown({ share, period, isSeparate }: { share: MemberShare; period: string; isSeparate?: boolean }) {
  const { colors } = useTheme();
  const isCredit = share.amountOwedPaise < 0;
  return (
    <View style={styles.wrap}>
      <View>
        <Text variant="small" tone="muted">
          {isCredit ? 'You get back' : 'Your amount'}
        </Text>
        <Text variant="display" adjustsFontSizeToFit numberOfLines={1}>
          {formatPaise(Math.abs(share.amountOwedPaise))}
        </Text>
      </View>
      {share.rentSharePaise !== 0 && <DataRow label={`${formatMonth(period)} rent`} value={formatPaise(share.rentSharePaise)} />}
      {share.expenseSharePaise !== 0 && <DataRow label={isSeparate ? 'Your share' : `Your share of ${formatMonth(addMonths(period, -1))} expenses`} value={formatPaise(share.expenseSharePaise)} />}
      {share.carriedForwardPaise !== 0 && <DataRow label={share.carriedForwardPaise > 0 ? 'Unpaid from earlier' : 'Credit from earlier'} value={formatPaise(share.carriedForwardPaise)} />}
      {share.adjustmentPaise !== 0 && <DataRow label="Corrections to earlier months" value={formatPaise(share.adjustmentPaise)} />}
      {share.expensePaidPaise !== 0 && <DataRow label="You already paid" value={formatPaise(-share.expensePaidPaise)} tone="success" />}
      <View style={[styles.line, { backgroundColor: colors.divider }]} />
      <DataRow strong label={isCredit ? 'Credit' : 'Total'} value={formatPaise(Math.abs(share.amountOwedPaise))} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  line: { height: StyleSheet.hairlineWidth },
});
