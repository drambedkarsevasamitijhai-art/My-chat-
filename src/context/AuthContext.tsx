import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  apiRequest,
  setAccessToken,
  setRefreshHandler,
} from '../lib/apiClient';
import { connectSocket, disconnectSocket } from '../lib/socketClient';
import type { UserProfile } from '../types/api';

interface AuthContextValue {
  user: UserProfile | null;
  sessionId: string | null;
  restoringSession: boolean;
  socket: Socket | null;
  socketConnected: boolean;
  recoveryCodeNotice: string | null;
  dismissRecoveryNotice: () => void;
  login: (payload: {
    mobileNumber: string;
    chatId: string;
    password: string;
  }) => Promise<void>;
  register: (payload: {
    fullName: string;
    mobileNumber: string;
    chatId: string;
    password: string;
    confirmPassword: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function detectPlatform(): { deviceName: string; platform: string } {
  const ua = navigator.userAgent || '';
  const isCapacitor = Boolean((window as unknown as { Capacitor?: unknown }).Capacitor);
  if (isCapacitor) {
    return { deviceName: 'Android App (Capacitor)', platform: 'android' };
  }
  if (/Android/i.test(ua)) return { deviceName: 'Android Mobile Browser', platform: 'android-web' };
  if (/iPhone|iPad/i.test(ua)) return { deviceName: 'iOS Browser', platform: 'ios-web' };
  if (/Mac/i.test(ua)) return { deviceName: 'macOS Browser', platform: 'web' };
  if (/Win/i.test(ua)) return { deviceName: 'Windows Browser', platform: 'web' };
  return { deviceName: 'Web Browser', platform: 'web' };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [restoringSession, setRestoringSession] = useState<boolean>(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [socketConnected, setSocketConnected] = useState<boolean>(false);
  const [recoveryCodeNotice, setRecoveryCodeNotice] = useState<string | null>(null);
  const refreshingRef = useRef<Promise<string | null> | null>(null);

  const attachRealtime = useCallback((token: string) => {
    const s = connectSocket(token);
    setSocket(s);
    setSocketConnected(s.connected);
    s.off('connect');
    s.off('disconnect');
    s.on('connect', () => setSocketConnected(true));
    s.on('disconnect', () => setSocketConnected(false));
  }, []);

  const performSilentRefresh = useCallback(async (): Promise<string | null> => {
    if (refreshingRef.current) return refreshingRef.current;

    const promise = (async () => {
      try {
        const res = await apiRequest<{
          user: UserProfile;
          accessToken: string;
          sessionId: string;
        }>('/api/auth/refresh', {
          method: 'POST',
          timeoutMs: 3500,
          skipAuthRetry: true,
        });
        setAccessToken(res.accessToken);
        setUser(res.user);
        setSessionId(res.sessionId);
        attachRealtime(res.accessToken);
        return res.accessToken;
      } catch {
        setAccessToken(null);
        return null;
      } finally {
        refreshingRef.current = null;
      }
    })();

    refreshingRef.current = promise;
    return promise;
  }, [attachRealtime]);

  useEffect(() => {
    setRefreshHandler(performSilentRefresh);
    // Attempt non-blocking session restoration from HttpOnly refresh cookie in background
    setRestoringSession(true);
    void performSilentRefresh().finally(() => {
      setRestoringSession(false);
    });

    return () => {
      setRefreshHandler(null);
      disconnectSocket();
    };
  }, [performSilentRefresh]);

  const login = useCallback(
    async (payload: { mobileNumber: string; chatId: string; password: string }) => {
      const meta = detectPlatform();
      const res = await apiRequest<{
        user: UserProfile;
        accessToken: string;
        sessionId: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: { ...payload, ...meta },
        skipAuthRetry: true,
      });

      setAccessToken(res.accessToken);
      setUser(res.user);
      setSessionId(res.sessionId);
      attachRealtime(res.accessToken);
    },
    [attachRealtime]
  );

  const register = useCallback(
    async (payload: {
      fullName: string;
      mobileNumber: string;
      chatId: string;
      password: string;
      confirmPassword: string;
    }) => {
      const meta = detectPlatform();
      const res = await apiRequest<{
        user: UserProfile;
        accessToken: string;
        sessionId: string;
        recoveryCode: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: { ...payload, ...meta },
        skipAuthRetry: true,
      });

      setAccessToken(res.accessToken);
      setUser(res.user);
      setSessionId(res.sessionId);
      if (res.recoveryCode) {
        setRecoveryCodeNotice(res.recoveryCode);
      }
      attachRealtime(res.accessToken);
    },
    [attachRealtime]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', {
        method: 'POST',
        timeoutMs: 4000,
        skipAuthRetry: true,
      });
    } catch {
      // Clear local memory state regardless of network result
    }
    disconnectSocket();
    setSocket(null);
    setSocketConnected(false);
    setAccessToken(null);
    setUser(null);
    setSessionId(null);
    setRecoveryCodeNotice(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/me', {
        timeoutMs: 6000,
      });
      setUser(res.user);
    } catch {
      // Ignore transient refresh failure
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        sessionId,
        restoringSession,
        socket,
        socketConnected,
        recoveryCodeNotice,
        dismissRecoveryNotice: () => setRecoveryCodeNotice(null),
        login,
        register,
        logout,
        refreshUser,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
