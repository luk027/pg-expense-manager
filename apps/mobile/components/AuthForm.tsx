import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '../lib/api';
import { useTheme } from '../lib/theme';
import { radius, space } from '../lib/tokens';
import { Banner, Button, Icon, Text } from './ui';

/** Shared frame for sign-in and registration. `submit` throws to show an error. */
export function AuthForm({ title, message, submitLabel, submit, other, children }: { title: string; message: string; submitLabel: string; submit: () => Promise<void>; other: { label: string; onPress: () => void }; children: React.ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const onSubmit = async () => {
    setError(null);
    setIsPending(true);
    try {
      await submit();
    } catch (problem) {
      setError(errorMessage(problem));
    } finally {
      setIsPending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.fill, { backgroundColor: colors.background }]} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xl }]} keyboardShouldPersistTaps="handled">
        <View style={[styles.mark, { backgroundColor: colors.hero }]}>
          <Icon name="home-city" size={36} color={colors.accent} />
        </View>
        <View style={styles.intro}>
          <Text variant="headline" role="heading">
            {title}
          </Text>
          <Text tone="muted">{message}</Text>
        </View>
        {error && (
          <Banner icon="alert-circle-outline" tone="danger">
            {error}
          </Banner>
        )}
        {children}
        <Button title={submitLabel} size="lg" loading={isPending} onPress={() => void onSubmit()} />
        <Button title={other.label} variant="text" onPress={other.onPress} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: space.xl, gap: space.lg },
  mark: { width: 72, height: 72, borderRadius: radius.group, alignItems: 'center', justifyContent: 'center' },
  intro: { gap: space.sm, marginBottom: space.sm },
});
