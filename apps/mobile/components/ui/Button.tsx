import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../lib/theme';
import { MIN_TOUCH, radius, space } from '../../lib/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { Touchable } from './Touchable';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  /** Use one `filled` button per screen. `accent` is only for the balance card. */
  variant?: 'filled' | 'tonal' | 'text' | 'danger' | 'accent' | 'onHero';
  size?: 'md' | 'lg';
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({ title, onPress, variant = 'filled', size = 'md', icon, disabled = false, loading = false, style }: ButtonProps) {
  const { colors } = useTheme();
  const looks = {
    filled: { background: colors.primary, foreground: colors.onPrimary },
    tonal: { background: colors.secondarySoft, foreground: colors.onSecondarySoft },
    text: { background: 'transparent', foreground: colors.primary },
    danger: { background: colors.dangerSoft, foreground: colors.onDangerSoft },
    accent: { background: colors.accent, foreground: colors.onAccent },
    onHero: { background: 'rgba(255, 255, 255, 0.16)', foreground: colors.onHero },
  }[variant];
  const inactive = disabled && !loading;
  const foreground = inactive ? colors.textMuted : looks.foreground;
  const height = size === 'lg' ? 56 : MIN_TOUCH;

  return (
    <Touchable
      corner={height / 2}
      pressedCorner={radius.md}
      onPress={onPress}
      disabled={disabled || loading}
      aria-busy={loading}
      accessibilityLabel={title}
      style={[
        styles.base,
        { minHeight: height, paddingHorizontal: variant === 'text' ? space.lg : space.xl, backgroundColor: inactive && variant !== 'text' ? colors.field : looks.background },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <View style={styles.row}>
          {icon && <Icon name={icon} size={20} color={foreground} />}
          <Text variant={size === 'lg' ? 'subtitle' : 'label'} style={[styles.label, { color: foreground }]}>
            {title}
          </Text>
        </View>
      )}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', paddingVertical: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  label: { flexShrink: 1, textAlign: 'center' },
});
