'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { authApi, refreshSession, session, sessionScope, type AuthUser, type SessionScope, type TokenResponse } from '@/lib/api';

export type User = AuthUser;

interface AuthContextType {
  user: User | null;
  /** True only while a stored session is being restored at start-up. */
  loading: boolean;
  /** Signs in and returns the account (its role decides where to go next). */
  login: (identifier: string, password: string) => Promise<User>;
  /** Starts a session from tokens issued by another sign-in method (phone code, Google / Apple). */
  signInWithTokens: (tokens: TokenResponse) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const scope = sessionScope(usePathname() ?? undefined);
  return <ScopedAuthProvider key={scope} scope={scope}>{children}</ScopedAuthProvider>;
}

function ScopedAuthProvider({ children, scope }: { children: ReactNode; scope: SessionScope }) {
  const [user, setUser] = useState<User | null>(null);
  // Visitors without a stored session never wait for the network.
  const [loading, setLoading] = useState(() => session.hasStoredSession(scope));

  useEffect(() => {
    if (!session.hasStoredSession(scope)) return;
    let active = true;
    refreshSession(scope)
      .then((restored) => (restored ? authApi.me(scope) : null))
      .then((me) => active && setUser(me))
      .catch(() => active && setUser(null))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [scope]);

  const login = useCallback(async (identifier: string, password: string) => {
    session.store(await authApi.login(identifier.trim(), password, scope), scope);
    const me = await authApi.me(scope);
    setUser(me);
    return me;
  }, [scope]);

  const signInWithTokens = useCallback(async (tokens: TokenResponse) => {
    session.store(tokens);
    const me = await authApi.me();
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout(scope);
    } catch {
      // The local session is cleared regardless; the token expires on its own.
    } finally {
      session.clear(scope);
      setUser(null);
    }
  }, [scope]);

  const value = useMemo(
    () => ({ user, loading, login, signInWithTokens, logout }),
    [user, loading, login, signInWithTokens, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
