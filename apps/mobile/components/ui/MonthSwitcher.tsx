import { StyleSheet, View } from 'react-native';
import { addMonths, currentPeriod, formatPeriod } from '../../lib/dates';
import { useTheme } from '../../lib/theme';
import { radius } from '../../lib/tokens';
import { IconButton } from './IconButton';
import { Text } from './Text';

/** `max` defaults to this month. */
export function MonthSwitcher({ period, onChange, max = currentPeriod() }: { period: string; onChange: (period: string) => void; max?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.bar, { backgroundColor: colors.card }]}>
      <IconButton icon="chevron-left" label="Previous month" onPress={() => onChange(addMonths(period, -1))} />
      <Text variant="subtitle" align="center" style={styles.label} accessibilityLiveRegion="polite">
        {formatPeriod(period)}
      </Text>
      <IconButton icon="chevron-right" label="Next month" disabled={period >= max} onPress={() => onChange(addMonths(period, 1))} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, padding: 4 },
  label: { flex: 1 },
});
