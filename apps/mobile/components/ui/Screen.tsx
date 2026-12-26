import { useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLeave } from '../../hooks/useLeave';
import { queryClient } from '../../lib/query-client';
import { useTheme } from '../../lib/theme';
import { MAX_CONTENT_WIDTH, space } from '../../lib/tokens';
import { IconButton } from './IconButton';
import { Text } from './Text';

interface ScreenProps {
  title: string;
  subtitle?: string;
  /** Tab screens use a large title and leave the bottom inset to the tab bar. */
  tab?: boolean;
  /** `close` for tasks that slide up, `back` for everything else. */
  leave?: 'back' | 'close';
  actions?: React.ReactNode;
  /** Pinned under the content, for the screen's main button. */
  footer?: React.ReactNode;
  /** Floating over the content. */
  floating?: React.ReactNode;
  refreshable?: boolean;
  children: React.ReactNode;
}

export function Screen({ title, subtitle, tab, leave, actions, footer, floating, refreshable = true, children }: ScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const leaveScreen = useLeave();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const bottomInset = tab ? 0 : insets.bottom;

  const refresh = async () => {
    setIsRefreshing(true);
    await queryClient.invalidateQueries();
    setIsRefreshing(false);
  };

  return (
    <View style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={[styles.header, styles.column, tab ? styles.tabHeader : null]}>
        {leave && <IconButton icon={leave === 'close' ? 'close' : 'arrow-left'} label={leave === 'close' ? 'Close' : 'Back'} tonal onPress={leaveScreen} />}
        <View style={styles.titles}>
          <Text variant={tab ? 'headline' : 'title'} role="heading" numberOfLines={tab ? 2 : 1}>
            {title}
          </Text>
          {subtitle && (
            <Text variant="small" tone="muted" numberOfLines={1}>
              {subtitle}
            </Text>
          )}
        </View>
        {actions}
      </View>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[styles.content, styles.column, { paddingBottom: space.xl + (footer ? 0 : bottomInset) + (floating ? 88 : 0) }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshable && Platform.OS !== 'web' ? <RefreshControl refreshing={isRefreshing} onRefresh={refresh} colors={[colors.primary]} progressBackgroundColor={colors.card} tintColor={colors.primary} /> : undefined}
        >
          {children}
        </ScrollView>
        {footer && <View style={[styles.footer, styles.column, { paddingBottom: bottomInset + space.lg }]}>{footer}</View>}
      </KeyboardAvoidingView>
      {floating && <View style={[styles.floating, { bottom: bottomInset + space.lg }]}>{floating}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingHorizontal: space.lg, paddingVertical: space.sm },
  tabHeader: { minHeight: 80 },
  titles: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingTop: space.xs, gap: space.lg },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm },
  floating: { position: 'absolute', right: space.lg },
});
