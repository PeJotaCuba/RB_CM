import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { getCachedWorkspace } from '../db/database';
import { convexClient } from '../services/convexClient';
import { getOrCreateDeviceDescriptor } from '../services/deviceIdentity';
import {
  configureSyncContext,
  hydrateWorkspaceFromCache,
} from '../services/syncEngine';
import { setActiveSessionToken } from '../services/workspaceDataStore';
import {
  DEFAULT_USER_ROLE_PERMISSIONS,
  type AuthUser,
  type DeviceLimitChallenge,
  type LinkedDeviceSummary,
  type RolePermissions,
  type WorkspaceUserSettings,
} from '../types';

const SESSION_STORAGE_KEY = 'srg_musica_session_token_v1';
const LAST_USER_STORAGE_KEY = 'srg_musica_last_user_v1';
const LAST_PERMS_STORAGE_KEY = 'srg_musica_last_perms_v1';

interface AuthContextValue {
  user: AuthUser | null;
  sessionToken: string;
  currentDevice: LinkedDeviceSummary | null;
  permissions: RolePermissions;
  initialSettings: WorkspaceUserSettings | null;
  isOfflineSession: boolean;
  deviceRevoked: boolean;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<DeviceLimitChallenge | null>;
  completeUnlinkAndLogin: (unlinkToken: string, deviceRecordId: string) => Promise<void>;
  logout: (unlinkCurrentDevice?: boolean) => Promise<void>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  refreshSession: () => Promise<void>;
  acknowledgeDeviceRevoked: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredString(key: string): string {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeStoredString(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // ignore storage restrictions
  }
}

function readStoredJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeStoredJson(key: string, value: unknown): void {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [sessionToken, setSessionToken] = useState<string>(() =>
    readStoredString(SESSION_STORAGE_KEY)
  );
  const [user, setUser] = useState<AuthUser | null>(null);
  const [currentDevice, setCurrentDevice] = useState<LinkedDeviceSummary | null>(null);
  const [permissions, setPermissions] = useState<RolePermissions>(DEFAULT_USER_ROLE_PERMISSIONS);
  const [initialSettings, setInitialSettings] = useState<WorkspaceUserSettings | null>(null);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const [deviceRevoked, setDeviceRevoked] = useState(false);
  const [loading, setLoading] = useState(true);

  const applySession = useCallback(
    (
      token: string,
      nextUser: AuthUser | null,
      nextSettings: WorkspaceUserSettings | null,
      nextPermissions?: RolePermissions | null,
      nextDevice?: LinkedDeviceSummary | null
    ) => {
      const resolvedPerms = nextPermissions || DEFAULT_USER_ROLE_PERMISSIONS;
      setSessionToken(token);
      setActiveSessionToken(token);
      writeStoredString(SESSION_STORAGE_KEY, token);
      setUser(nextUser);
      writeStoredJson(LAST_USER_STORAGE_KEY, nextUser);
      setPermissions(resolvedPerms);
      writeStoredJson(LAST_PERMS_STORAGE_KEY, nextUser ? resolvedPerms : null);
      setCurrentDevice(nextDevice ?? null);
      setInitialSettings(nextSettings);
      configureSyncContext({
        user: nextUser,
        sessionToken: token,
        permissions: resolvedPerms,
      });
    },
    []
  );

  const refreshSession = useCallback(async () => {
    const token = readStoredString(SESSION_STORAGE_KEY);
    if (!token) {
      applySession('', null, null);
      setIsOfflineSession(false);
      setLoading(false);
      return;
    }

    setActiveSessionToken(token);

    // Hydrate authorized offline user immediately so Convex is NEVER required to open the app
    const lastUser = readStoredJson<AuthUser>(LAST_USER_STORAGE_KEY);
    const lastPerms = readStoredJson<RolePermissions>(LAST_PERMS_STORAGE_KEY);
    if (lastUser) {
      const cached = await getCachedWorkspace(lastUser.id);
      setUser(cached?.user || lastUser);
      setPermissions(cached?.permissions || lastPerms || DEFAULT_USER_ROLE_PERMISSIONS);
      setInitialSettings(cached?.settings || null);
      setSessionToken(token);
      configureSyncContext({
        user: cached?.user || lastUser,
        sessionToken: token,
        permissions: cached?.permissions || lastPerms || DEFAULT_USER_ROLE_PERMISSIONS,
      });
      if (lastUser.role === 'user') {
        await hydrateWorkspaceFromCache(cached?.user || lastUser);
      }
      setLoading(false);
    }

    if (!navigator.onLine || !convexClient) {
      setIsOfflineSession(Boolean(lastUser));
      setLoading(false);
      return;
    }

    try {
      const res = await convexClient.query(api.auth.me, { sessionToken: token });
      if (res && 'revoked' in res && res.revoked) {
        setDeviceRevoked(true);
        setIsOfflineSession(true);
        setLoading(false);
        return;
      }
      if (res && 'user' in res && res.user) {
        setDeviceRevoked(false);
        applySession(
          token,
          res.user as AuthUser,
          res.settings as WorkspaceUserSettings,
          res.permissions as RolePermissions,
          (res.device as LinkedDeviceSummary | null) ?? null
        );
        setIsOfflineSession(false);
      } else {
        applySession('', null, null);
        setIsOfflineSession(false);
      }
    } catch {
      if (lastUser) {
        setIsOfflineSession(true);
      } else {
        applySession('', null, null);
      }
    } finally {
      setLoading(false);
    }
  }, [applySession]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    const handleOnline = () => {
      if (readStoredString(SESSION_STORAGE_KEY)) {
        void refreshSession();
      }
    };
    const handleOffline = () => {
      if (user) {
        setIsOfflineSession(true);
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshSession, user]);

  const login = useCallback(
    async (identifier: string, password: string): Promise<DeviceLimitChallenge | null> => {
      if (!convexClient) {
        throw new Error('No se encontró la URL del servidor Convex.');
      }
      const device = getOrCreateDeviceDescriptor();
      const res = await convexClient.mutation(api.auth.login, {
        identifier,
        password,
        deviceId: device.deviceId,
        deviceType: device.deviceType,
        deviceLabel: device.label,
        platformHint: device.platformHint,
      });

      if (res.status === 'device_limit') {
        return {
          unlinkToken: res.unlinkToken,
          deviceType: res.deviceType,
          limit: res.limit,
          activeDevices: res.activeDevices as LinkedDeviceSummary[],
        };
      }

      setDeviceRevoked(false);
      applySession(
        res.sessionToken,
        res.user as AuthUser,
        res.settings as WorkspaceUserSettings,
        res.permissions as RolePermissions,
        (res.device as LinkedDeviceSummary | null) ?? null
      );
      setIsOfflineSession(false);
      return null;
    },
    [applySession]
  );

  const completeUnlinkAndLogin = useCallback(
    async (unlinkToken: string, deviceRecordId: string) => {
      if (!convexClient) {
        throw new Error('No hay conexión con el servidor.');
      }
      const device = getOrCreateDeviceDescriptor();
      const res = await convexClient.mutation(api.auth.unlinkDeviceAndCompleteLogin, {
        unlinkToken,
        deviceRecordIdToUnlink: deviceRecordId as Id<'devices'>,
        deviceId: device.deviceId,
        deviceType: device.deviceType,
        deviceLabel: device.label,
        platformHint: device.platformHint,
      });

      setDeviceRevoked(false);
      applySession(
        res.sessionToken,
        res.user as AuthUser,
        res.settings as WorkspaceUserSettings,
        res.permissions as RolePermissions,
        (res.device as LinkedDeviceSummary | null) ?? null
      );
      setIsOfflineSession(false);
    },
    [applySession]
  );

  const logout = useCallback(
    async (unlinkCurrentDevice = false) => {
      const token = readStoredString(SESSION_STORAGE_KEY);
      if (token && convexClient && navigator.onLine) {
        try {
          await convexClient.mutation(api.auth.logout, {
            sessionToken: token,
            unlinkCurrentDevice,
          });
        } catch {
          // Proceed with local sign-out even if server unreachable
        }
      }
      setDeviceRevoked(false);
      applySession('', null, null);
      setIsOfflineSession(false);
    },
    [applySession]
  );

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!convexClient) {
        throw new Error('No hay conexión con el servidor.');
      }
      const token = readStoredString(SESSION_STORAGE_KEY);
      if (!token) {
        throw new Error('Tu sesión ha expirado.');
      }
      await convexClient.mutation(api.auth.changeOwnPassword, {
        sessionToken: token,
        currentPassword,
        newPassword,
      });
    },
    []
  );

  const acknowledgeDeviceRevoked = useCallback(() => {
    setDeviceRevoked(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        sessionToken,
        currentDevice,
        permissions,
        initialSettings,
        isOfflineSession,
        deviceRevoked,
        loading,
        login,
        completeUnlinkAndLogin,
        logout,
        changeOwnPassword,
        refreshSession,
        acknowledgeDeviceRevoked,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider.');
  }
  return ctx;
}
