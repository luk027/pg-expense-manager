import { StyleSheet, TextInput, View } from 'react-native';
import { useTheme } from '../../lib/theme';
import { radius, space, type } from '../../lib/tokens';
import { Card } from './Group';
import { Text } from './Text';

/** The large rupee input at the top of money forms. */
export function AmountField({ value, onChangeText, label, hint, error, autoFocus }: { value: string; onChangeText: (text: string) => void; label: string; hint?: string; error?: string | null; autoFocus?: boolean }) {
  const { colors, isDark } = useTheme();
  return (
    <Card style={styles.card}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <View style={styles.row}>
        <Text variant="display" tone="muted">
          ₹
        </Text>
        <TextInput
          value={value}
          onChangeText={(text) => onChangeText(text.replace(/[^\d.,]/g, ''))}
          accessibilityLabel={`${label} in rupees`}
          aria-invalid={Boolean(error)}
          inputMode="decimal"
          keyboardAppearance={isDark ? 'dark' : 'light'}
          placeholder="0"
          placeholderTextColor={colors.outline}
          selectionColor={colors.primary}
          autoFocus={autoFocus}
          maxLength={12}
          style={[type.display, styles.input, { color: colors.text }]}
        />
      </View>
      {(error || hint) && (
        <Text variant="small" tone={error ? 'danger' : 'muted'}>
          {error || hint}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.hero, padding: space.xl, gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: { flex: 1, minWidth: 0, lineHeight: undefined, paddingVertical: 0, outlineStyle: 'none' as 'solid' },
});
