import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../lib/theme';
import { radius, space } from '../../lib/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { Touchable } from './Touchable';

/** Looks like a text field but opens a picker. */
export function PickerBox({ label, value, icon, error, onPress }: { label: string; value: string; icon: IconName; error?: string | null; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <Text variant="label" tone="muted" style={styles.label}>
        {label}
      </Text>
      <Touchable
        corner={radius.lg}
        pressedCorner={radius.group}
        onPress={onPress}
        accessibilityLabel={`${label}, ${value}`}
        style={[styles.box, { backgroundColor: colors.field, borderColor: error ? colors.danger : 'transparent' }]}
      >
        <Text style={styles.value}>{value}</Text>
        <Icon name={icon} size={20} />
      </Touchable>
      {error && (
        <Text variant="small" tone="danger" style={styles.label}>
          {error}
        </Text>
      )}
    </View>
  );
}

export const styles = StyleSheet.create({
  wrap: { flex: 1, gap: 6 },
  label: { paddingHorizontal: space.xs },
  box: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, borderWidth: 2, paddingHorizontal: space.lg },
  value: { flex: 1 },
});
