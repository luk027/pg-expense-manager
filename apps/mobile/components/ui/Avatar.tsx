import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../lib/theme';
import { fonts, radius } from '../../lib/tokens';
import { Text } from './Text';

export function Avatar({ name, size = 40, highlighted }: { name: string; size?: number; highlighted?: boolean }) {
  const { colors } = useTheme();
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <View style={[styles.circle, { width: size, height: size, backgroundColor: highlighted ? colors.primary : colors.primarySoft }]} aria-hidden importantForAccessibility="no-hide-descendants">
      <Text allowFontScaling={false} style={{ fontFamily: fonts.medium, fontSize: size * 0.36, lineHeight: size * 0.5, color: highlighted ? colors.onPrimary : colors.onPrimarySoft }}>
        {initials || '?'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
