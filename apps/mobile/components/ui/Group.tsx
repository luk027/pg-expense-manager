import { Children, isValidElement } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../lib/theme';
import { radius, space } from '../../lib/tokens';
import { Icon } from './Icon';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * A list whose rows sit almost together: large corners outside, small ones where rows meet.
 * This is how the app groups everything, instead of borders or shadows.
 */
export function Group({ title, action, children }: { title?: string; action?: React.ReactNode; children: React.ReactNode }) {
  const { colors } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) return null;
  return (
    <View style={styles.section}>
      {(title || action) && (
        <View style={styles.header}>
          {title && (
            <Text variant="subtitle" role="heading" style={styles.headerText}>
              {title}
            </Text>
          )}
          {action}
        </View>
      )}
      <View style={styles.rows}>
        {rows.map((row, index) => {
          const top = index === 0 ? radius.group : radius.inner;
          const bottom = index === rows.length - 1 ? radius.group : radius.inner;
          return (
            <View
              key={row.key}
              style={[
                styles.row,
                { backgroundColor: colors.card, borderTopLeftRadius: top, borderTopRightRadius: top, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom },
              ]}
            >
              {row}
            </View>
          );
        })}
      </View>
    </View>
  );
}

interface ListItemProps {
  title: string;
  subtitle?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  /** Shown below the row, inside the same surface. */
  footer?: React.ReactNode;
  onPress?: () => void;
  destructive?: boolean;
}

export function ListItem({ title, subtitle, leading, trailing, footer, onPress, destructive }: ListItemProps) {
  const content = (
    <>
      <View style={styles.item}>
        {leading}
        <View style={styles.itemText}>
          <Text variant="subtitle" tone={destructive ? 'danger' : 'default'}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="small" tone="muted">
              {subtitle}
            </Text>
          ) : null}
        </View>
        {trailing ?? (onPress ? <Icon name="chevron-right" /> : null)}
      </View>
      {footer && <View style={styles.footer}>{footer}</View>}
    </>
  );
  return onPress ? (
    <Touchable corner={0} pressedCorner={radius.lg} onPress={onPress}>
      {content}
    </Touchable>
  ) : (
    <View>{content}</View>
  );
}

/** A plain surface with the same shape as a one-row group. */
export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.card }, style]}>{children}</View>;
}

/** Label on the left, value on the right. */
export function DataRow({ label, value, strong, note, tone }: { label: string; value: string; strong?: boolean; note?: string; tone?: 'success' | 'danger' }) {
  return (
    <View style={styles.dataRow}>
      <View style={styles.itemText}>
        <Text variant={strong ? 'subtitle' : 'small'} tone={strong ? 'default' : 'muted'}>
          {label}
        </Text>
        {note && (
          <Text variant="caption" tone="muted">
            {note}
          </Text>
        )}
      </View>
      <Text variant={strong ? 'subtitle' : 'label'} tone={tone}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40, paddingLeft: space.sm, marginTop: space.sm },
  headerText: { flex: 1 },
  rows: { gap: 3 },
  row: { overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 72 },
  itemText: { flex: 1 },
  footer: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  card: { borderRadius: radius.group, padding: space.lg, gap: space.md },
  dataRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.lg },
});
