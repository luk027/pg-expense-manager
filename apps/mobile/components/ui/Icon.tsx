import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../lib/theme';
import { radius } from '../../lib/tokens';

export type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const { colors } = useTheme();
  // Decorative: the text or label next to it says the same thing.
  return <MaterialCommunityIcons name={name} size={size} color={color ?? colors.textMuted} aria-hidden importantForAccessibility="no" />;
}

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

export function useBadgeColors(tone: BadgeTone) {
  const { colors } = useTheme();
  return {
    neutral: { background: colors.secondarySoft, foreground: colors.onSecondarySoft },
    primary: { background: colors.primarySoft, foreground: colors.onPrimarySoft },
    success: { background: colors.successSoft, foreground: colors.onSuccessSoft },
    warning: { background: colors.warningSoft, foreground: colors.onWarningSoft },
    danger: { background: colors.dangerSoft, foreground: colors.onDangerSoft },
  }[tone];
}

export function IconBadge({ name, tone = 'neutral', size = 40 }: { name: IconName; tone?: BadgeTone; size?: number }) {
  const { background, foreground } = useBadgeColors(tone);
  return (
    <View style={[styles.badge, { width: size, height: size, backgroundColor: background }]}>
      <Icon name={name} size={size * 0.5} color={foreground} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
