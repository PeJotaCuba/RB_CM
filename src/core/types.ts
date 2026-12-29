export type ThemePreference = 'light' | 'dark' | 'system';

export type UserRole = 'admin' | 'user';

export type DeviceType = 'mobile' | 'desktop';

export interface RolePermissions {
  role: UserRole;
  registerDeliveries: boolean;
  manageCatalog: boolean;
  exportReports: boolean;
  manageBackups: boolean;
  viewAnalytics: boolean;
  manageOwnPin: boolean;
  updatedAt: string;
  updatedByUsername?: string;
}

export const DEFAULT_USER_ROLE_PERMISSIONS: RolePermissions = {
  role: 'user',
  registerDeliveries: true,
  manageCatalog: true,
  exportReports: true,
  manageBackups: true,
  viewAnalytics: true,
  manageOwnPin: true,
  updatedAt: new Date(0).toISOString(),
};

export interface SpecialistRolePermissions {
  role: 'specialist';
  viewAllStations: boolean;
  viewGeneralStats: boolean;
  viewIncidentalStats: boolean;
  viewInstrumentalStats: boolean;
  exportStatsReports: boolean;
  switchWorkspaceMode: boolean;
  manageOwnPin: boolean;
  updatedAt: string;
  updatedByUsername?: string;
}

export type AuditCategory =
  | 'auth'
  | 'sync'
  | 'device'
  | 'user'
  | 'permissions'
  | 'security'
  | 'activity';

export interface AdminRealtimeAuditEntry {
  id: string;
  source: 'admin' | 'user';
  category: AuditCategory;
  actionLabel: string;
  actorUsername: string;
  actorDisplayName: string;
  actorRole: UserRole;
  isSpecialist: boolean;
  stationName: string;
  targetLabel: string;
  details: string;
  timestamp: string;
}

export interface LinkedDeviceSummary {
  id: string;
  deviceId: string;
  deviceType: DeviceType;
  label: string;
  platformHint?: string;
  status: 'active' | 'revoked';
  registeredAt: string;
  lastSeenAt: string;
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'pending' | 'error' | 'never';
  pendingChangesCount?: number;
  lastSyncError?: string;
  isCurrent?: boolean;
  revokedAt?: string;
  revokedByUsername?: string;
}

export interface DeviceLimitChallenge {
  unlinkToken: string;
  deviceType: DeviceType;
  limit: number;
  activeDevices: LinkedDeviceSummary[];
}

export type WorkspaceMode = 'user' | 'specialist';

export interface SpecialistStationOption {
  id: string;
  name: string;
  configured: boolean;
}

export interface AuthUser {
  id: string;
  username: string;
  email?: string;
  phone?: string;
  displayName: string;
  stationName: string;
  role: UserRole;
  isSpecialist?: boolean;
  active: boolean;
  mustChangePassword?: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface ManagedUserSummary extends AuthUser {
  mobileDeviceCount: number;
  desktopDeviceCount: number;
  maxMobileDevices: number;
  maxDesktopDevices: number;
  customMaxMobileDevices?: number;
  customMaxDesktopDevices?: number;
  usesCustomDeviceLimits?: boolean;
}

export interface WorkspaceUserSettings {
  stationName: string;
  theme: ThemePreference;
  onboardingCompleted: boolean;
  mondayAckWeek: string;
  lastBackupAt: string;
  updatedAt?: string;
}

export type ModuleId = 'producciones' | 'estadisticas';

export type ProduccionesViewId =
  | 'dashboard'
  | 'matriz'
  | 'agenda'
  | 'catalogo'
  | 'reportes'
  | 'respaldos'
  | 'guia';

export type EstadisticasViewId =
  | 'stats_generales'
  | 'stats_incidental'
  | 'stats_instrumental'
  | 'stats_validacion';

export type AdminViewId =
  | 'admin_users'
  | 'admin_devices'
  | 'admin_permissions'
  | 'admin_sync';

export type ViewId = ProduccionesViewId | EstadisticasViewId | AdminViewId;

export type FrequencyType =
  | 'L-V'
  | 'L-S'
  | 'D-V'
  | 'L-D'
  | 'S'
  | 'D'
  | 'CUSTOM'
  | 'ESP';

export type DeliveryStatus = 'delivered' | 'pending' | 'no_emission';

export interface Program {
  id?: string;
  clientId?: string;
  code: string;
  name: string;
  frequencyType: FrequencyType;
  daysOfWeek: number[]; // 0 = Domingo ... 6 = Sábado
  isSpecial: boolean;
  scheduleTime?: string;
  responsible?: string;
  notes?: string;
  active: boolean;
  orderIndex: number;
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryRecord {
  id?: string;
  clientId?: string;
  programId: string;
  programClientId?: string;
  date: string; // 'YYYY-MM-DD'
  status: DeliveryStatus;
  note?: string;
  deletedAt?: string;
  updatedAt: string;
}

export interface SyncQueueEntry {
  id?: number;
  userId: string;
  entityType: 'program' | 'delivery' | 'settings';
  entityKey: string;
  op: 'upsert' | 'delete';
  payload: Record<string, unknown>;
  updatedAt: string;
  deviceId: string;
  attempts: number;
  lastError?: string;
}

export interface SyncStatusState {
  phase: 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'revoked';
  pendingCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
}

export interface SettingEntry<T = unknown> {
  key: string;
  value: T;
}

export interface AuditLogEntry {
  id?: string | number;
  action: string;
  details: string;
  timestamp: string;
}

export interface RadioControlBackup {
  schemaVersion: number;
  app: string;
  exportedAt: string;
  stationName: string;
  programs: Array<Omit<Program, 'id'> & { id?: string | number }>;
  deliveries: Array<
    Omit<DeliveryRecord, 'id' | 'programId'> & {
      id?: string | number;
      programId: string | number;
    }
  >;
  settings: {
    stationName?: string;
    theme?: ThemePreference;
  };
}

export interface BackupPreview {
  valid: boolean;
  error?: string;
  backup?: RadioControlBackup;
  programCount: number;
  deliveryCount: number;
  minDate: string | null;
  maxDate: string | null;
  exportedAt: string;
  stationName: string;
}

export interface SubViewDefinition {
  id: ViewId;
  label: string;
  shortLabel: string;
  description: string;
  iconName:
    | 'LayoutDashboard'
    | 'Grid3X3'
    | 'CalendarCheck2'
    | 'Radio'
    | 'FileSpreadsheet'
    | 'HardDriveDownload'
    | 'HelpCircle'
    | 'Users'
    | 'Smartphone'
    | 'ShieldCheck'
    | 'RefreshCw'
    | 'BarChart3'
    | 'Sparkles'
    | 'Music2';
  mobileQuickNav?: boolean;
  adminOnly?: boolean;
}

export interface StationModuleDefinition {
  id: ModuleId;
  name: string;
  shortName: string;
  description: string;
  status: 'active' | 'planned';
  iconName: 'Music2' | 'Disc3' | 'Mic2' | 'CalendarClock';
  views: SubViewDefinition[];
}
