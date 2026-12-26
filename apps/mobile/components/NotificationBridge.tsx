import * as Notifications from 'expo-notifications';
import { useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';
import { registerForPush } from '../lib/push';
import { queryClient } from '../lib/query-client';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

/** Registers this phone, refreshes data when a push arrives, and opens the right screen on tap. */
export function NotificationBridge() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    void registerForPush();
    const subscription = Notifications.addNotificationReceivedListener(() => void queryClient.invalidateQueries());
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (response?.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const url = response.notification.request.content.data?.url;
    // Cleared so the same tap isn't handled again the next time this mounts.
    Notifications.clearLastNotificationResponse();
    void queryClient.invalidateQueries();
    if (typeof url === 'string' && url.startsWith('/')) router.push(url as Href);
  }, [response, router]);

  return null;
}
