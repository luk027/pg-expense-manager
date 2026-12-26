import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NotificationBridge } from '../components/NotificationBridge';
import { Button, EmptyState } from '../components/ui';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { FeedbackProvider } from '../context/FeedbackContext';
import { useRoom } from '../hooks/useRoom';
import { errorMessage } from '../lib/api';
import { queryClient } from '../lib/query-client';
import { pendingInvite } from '../lib/storage';
import { useTheme } from '../lib/theme';
import { fonts } from '../lib/tokens';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    [fonts.regular]: require('../assets/fonts/GoogleSans-Regular.ttf'),
    [fonts.medium]: require('../assets/fonts/GoogleSans-Medium.ttf'),
    [fonts.bold]: require('../assets/fonts/GoogleSans-Bold.ttf'),
  });
  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <FeedbackProvider>
              <Navigator />
            </FeedbackProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Navigator() {
  const { user, isLoading, connectionError, retry, logout } = useAuth();
  const { query, hasRoom } = useRoom();
  const { colors } = useTheme();
  useRememberInvite();

  const isCheckingRoom = user !== null && query.data === undefined;
  const isReady = !isLoading && (!isCheckingRoom || query.error !== null);
  useEffect(() => {
    if (isReady) SplashScreen.hide();
  }, [isReady]);
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background);
  }, [colors.background]);

  if (!isReady) return <View style={[styles.fill, { backgroundColor: colors.background }]} />;

  const problem = connectionError ?? (isCheckingRoom ? errorMessage(query.error) : null);
  if (problem) {
    return (
      <View style={[styles.fill, styles.center, { backgroundColor: colors.background }]}>
        <EmptyState
          icon="cloud-off-outline"
          title="Can't open your room"
          message={problem}
          action={{ label: 'Try again', onPress: () => (connectionError ? retry() : void query.refetch()) }}
        />
        <Button title="Sign out" variant="text" onPress={() => void logout()} />
      </View>
    );
  }

  const isSignedIn = user !== null;
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Protected guard={isSignedIn && hasRoom}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="add-expense" options={slideUp} />
          <Stack.Screen name="edit-expense" options={slideUp} />
          <Stack.Screen name="expense-detail" />
          <Stack.Screen name="statement-detail" />
          <Stack.Screen name="finalize-modal" options={slideUp} />
          <Stack.Screen name="pay-settlement" options={slideUp} />
          <Stack.Screen name="pay-landlord" options={slideUp} />
          <Stack.Screen name="collector-confirmations" />
          <Stack.Screen name="payment-history" />
          <Stack.Screen name="water-delivery" />
          <Stack.Screen name="backdate-water" options={slideUp} />
          <Stack.Screen name="service-config" />
          <Stack.Screen name="reports" />
          <Stack.Screen name="activity-history" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="room-settings" />
          <Stack.Screen name="category-management" />
          <Stack.Screen name="invite-modal" options={slideUp} />
        </Stack.Protected>
        <Stack.Protected guard={isSignedIn && !hasRoom}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
        <Stack.Protected guard={isSignedIn}>
          <Stack.Screen name="create-room" options={slideUp} />
          <Stack.Screen name="join-room" options={slideUp} />
        </Stack.Protected>
        <Stack.Protected guard={!isSignedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
      {isSignedIn && <NotificationBridge />}
    </>
  );
}

const slideUp = { animation: 'slide_from_bottom' as const };

/** Keeps an invite link that was opened before the person signed in. */
function useRememberInvite() {
  const url = Linking.useLinkingURL();
  useEffect(() => {
    if (!url) return;
    const { hostname, path, queryParams } = Linking.parse(url);
    const token = queryParams?.token;
    if ((hostname === 'join-room' || path === 'join-room') && typeof token === 'string') void pendingInvite.set(token);
  }, [url]);
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { justifyContent: 'center', alignItems: 'center' },
});
