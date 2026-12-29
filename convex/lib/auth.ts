import { ConvexError } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

const DEFAULT_PBKDF2_ITERATIONS = 100_000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 días
const UNLINK_CHALLENGE_TTL_MS = 1000 * 60 * 10; // 10 minutos

export const MIN_DEVICE_LIMIT = 2;
export const MAX_DEVICE_LIMIT = 5;
export const DEFAULT_MOBILE_DEVICES = 2;
export const DEFAULT_DESKTOP_DEVICES = 2;
export const MAX_MOBILE_DEVICES = DEFAULT_MOBILE_DEVICES;
export const MAX_DESKTOP_DEVICES = DEFAULT_DESKTOP_DEVICES;

export interface GlobalDeviceLimitsDTO {
  maxMobileDevices: number;
  maxDesktopDevices: number;
  minLimit: number;
  maxLimit: number;
  updatedAt: string;
  updatedByUsername?: string;
}

export function clampDeviceLimitFallback(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return fallback;
  if (value < MIN_DEVICE_LIMIT || value > MAX_DEVICE_LIMIT) return fallback;
  return value;
}

export function validateDeviceLimit(value: number, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new ConvexError(
      `El límite de ${label} debe ser un número entero entre ${MIN_DEVICE_LIMIT} y ${MAX_DEVICE_LIMIT}.`
    );
  }
  if (value < MIN_DEVICE_LIMIT || value > MAX_DEVICE_LIMIT) {
    throw new ConvexError(
      `El límite de ${label} debe estar entre ${MIN_DEVICE_LIMIT} y ${MAX_DEVICE_LIMIT}.`
    );
  }
  return value;
}

export async function getGlobalDeviceLimits(
  ctx: QueryCtx | MutationCtx
): Promise<GlobalDeviceLimitsDTO> {
  const doc = await ctx.db
    .query('systemSettings')
    .withIndex('by_key', (q) => q.eq('key', 'device_limits'))
    .first();

  if (!doc) {
    return {
      maxMobileDevices: DEFAULT_MOBILE_DEVICES,
      maxDesktopDevices: DEFAULT_DESKTOP_DEVICES,
      minLimit: MIN_DEVICE_LIMIT,
      maxLimit: MAX_DEVICE_LIMIT,
      updatedAt: new Date(0).toISOString(),
    };
  }

  return {
    maxMobileDevices: clampDeviceLimitFallback(doc.maxMobileDevices, DEFAULT_MOBILE_DEVICES),
    maxDesktopDevices: clampDeviceLimitFallback(doc.maxDesktopDevices, DEFAULT_DESKTOP_DEVICES),
    minLimit: MIN_DEVICE_LIMIT,
    maxLimit: MAX_DEVICE_LIMIT,
    updatedAt: doc.updatedAt,
    updatedByUsername: doc.updatedByUsername,
  };
}

export function resolveEffectiveDeviceLimits(
  user: Pick<Doc<'users'>, 'maxMobileDevices' | 'maxDesktopDevices'>,
  globalLimits: Pick<GlobalDeviceLimitsDTO, 'maxMobileDevices' | 'maxDesktopDevices'>
): {
  maxMobileDevices: number;
  maxDesktopDevices: number;
  customMaxMobileDevices?: number;
  customMaxDesktopDevices?: number;
  usesCustomDeviceLimits: boolean;
} {
  const customMobile =
    typeof user.maxMobileDevices === 'number' &&
    Number.isInteger(user.maxMobileDevices) &&
    user.maxMobileDevices >= MIN_DEVICE_LIMIT &&
    user.maxMobileDevices <= MAX_DEVICE_LIMIT
      ? user.maxMobileDevices
      : undefined;
  const customDesktop =
    typeof user.maxDesktopDevices === 'number' &&
    Number.isInteger(user.maxDesktopDevices) &&
    user.maxDesktopDevices >= MIN_DEVICE_LIMIT &&
    user.maxDesktopDevices <= MAX_DEVICE_LIMIT
      ? user.maxDesktopDevices
      : undefined;

  return {
    maxMobileDevices: customMobile ?? globalLimits.maxMobileDevices,
    maxDesktopDevices: customDesktop ?? globalLimits.maxDesktopDevices,
    customMaxMobileDevices: customMobile,
    customMaxDesktopDevices: customDesktop,
    usesCustomDeviceLimits: customMobile !== undefined || customDesktop !== undefined,
  };
}

export async function getEffectiveUserDeviceLimits(
  ctx: QueryCtx | MutationCtx,
  user: Pick<Doc<'users'>, 'maxMobileDevices' | 'maxDesktopDevices'>
) {
  const globalLimits = await getGlobalDeviceLimits(ctx);
  return resolveEffectiveDeviceLimits(user, globalLimits);
}

export interface RolePermissionsDTO {
  role: 'user' | 'admin';
  registerDeliveries: boolean;
  manageCatalog: boolean;
  exportReports: boolean;
  manageBackups: boolean;
  viewAnalytics: boolean;
  manageOwnPin: boolean;
  updatedAt: string;
  updatedByUsername?: string;
}

export interface SpecialistPermissionsDTO {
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

export const DEFAULT_USER_PERMISSIONS: Omit<RolePermissionsDTO, 'updatedAt'> = {
  role: 'user',
  registerDeliveries: true,
  manageCatalog: true,
  exportReports: true,
  manageBackups: true,
  viewAnalytics: true,
  manageOwnPin: true,
};

export const DEFAULT_SPECIALIST_PERMISSIONS: Omit<SpecialistPermissionsDTO, 'updatedAt'> = {
  role: 'specialist',
  viewAllStations: true,
  viewGeneralStats: true,
  viewIncidentalStats: true,
  viewInstrumentalStats: true,
  exportStatsReports: true,
  switchWorkspaceMode: true,
  manageOwnPin: true,
};

// Admin is strictly blocked from creating, editing, or deleting productions.
export const LOCKED_ADMIN_PERMISSIONS: Omit<RolePermissionsDTO, 'updatedAt'> = {
  role: 'admin',
  registerDeliveries: false,
  manageCatalog: false,
  exportReports: false,
  manageBackups: false,
  viewAnalytics: false,
  manageOwnPin: true,
};

export type PermissionKey =
  | 'registerDeliveries'
  | 'manageCatalog'
  | 'exportReports'
  | 'manageBackups'
  | 'viewAnalytics'
  | 'manageOwnPin';

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0) {
    throw new Error('Hex string inválida');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    out[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }
  return out;
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function generateSharedClientId(): string {
  return crypto.randomUUID();
}

export async function hashPassword(
  password: string,
  saltHex?: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<{ hash: string; salt: string; iterations: number }> {
  const salt = saltHex ?? generateSaltHex(16);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = hexToBytes(salt);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return {
    hash: bytesToHex(new Uint8Array(derivedBits)),
    salt,
    iterations,
  };
}

export async function verifyPassword(
  password: string,
  storedHash: string,
  storedSalt: string,
  iterations: number
): Promise<boolean> {
  if (!password) return false;
  const candidate = await hashPassword(password, storedSalt, iterations);
  return timingSafeEqualHex(candidate.hash, storedHash);
}

export function getSessionExpiresAt(): number {
  return Date.now() + SESSION_TTL_MS;
}

export function getUnlinkChallengeExpiresAt(): number {
  return Date.now() + UNLINK_CHALLENGE_TTL_MS;
}

export function normalizeIdentifier(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string {
  const clean = normalizeIdentifier(raw);
  if (clean.length < 3 || clean.length > 32) {
    throw new ConvexError('El usuario debe tener entre 3 y 32 caracteres.');
  }
  if (!/^[a-z0-9._-]+$/.test(clean)) {
    throw new ConvexError(
      'El usuario solo puede contener letras, números, punto, guion y guion bajo.'
    );
  }
  return clean;
}

export function validateEmail(raw?: string): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().toLowerCase();
  if (!clean) return undefined;
  if (clean.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new ConvexError('El correo electrónico no tiene un formato válido.');
  }
  return clean;
}

export function validatePhone(raw?: string): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) return undefined;
  if (clean.length < 6 || clean.length > 30 || !/^[0-9+\-() ]+$/.test(clean)) {
    throw new ConvexError('El número de móvil no tiene un formato válido.');
  }
  return clean;
}

export function validatePasswordOrPin(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length < 4 || trimmed.length > 64) {
    throw new ConvexError('La contraseña o PIN debe tener entre 4 y 64 caracteres.');
  }
  return trimmed;
}

export function sanitizeDeviceId(raw?: string): string {
  if (!raw) return '';
  const clean = raw.trim();
  if (clean.length < 8 || clean.length > 80) return '';
  return clean.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

export function sanitizeDeviceLabel(raw?: string, type: 'mobile' | 'desktop' = 'desktop'): string {
  const fallback = type === 'mobile' ? 'Teléfono móvil' : 'Computadora';
  if (!raw) return fallback;
  const clean = raw.trim().replace(/\s+/g, ' ').slice(0, 60);
  return clean || fallback;
}

export interface SafeUserDTO {
  id: Id<'users'>;
  username: string;
  email?: string;
  phone?: string;
  displayName: string;
  stationName: string;
  role: 'admin' | 'user';
  isSpecialist: boolean;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export function toSafeUser(user: Doc<'users'>): SafeUserDTO {
  return {
    id: user._id,
    username: user.username,
    email: user.email,
    phone: user.phone,
    displayName: user.displayName,
    stationName: user.stationName || 'SRG Música',
    role: user.role,
    isSpecialist: Boolean(user.isSpecialist && user.role !== 'admin'),
    active: user.active,
    mustChangePassword: Boolean(user.mustChangePassword),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export async function getEffectiveRolePermissions(
  ctx: QueryCtx | MutationCtx,
  role: 'user' | 'admin'
): Promise<RolePermissionsDTO> {
  if (role === 'admin') {
    const doc = await ctx.db
      .query('rolePermissions')
      .withIndex('by_role', (q) => q.eq('role', 'admin'))
      .first();
    return {
      ...LOCKED_ADMIN_PERMISSIONS,
      updatedAt: doc?.updatedAt || new Date(0).toISOString(),
      updatedByUsername: doc?.updatedByUsername,
    };
  }

  const doc = await ctx.db
    .query('rolePermissions')
    .withIndex('by_role', (q) => q.eq('role', 'user'))
    .first();

  if (!doc) {
    return {
      ...DEFAULT_USER_PERMISSIONS,
      updatedAt: new Date(0).toISOString(),
    };
  }

  return {
    role: 'user',
    registerDeliveries: doc.registerDeliveries,
    manageCatalog: doc.manageCatalog,
    exportReports: doc.exportReports,
    manageBackups: doc.manageBackups,
    viewAnalytics: doc.viewAnalytics,
    manageOwnPin: doc.manageOwnPin,
    updatedAt: doc.updatedAt,
    updatedByUsername: doc.updatedByUsername,
  };
}

export async function getEffectiveSpecialistPermissions(
  ctx: QueryCtx | MutationCtx
): Promise<SpecialistPermissionsDTO> {
  const doc = await ctx.db
    .query('rolePermissions')
    .withIndex('by_role', (q) => q.eq('role', 'specialist'))
    .first();

  if (!doc) {
    return {
      ...DEFAULT_SPECIALIST_PERMISSIONS,
      updatedAt: new Date(0).toISOString(),
    };
  }

  return {
    role: 'specialist',
    viewAllStations: doc.viewAllStations ?? true,
    viewGeneralStats: doc.viewGeneralStats ?? true,
    viewIncidentalStats: doc.viewIncidentalStats ?? true,
    viewInstrumentalStats: doc.viewInstrumentalStats ?? true,
    exportStatsReports: doc.exportStatsReports ?? true,
    switchWorkspaceMode: doc.switchWorkspaceMode ?? true,
    manageOwnPin: doc.manageOwnPin ?? true,
    updatedAt: doc.updatedAt,
    updatedByUsername: doc.updatedByUsername,
  };
}

export async function requireSession(
  ctx: QueryCtx | MutationCtx,
  sessionToken: string,
  expectedPurpose: 'session' | 'device_unlink' = 'session'
): Promise<{ user: Doc<'users'>; session: Doc<'sessions'>; device: Doc<'devices'> | null }> {
  if (!sessionToken || sessionToken.length < 20) {
    throw new ConvexError('Sesión no válida. Inicia sesión nuevamente.');
  }
  const tokenHash = await sha256Hex(sessionToken);
  const session = await ctx.db
    .query('sessions')
    .withIndex('by_tokenHash', (q) => q.eq('tokenHash', tokenHash))
    .first();

  if (!session) {
    throw new ConvexError('Tu sesión ha expirado. Inicia sesión nuevamente.');
  }
  const actualPurpose = session.purpose || 'session';
  if (actualPurpose !== expectedPurpose) {
    throw new ConvexError('Token de sesión inválido para esta operación.');
  }
  if (session.expiresAt < Date.now()) {
    throw new ConvexError('Tu sesión ha expirado. Inicia sesión nuevamente.');
  }
  const user = await ctx.db.get(session.userId);
  if (!user || !user.active) {
    throw new ConvexError('Esta cuenta está inactiva o no existe.');
  }

  let device: Doc<'devices'> | null = null;
  if (actualPurpose === 'session' && session.deviceId) {
    device = await ctx.db
      .query('devices')
      .withIndex('by_user_device', (q) =>
        q.eq('userId', user._id).eq('deviceId', session.deviceId!)
      )
      .first();
    if (!device || device.status === 'revoked') {
      throw new ConvexError('DEVICE_REVOKED: Este dispositivo fue desvinculado por el administrador o el usuario.');
    }
  }

  return { user, session, device };
}

export async function requireAdmin(
  ctx: QueryCtx | MutationCtx,
  sessionToken: string
): Promise<{ user: Doc<'users'>; session: Doc<'sessions'>; device: Doc<'devices'> | null }> {
  const result = await requireSession(ctx, sessionToken);
  if (result.user.role !== 'admin') {
    throw new ConvexError('Acceso restringido solo a administradores.');
  }
  return result;
}

export async function requireProductionUser(
  ctx: QueryCtx | MutationCtx,
  sessionToken: string,
  requiredPermission?: PermissionKey
): Promise<{
  user: Doc<'users'>;
  session: Doc<'sessions'>;
  device: Doc<'devices'> | null;
  permissions: RolePermissionsDTO;
}> {
  const result = await requireSession(ctx, sessionToken);
  if (result.user.role === 'admin') {
    throw new ConvexError(
      'El panel de administración está separado y no puede crear, editar ni eliminar producciones musicales.'
    );
  }
  const permissions = await getEffectiveRolePermissions(ctx, result.user.role);
  if (requiredPermission && !permissions[requiredPermission]) {
    throw new ConvexError('Tu rol no tiene permiso para realizar esta acción.');
  }
  return { ...result, permissions };
}

/**
 * Verifies specialist permission strictly against the user's account record in Convex,
 * never by display name or client flags. Admin accounts can never act as specialists.
 */
export async function requireSpecialist(
  ctx: QueryCtx | MutationCtx,
  sessionToken: string
): Promise<{ user: Doc<'users'>; session: Doc<'sessions'>; device: Doc<'devices'> | null }> {
  const result = await requireSession(ctx, sessionToken);
  if (result.user.role === 'admin' || result.user.isSpecialist !== true) {
    throw new ConvexError('Acceso restringido: esta cuenta no tiene permisos de Especialista.');
  }
  return result;
}

export async function revokeAllUserSessions(
  ctx: MutationCtx,
  userId: Id<'users'>,
  keepSessionId?: Id<'sessions'>
): Promise<void> {
  const sessions = await ctx.db
    .query('sessions')
    .withIndex('by_userId', (q) => q.eq('userId', userId))
    .collect();
  for (const s of sessions) {
    if (keepSessionId && s._id === keepSessionId) continue;
    await ctx.db.delete(s._id);
  }
}

export async function revokeDeviceSessions(
  ctx: MutationCtx,
  userId: Id<'users'>,
  deviceId: string
): Promise<void> {
  const sessions = await ctx.db
    .query('sessions')
    .withIndex('by_userId', (q) => q.eq('userId', userId))
    .collect();
  for (const s of sessions) {
    if (s.deviceId === deviceId) {
      await ctx.db.delete(s._id);
    }
  }
}

export async function appendAuditLog(
  ctx: MutationCtx,
  userId: Id<'users'>,
  action: string,
  details: string
): Promise<void> {
  await ctx.db.insert('auditLogs', {
    userId,
    action,
    details: details.slice(0, 300),
    timestamp: new Date().toISOString(),
  });
}

export async function appendAdminAuditLog(
  ctx: MutationCtx,
  actor: Doc<'users'>,
  action: string,
  targetType: 'user' | 'device' | 'permissions',
  targetLabel: string,
  details: string,
  targetId?: string
): Promise<void> {
  await ctx.db.insert('adminAuditLogs', {
    actorUserId: actor._id,
    actorUsername: actor.username,
    action,
    targetType,
    targetId,
    targetLabel: targetLabel.slice(0, 120),
    details: details.slice(0, 300),
    timestamp: new Date().toISOString(),
  });
}
