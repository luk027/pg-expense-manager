import { createElement } from 'react';
import { View } from 'react-native';
import { useTheme } from '../../lib/theme';
import { fonts, radius } from '../../lib/tokens';
import { styles } from './PickerBox';
import { Text } from './Text';

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  min?: string;
  max?: string;
}

/** Browsers have their own date and time pickers. */
function BrowserField({ type, label, value, onChange, error, min, max }: FieldProps & { type: 'date' | 'time' }) {
  const { colors, isDark } = useTheme();
  return (
    <View style={styles.wrap}>
      <Text variant="label" tone="muted" style={styles.label}>
        {label}
      </Text>
      {createElement('input', {
        type,
        value,
        min,
        max,
        'aria-label': label,
        onChange: (event: { target: { value: string } }) => event.target.value && onChange(event.target.value),
        style: {
          minHeight: 52, boxSizing: 'content-box', padding: '0 16px', borderRadius: radius.lg, border: `2px solid ${error ? colors.danger : 'transparent'}`,
          background: colors.field, color: colors.text, colorScheme: isDark ? 'dark' : 'light', fontFamily: fonts.regular, fontSize: 16, minWidth: 0,
        },
      })}
      {error && (
        <Text variant="small" tone="danger" style={styles.label}>
          {error}
        </Text>
      )}
    </View>
  );
}

export const DateField = (props: FieldProps) => <BrowserField type="date" {...props} />;
export const TimeField = (props: FieldProps) => <BrowserField type="time" {...props} />;
