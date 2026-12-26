import { Pressable, StyleSheet, View } from 'react-native';
import { formatMonthShort, formatPeriod } from '../lib/dates';
import { haptics } from '../lib/haptics';
import { formatPaise, formatPaiseShort } from '../lib/money';
import { useTheme } from '../lib/theme';
import { fonts, space } from '../lib/tokens';
import { Text } from './ui';

const HEIGHT = 120;

/** Six months of spending. One measure, so one colour; the chosen month is the solid one. */
export function SpendingChart({ months, selected, onSelect }: { months: { period: string; spendingPaise: number }[]; selected: string; onSelect: (period: string) => void }) {
  const { colors } = useTheme();
  const max = Math.max(...months.map((m) => m.spendingPaise), 1);
  return (
    <View style={styles.chart}>
      {months.map((m) => {
        const isSelected = m.period === selected;
        return (
          <Pressable
            key={m.period}
            role="button"
            aria-selected={isSelected}
            accessibilityLabel={`${formatPeriod(m.period)}, ${formatPaise(m.spendingPaise)}`}
            onPress={() => {
              haptics.tap();
              onSelect(m.period);
            }}
            style={styles.column}
          >
            <Text variant="caption" tone={isSelected ? 'default' : 'muted'} maxFontSizeMultiplier={1.2} numberOfLines={1}>
              {formatPaiseShort(m.spendingPaise)}
            </Text>
            <View style={[styles.bar, { height: Math.max(2, (m.spendingPaise / max) * HEIGHT), backgroundColor: isSelected ? colors.primary : colors.primarySoft }]} />
            <Text variant="caption" maxFontSizeMultiplier={1.2} tone={isSelected ? 'default' : 'muted'} style={{ fontFamily: isSelected ? fonts.bold : fonts.medium }}>
              {formatMonthShort(m.period)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: HEIGHT + 52 },
  column: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: space.xs },
  bar: { width: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
});
