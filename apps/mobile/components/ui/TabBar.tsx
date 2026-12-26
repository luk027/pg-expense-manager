import type { Tabs } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '../../lib/haptics';
import { useTheme } from '../../lib/theme';
import { fonts, radius } from '../../lib/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export const TABS: { name: string; label: string; icon: IconName; activeIcon: IconName }[] = [
  { name: 'index', label: 'Home', icon: 'home-variant-outline', activeIcon: 'home-variant' },
  { name: 'calendar', label: 'Calendar', icon: 'calendar-month-outline', activeIcon: 'calendar-month' },
  { name: 'expenses', label: 'Expenses', icon: 'receipt-text-outline', activeIcon: 'receipt-text' },
  { name: 'settlement', label: 'Settle', icon: 'scale-balance', activeIcon: 'scale-balance' },
  { name: 'room', label: 'Room', icon: 'account-group-outline', activeIcon: 'account-group' },
];

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

export function TabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { backgroundColor: colors.card, paddingBottom: insets.bottom }]} role="tablist">
      {state.routes.map((route, index) => {
        const tab = TABS.find((t) => t.name === route.name);
        if (!tab) return null;
        const isActive = state.index === index;
        return (
          <Pressable
            key={route.key}
            role="tab"
            aria-selected={isActive}
            accessibilityLabel={tab.label}
            style={styles.tab}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!isActive && !event.defaultPrevented) {
                haptics.tap();
                navigateToTab(route.key);
              }
            }}
          >
            <Indicator isActive={isActive} color={colors.primarySoft}>
              <Icon name={isActive ? tab.activeIcon : tab.icon} color={isActive ? colors.onPrimarySoft : colors.textMuted} />
            </Indicator>
            <Text variant="caption" maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ color: isActive ? colors.text : colors.textMuted, fontFamily: isActive ? fonts.bold : fonts.medium }}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The pill behind the active icon, which widens into place. */
function Indicator({ isActive, color, children }: { isActive: boolean; color: string; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(isActive ? 1 : 0);
  useEffect(() => {
    const target = isActive ? 1 : 0;
    progress.set(reduceMotion ? target : withSpring(target, { duration: 350 }));
  }, [isActive, progress, reduceMotion]);
  const pill = useAnimatedStyle(() => ({ opacity: progress.value, transform: [{ scaleX: 0.5 + progress.value * 0.5 }] }));
  return (
    <View style={styles.indicator}>
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: radius.pill, backgroundColor: color }, pill]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 10 },
  indicator: { width: 60, height: 32, alignItems: 'center', justifyContent: 'center' },
});
