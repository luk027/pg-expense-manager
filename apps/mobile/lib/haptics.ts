import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const run = (work: () => Promise<void>) => {
  if (Platform.OS !== 'web') work().catch(() => {});
};

export const haptics = {
  tap: () => run(() => Haptics.selectionAsync()),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
