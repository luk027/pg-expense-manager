import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../lib/theme';
import { MIN_TOUCH, radius } from '../../lib/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { Touchable } from './Touchable';

interface IconButtonProps {
  icon: IconName;
  /** Read aloud by screen readers. */
  label: string;
  onPress: () => void;
  tonal?: boolean;
  disabled?: boolean;
  count?: number;
}

export function IconButton({ icon, label, onPress, tonal, disabled, count = 0 }: IconButtonProps) {
  const { colors } = useTheme();
  return (
    <Touchable
      corner={MIN_TOUCH / 2}
      pressedCorner={radius.md}
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={count > 0 ? `${label}, ${count} new` : label}
      style={[styles.button, { backgroundColor: tonal ? colors.card : 'transparent' }]}
    >
      <Icon name={icon} color={disabled ? colors.divider : colors.text} />
      {count > 0 && (
        <View style={[styles.count, { backgroundColor: colors.danger }]}>
          <Text variant="caption" style={{ color: colors.card }}>
            {count > 9 ? '9+' : count}
          </Text>
        </View>
      )}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  button: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  count: { position: 'absolute', top: 2, right: 0, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
});
