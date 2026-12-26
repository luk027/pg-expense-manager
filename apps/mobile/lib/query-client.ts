import { focusManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';
import { ApiError } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      // Retry a dropped connection, but not an answer such as "not found".
      retry: (count, error) => count < 2 && (!(error instanceof ApiError) || error.isOffline || error.status >= 500),
      // The API reports connection problems itself, so always try.
      networkMode: 'always',
    },
    mutations: { networkMode: 'always' },
  },
});

// Roommates change the same data, so refresh whenever the app comes back to the front.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
}
