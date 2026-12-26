import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../../lib/theme';
import { fonts, radius, space } from '../../lib/tokens';
import { IconButton } from './IconButton';
import { Text } from './Text';

interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | null;
  hint?: string;
  prefix?: string;
}

export function TextField({ label, error, hint, prefix, secureTextEntry, onFocus, onBlur, ...input }: TextFieldProps) {
  const { colors, isDark } = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text variant="label" tone="muted" style={styles.label}>
        {label}
      </Text>
      <View style={[styles.box, { backgroundColor: colors.field, borderColor: error ? colors.danger : isFocused ? colors.primary : 'transparent' }]}>
        {prefix && <Text tone="muted">{prefix}</Text>}
        <TextInput
          {...input}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          aria-invalid={Boolean(error)}
          secureTextEntry={secureTextEntry && !isRevealed}
          keyboardAppearance={isDark ? 'dark' : 'light'}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary}
          onFocus={(event) => {
            setIsFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setIsFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, { color: colors.text }]}
        />
        {secureTextEntry && (
          <IconButton icon={isRevealed ? 'eye-off' : 'eye'} label={isRevealed ? 'Hide password' : 'Show password'} onPress={() => setIsRevealed(!isRevealed)} />
        )}
      </View>
      {(error || hint) && (
        <Text variant="small" tone={error ? 'danger' : 'muted'} style={styles.label} accessibilityLiveRegion={error ? 'polite' : 'none'}>
          {error || hint}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { paddingHorizontal: space.xs },
  box: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, borderRadius: radius.lg, borderWidth: 2, paddingLeft: space.lg },
  // outlineStyle: the box border already shows focus on web.
  input: { flex: 1, minWidth: 0, fontFamily: fonts.regular, fontSize: 16, paddingVertical: space.md, paddingRight: space.lg, outlineStyle: 'none' as 'solid' },
});
