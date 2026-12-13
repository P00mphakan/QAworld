import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthLoginRequest, AuthSignupRequest, UserAccount } from '../../shared/types.js';
import { api } from './api.js';

interface AuthContextValue {
  user: UserAccount | null;
  loading: boolean;
  refresh: () => Promise<UserAccount | null>;
  login: (body: AuthLoginRequest) => Promise<UserAccount>;
  signup: (body: AuthSignupRequest) => Promise<UserAccount>;
  logout: () => Promise<void>;
  updateUser: (next: UserAccount) => void;
  setUser: (next: UserAccount) => void;
  clearUser: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<UserAccount | null> => {
    try {
      const res = await api.authMe();
      setUser(res.user);
      return res.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (body: AuthLoginRequest) => {
    const res = await api.authLogin(body);
    setUser(res.user);
    return res.user;
  }, []);

  const signup = useCallback(async (body: AuthSignupRequest) => {
    const res = await api.authSignup(body);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.authLogout();
    } finally {
      setUser(null);
    }
  }, []);

  const updateUser = useCallback((next: UserAccount) => {
    setUser(next);
  }, []);

  const clearUser = useCallback(() => {
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        refresh,
        login,
        signup,
        logout,
        updateUser,
        setUser: updateUser,
        clearUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
