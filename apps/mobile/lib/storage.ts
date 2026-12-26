import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Secure storage is encrypted by the phone. Browsers have no equivalent.
const secure = Platform.OS !== 'web';

export const tokenStorage = {
  get: () => (secure ? SecureStore.getItemAsync('pg_token') : AsyncStorage.getItem('pg_token')),
  set: (token: string) => (secure ? SecureStore.setItemAsync('pg_token', token) : AsyncStorage.setItem('pg_token', token)),
  clear: () => (secure ? SecureStore.deleteItemAsync('pg_token') : AsyncStorage.removeItem('pg_token')),
};

/** An invite opened before signing in, kept until the person can use it. */
export const pendingInvite = {
  get: () => AsyncStorage.getItem('pg_pending_invite'),
  set: (token: string) => AsyncStorage.setItem('pg_pending_invite', token),
  clear: () => AsyncStorage.removeItem('pg_pending_invite'),
};
