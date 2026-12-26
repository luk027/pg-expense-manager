import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError, setApiToken, setSignedOutHandler } from '../lib/api';
import { queryClient } from '../lib/query-client';
import { tokenStorage } from '../lib/storage';
import type { User } from '../lib/types';

interface AuthContextValue {
  user: User | null;
  /** True until a saved session has been checked. */
  isLoading: boolean;
  /** Set when a saved session exists but the server can't be reached to check it. */
  connectionError: string | null;
  retry: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const clearSession = useCallback(async () => {
    setApiToken(null);
    setUser(null);
    queryClient.clear();
    await tokenStorage.clear();
  }, []);

  const restore = useCallback(async () => {
    setIsLoading(true);
    setConnectionError(null);
    try {
      const token = await tokenStorage.get();
      if (!token) return;
      setApiToken(token);
      setUser((await api.get<{ user: User }>('/auth/session')).user);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearSession();
      else setConnectionError(error instanceof ApiError ? error.message : 'Could not open your saved session.');
    } finally {
      setIsLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    setSignedOutHandler(() => void clearSession());
    void restore();
  }, [clearSession, restore]);

  const start = useCallback(async (path: string, body: object) => {
    const session = await api.post<{ token: string; user: User }>(path, body);
    await tokenStorage.set(session.token);
    setApiToken(session.token);
    queryClient.clear();
    setUser(session.user);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      connectionError,
      retry: () => void restore(),
      login: (email, password) => start('/auth/login', { email, password }),
      register: (name, email, password) => start('/auth/register', { name, email, password }),
      logout: async () => {
        // Sign out on this phone even if the server can't be reached.
        await api.post('/auth/logout').catch(() => {});
        await clearSession();
      },
    }),
    [user, isLoading, connectionError, restore, start, clearSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
