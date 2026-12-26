import { useEffect } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { ApiError, errorMessage } from '../../lib/api';
import { useTheme } from '../../lib/theme';
import { radius, space } from '../../lib/tokens';
import { Button } from './Button';
import { Icon, IconBadge, useBadgeColors, type BadgeTone, type IconName } from './Icon';
import { Text } from './Text';

export function Skeleton({ height, width = '100%', corner = radius.group }: { height: number; width?: DimensionValue; corner?: number }) {
  const { colors } = useTheme();
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.set(withRepeat(withTiming(0.45, { duration: 800 }), -1, true, undefined, ReduceMotion.System));
  }, [opacity]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[{ height, width, borderRadius: corner, backgroundColor: colors.field }, pulse]} />;
}

export function LoadingRows() {
  return (
    <View style={styles.loading} accessibilityLabel="Loading" aria-busy>
      <Skeleton height={120} />
      <Skeleton height={72} />
      <Skeleton height={72} />
      <Skeleton height={72} />
    </View>
  );
}

export function EmptyState({ icon, title, message, action }: { icon: IconName; title: string; message?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={styles.state}>
      <IconBadge name={icon} size={72} tone="primary" />
      <Text variant="title" align="center">
        {title}
      </Text>
      {message && (
        <Text variant="small" tone="muted" align="center">
          {message}
        </Text>
      )}
      {action && <Button title={action.label} variant="tonal" onPress={action.onPress} />}
    </View>
  );
}

export function Banner({ icon, tone, children, action }: { icon: IconName; tone: BadgeTone; children: string; action?: { label: string; onPress: () => void } }) {
  const { background, foreground } = useBadgeColors(tone);
  return (
    <View style={[styles.banner, { backgroundColor: background }]}>
      <Icon name={icon} size={20} color={foreground} />
      <Text variant="small" style={[styles.bannerText, { color: foreground }]}>
        {children}
      </Text>
      {action && (
        <Text variant="label" role="button" onPress={action.onPress} style={[styles.bannerAction, { color: foreground }]}>
          {action.label}
        </Text>
      )}
    </View>
  );
}

/** Loading, error, and "showing saved data" states for anything read from the server. */
export function QueryView<T>({ query, loading, children }: { query: { data: T | undefined; error: Error | null; refetch: () => unknown }; loading?: React.ReactNode; children: (data: T) => React.ReactNode }) {
  const { data, error, refetch } = query;
  if (data === undefined) {
    if (!error) return <>{loading ?? <LoadingRows />}</>;
    const isOffline = error instanceof ApiError && error.isOffline;
    return (
      <EmptyState
        icon={isOffline ? 'cloud-off-outline' : 'alert-circle-outline'}
        title={isOffline ? "Can't connect" : "Couldn't load this"}
        message={errorMessage(error)}
        action={{ label: 'Try again', onPress: () => void refetch() }}
      />
    );
  }
  return (
    <>
      {error && (
        <Banner icon="cloud-off-outline" tone="warning" action={{ label: 'Retry', onPress: () => void refetch() }}>
          Not up to date. The server can&apos;t be reached.
        </Banner>
      )}
      {children(data)}
    </>
  );
}

export function ProgressBar({ value, total, label }: { value: number; total: number; label: string }) {
  const { colors } = useTheme();
  const percent = total > 0 ? Math.min(100, Math.max(0, (value / total) * 100)) : 0;
  return (
    <View role="progressbar" accessibilityLabel={label} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} style={styles.progress}>
      {percent > 0 && <View style={[styles.progressPart, { flex: percent, backgroundColor: colors.success }]} />}
      {percent < 100 && <View style={[styles.progressPart, { flex: 100 - percent, backgroundColor: colors.successSoft }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { gap: space.md },
  state: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl, paddingHorizontal: space.xl },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.md },
  bannerText: { flex: 1 },
  bannerAction: { textDecorationLine: 'underline', paddingVertical: space.sm },
  progress: { flexDirection: 'row', gap: 3, height: 10 },
  progressPart: { borderRadius: radius.pill },
});
