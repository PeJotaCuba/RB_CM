export type ThemePreference = 'light' | 'dark' | 'system';

export type ModuleId = 'producciones';

export type ProduccionesViewId =
  | 'dashboard'
  | 'matriz'
  | 'agenda'
  | 'catalogo'
  | 'reportes'
  | 'respaldos'
  | 'guia';

export type ViewId = ProduccionesViewId;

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
  id?: number;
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
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryRecord {
  id?: number;
  programId: number;
  date: string; // 'YYYY-MM-DD'
  status: DeliveryStatus;
  note?: string;
  updatedAt: string;
}

export interface SettingEntry<T = unknown> {
  key: string;
  value: T;
}

export interface AuditLogEntry {
  id?: number;
  action: string;
  details: string;
  timestamp: string;
}

export interface RadioControlBackup {
  schemaVersion: number;
  app: string;
  exportedAt: string;
  stationName: string;
  programs: Program[];
  deliveries: DeliveryRecord[];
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
    | 'HelpCircle';
  mobileQuickNav?: boolean;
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
