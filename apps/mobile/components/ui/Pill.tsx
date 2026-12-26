import { StyleSheet, View } from 'react-native';
import type { ShareStatus } from '../../lib/types';
import { radius, space } from '../../lib/tokens';
import { Icon, useBadgeColors, type BadgeTone, type IconName } from './Icon';
import { Text } from './Text';

/** Status in words with an icon, never colour alone. */
export function Pill({ label, icon, tone = 'neutral' }: { label: string; icon?: IconName; tone?: BadgeTone }) {
  const { background, foreground } = useBadgeColors(tone);
  return (
    <View style={[styles.pill, { backgroundColor: background }]}>
      {icon && <Icon name={icon} size={14} color={foreground} />}
      <Text variant="caption" style={{ color: foreground }}>
        {label}
      </Text>
    </View>
  );
}

const SHARE_STATUS: Record<ShareStatus, { label: string; icon?: IconName; tone: BadgeTone }> = {
  estimate: { label: 'Estimate', tone: 'neutral' },
  due: { label: 'Due', icon: 'alert-circle-outline', tone: 'danger' },
  awaiting: { label: 'Awaiting', icon: 'clock-outline', tone: 'warning' },
  paid: { label: 'Paid', icon: 'check', tone: 'success' },
  settled: { label: 'Settled', icon: 'check', tone: 'success' },
  credit: { label: 'Credit', icon: 'plus', tone: 'success' },
  carried: { label: 'Moved on', icon: 'arrow-right', tone: 'neutral' },
};

export const ShareStatusPill = ({ status }: { status: ShareStatus }) => <Pill {...SHARE_STATUS[status]} />;

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: space.xs },
});
