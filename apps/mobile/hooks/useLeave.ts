import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useRoom } from './useRoom';

/** Where "home" is depends on whether the person has a room yet. */
export function useGoHome() {
  const router = useRouter();
  const { hasRoom } = useRoom();
  return useCallback(() => router.replace(hasRoom ? '/' : '/welcome'), [router, hasRoom]);
}

/** Goes back, or home when the screen was opened directly from a link or notification. */
export function useLeave() {
  const router = useRouter();
  const goHome = useGoHome();
  return useCallback(() => (router.canGoBack() ? router.back() : goHome()), [router, goHome]);
}
