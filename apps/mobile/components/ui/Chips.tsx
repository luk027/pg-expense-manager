import { ScrollView, StyleSheet, View } from 'react-native';
import { haptics } from '../../lib/haptics';
import { useTheme } from '../../lib/theme';
import { MIN_TOUCH, radius, space } from '../../lib/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { Touchable } from './Touchable';

export interface Option<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

interface ChoiceProps<T extends string> {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** Single choice. Wraps in forms; scrolls sideways when used as a filter. */
export function Chips<T extends string>({ label, options, value, onChange, scroll }: ChoiceProps<T> & { scroll?: boolean }) {
  const { colors } = useTheme();
  const chips = options.map((option) => {
    const isSelected = option.value === value;
    const foreground = isSelected ? colors.onPrimary : colors.text;
    return (
      <Touchable
        key={option.value}
        role="radio"
        aria-checked={isSelected}
        accessibilityLabel={option.label}
        corner={isSelected ? 22 : radius.md}
        pressedCorner={radius.md}
        hitSlop={4}
        onPress={() => {
          haptics.tap();
          onChange(option.value);
        }}
        style={[styles.chip, { backgroundColor: isSelected ? colors.primary : scroll ? colors.card : colors.field }]}
      >
        {option.icon && <Icon name={option.icon} size={18} color={foreground} />}
        <Text variant="label" style={{ color: foreground }}>
          {option.label}
        </Text>
      </Touchable>
    );
  });
  return scroll ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.scrollContent} role="radiogroup" accessibilityLabel={label}>
      {chips}
    </ScrollView>
  ) : (
    <View style={styles.wrap} role="radiogroup" accessibilityLabel={label}>
      {chips}
    </View>
  );
}

/** Two or three choices joined together, filling the width. */
export function Segmented<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  const { colors } = useTheme();
  return (
    <View style={styles.segments} role="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const isSelected = option.value === value;
        const foreground = isSelected ? colors.onPrimary : colors.text;
        return (
          <Touchable
            key={option.value}
            role="radio"
            aria-checked={isSelected}
            accessibilityLabel={option.label}
            corner={isSelected ? MIN_TOUCH / 2 : radius.md}
            pressedCorner={radius.md}
            onPress={() => {
              haptics.tap();
              onChange(option.value);
            }}
            style={[styles.segment, { backgroundColor: isSelected ? colors.primary : colors.field }]}
          >
            {option.icon && <Icon name={option.icon} size={20} color={foreground} />}
            <Text variant="label" style={[styles.segmentText, { color: foreground }]}>
              {option.label}
            </Text>
          </Touchable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40, paddingHorizontal: space.lg },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  // Lets chips scroll to the screen edge past the page padding.
  scroll: { marginHorizontal: -space.lg, flexGrow: 0 },
  scrollContent: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.xs },
  segments: { flexDirection: 'row', gap: 3 },
  segment: { flex: 1, minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.sm },
  segmentText: { flexShrink: 1, textAlign: 'center' },
});
