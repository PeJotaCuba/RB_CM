import { ConvexError, v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import {
  DEFAULT_SPECIALIST_PERMISSIONS,
  DEFAULT_USER_PERMISSIONS,
  LOCKED_ADMIN_PERMISSIONS,
  appendAdminAuditLog,
  getEffectiveSpecialistPermissions,
  getEffectiveUserDeviceLimits,
  getGlobalDeviceLimits,
  requireAdmin,
  resolveEffectiveDeviceLimits,
  revokeDeviceSessions,
  toSafeUser,
  validateDeviceLimit,
} from './lib/auth';

/**
 * Dedicated Admin Panel API.
 * Strictly separated from production content: none of these queries return
 * program names, deliveries, notes, or dates of musical productions.
 */

export const listAllDevices = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const [devices, users] = await Promise.all([
      ctx.db.query('devices').collect(),
      ctx.db.query('users').collect(),
    ]);
    const userMap = new Map(users.map((u) => [u._id, u]));

    return devices
      .map((d) => {
        const owner = userMap.get(d.userId);
        return {
          id: d._id,
          userId: d.userId,
          username: owner?.username || 'desconocido',
          displayName: owner?.displayName || 'Usuario',
          stationName: owner?.stationName || 'SRG Música',
          userRole: owner?.role || 'user',
          deviceId: d.deviceId,
          deviceType: d.deviceType,
          label: d.label,
          platformHint: d.platformHint || '',
          status: d.status,
          registeredAt: d.registeredAt,
          lastSeenAt: d.lastSeenAt,
          lastSyncAt: d.lastSyncAt,
          lastSyncStatus: d.lastSyncStatus || 'never',
          pendingChangesCount: d.pendingChangesCount ?? 0,
          lastSyncError: d.lastSyncError || '',
          revokedAt: d.revokedAt,
          revokedByUsername: d.revokedByUsername,
        };
      })
      .sort((a, b) => (b.lastSeenAt || '').localeCompare(a.lastSeenAt || ''));
  },
});

export const getDevicesOverview = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const [devices, users, globalLimits] = await Promise.all([
      ctx.db.query('devices').collect(),
      ctx.db.query('users').collect(),
      getGlobalDeviceLimits(ctx),
    ]);
    const userMap = new Map(users.map((u) => [u._id, u]));

    let customUsersCount = 0;
    const userSummaries = users
      .map((u) => {
        const userActiveDevices = devices.filter(
          (d) => d.userId === u._id && d.status === 'active'
        );
        const mobileCount = userActiveDevices.filter((d) => d.deviceType === 'mobile').length;
        const desktopCount = userActiveDevices.filter((d) => d.deviceType === 'desktop').length;
        const lastActive = userActiveDevices
          .map((d) => d.lastSeenAt || '')
          .sort()
          .reverse()[0];
        const effectiveLimits = resolveEffectiveDeviceLimits(u, globalLimits);
        const usesCustom = u.role !== 'admin' && effectiveLimits.usesCustomDeviceLimits;
        if (usesCustom) customUsersCount += 1;
        return {
          userId: u._id,
          username: u.username,
          displayName: u.displayName,
          stationName: u.stationName || 'SRG Música',
          role: u.role,
          isSpecialist: Boolean(u.isSpecialist && u.role !== 'admin'),
          active: u.active,
          mobileCount,
          desktopCount,
          maxMobileDevices: effectiveLimits.maxMobileDevices,
          maxDesktopDevices: effectiveLimits.maxDesktopDevices,
          customMaxMobileDevices: effectiveLimits.customMaxMobileDevices,
          customMaxDesktopDevices: effectiveLimits.customMaxDesktopDevices,
          usesCustomDeviceLimits: usesCustom,
          lastSeenAt: lastActive || u.lastLoginAt || null,
        };
      })
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'user' ? -1 : 1;
        return a.displayName.localeCompare(b.displayName, 'es');
      });

    const deviceRows = devices
      .map((d) => {
        const owner = userMap.get(d.userId);
        return {
          id: d._id,
          userId: d.userId,
          username: owner?.username || 'desconocido',
          displayName: owner?.displayName || 'Usuario',
          stationName: owner?.stationName || 'SRG Música',
          userRole: owner?.role || 'user',
          isSpecialist: Boolean(owner?.isSpecialist && owner?.role !== 'admin'),
          deviceId: d.deviceId,
          deviceType: d.deviceType,
          label: d.label,
          platformHint: d.platformHint || '',
          status: d.status,
          registeredAt: d.registeredAt,
          lastSeenAt: d.lastSeenAt,
          lastSyncAt: d.lastSyncAt,
          lastSyncStatus: d.lastSyncStatus || 'never',
          pendingChangesCount: d.pendingChangesCount ?? 0,
          lastSyncError: d.lastSyncError || '',
          revokedAt: d.revokedAt,
          revokedByUsername: d.revokedByUsername,
        };
      })
      .sort((a, b) => (b.lastSeenAt || '').localeCompare(a.lastSeenAt || ''));

    return {
      limits: {
        ...globalLimits,
        customUsersCount,
      },
      userSummaries,
      devices: deviceRows,
    };
  },
});

export const updateGlobalDeviceLimits = mutation({
  args: {
    sessionToken: v.string(),
    maxMobileDevices: v.number(),
    maxDesktopDevices: v.number(),
    clearUserOverrides: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const maxMobile = validateDeviceLimit(args.maxMobileDevices, 'móviles');
    const maxDesktop = validateDeviceLimit(args.maxDesktopDevices, 'PC');
    const now = new Date().toISOString();

    const existing = await ctx.db
      .query('systemSettings')
      .withIndex('by_key', (q) => q.eq('key', 'device_limits'))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        maxMobileDevices: maxMobile,
        maxDesktopDevices: maxDesktop,
        updatedAt: now,
        updatedByUserId: adminUser._id,
        updatedByUsername: adminUser.username,
      });
    } else {
      await ctx.db.insert('systemSettings', {
        key: 'device_limits',
        maxMobileDevices: maxMobile,
        maxDesktopDevices: maxDesktop,
        updatedAt: now,
        updatedByUserId: adminUser._id,
        updatedByUsername: adminUser.username,
      });
    }

    let clearedOverridesCount = 0;
    if (args.clearUserOverrides) {
      const allUsers = await ctx.db.query('users').collect();
      for (const u of allUsers) {
        if (u.maxMobileDevices !== undefined || u.maxDesktopDevices !== undefined) {
          await ctx.db.patch(u._id, {
            maxMobileDevices: undefined,
            maxDesktopDevices: undefined,
            updatedAt: now,
          });
          clearedOverridesCount += 1;
        }
      }
    }

    const detail = args.clearUserOverrides
      ? `Límite global actualizado: ${maxMobile} móviles y ${maxDesktop} PC por usuario (${clearedOverridesCount} ajustes individuales restablecidos al global).`
      : `Límite global actualizado: ${maxMobile} móviles y ${maxDesktop} PC por usuario (se conservan los ajustes individuales).`;

    await appendAdminAuditLog(
      ctx,
      adminUser,
      'device_limits_global_updated',
      'device',
      'Límite global de dispositivos',
      detail
    );

    return {
      ok: true,
      maxMobileDevices: maxMobile,
      maxDesktopDevices: maxDesktop,
      clearedOverridesCount,
    };
  },
});

export const updateUserDeviceLimits = mutation({
  args: {
    sessionToken: v.string(),
    targetUserId: v.id('users'),
    useGlobal: v.boolean(),
    maxMobileDevices: v.optional(v.union(v.number(), v.null())),
    maxDesktopDevices: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const target = await ctx.db.get(args.targetUserId);
    if (!target) {
      throw new ConvexError('Usuario no encontrado.');
    }
    if (target.role === 'admin') {
      throw new ConvexError('Las cuentas de administrador no tienen límite de dispositivos.');
    }

    const now = new Date().toISOString();
    let nextMobile: number | undefined;
    let nextDesktop: number | undefined;
    let detail: string;

    if (args.useGlobal) {
      nextMobile = undefined;
      nextDesktop = undefined;
      const globalLimits = await getGlobalDeviceLimits(ctx);
      detail = `Restableció a @${target.username} al límite global (${globalLimits.maxMobileDevices} móviles y ${globalLimits.maxDesktopDevices} PC).`;
    } else {
      nextMobile =
        args.maxMobileDevices === null || args.maxMobileDevices === undefined
          ? undefined
          : validateDeviceLimit(args.maxMobileDevices, 'móviles');
      nextDesktop =
        args.maxDesktopDevices === null || args.maxDesktopDevices === undefined
          ? undefined
          : validateDeviceLimit(args.maxDesktopDevices, 'PC');
      if (nextMobile === undefined && nextDesktop === undefined) {
        const globalLimits = await getGlobalDeviceLimits(ctx);
        detail = `Restableció a @${target.username} al límite global (${globalLimits.maxMobileDevices} móviles y ${globalLimits.maxDesktopDevices} PC).`;
      } else {
        detail = `Cupo personalizado para @${target.username}: ${nextMobile ?? 'global'} móviles y ${nextDesktop ?? 'global'} PC.`;
      }
    }

    await ctx.db.patch(target._id, {
      maxMobileDevices: nextMobile,
      maxDesktopDevices: nextDesktop,
      updatedAt: now,
    });

    await appendAdminAuditLog(
      ctx,
      adminUser,
      'device_limits_user_updated',
      'device',
      `${target.username} · Cupo de equipos`,
      detail,
      target._id
    );

    const effective = await getEffectiveUserDeviceLimits(ctx, {
      maxMobileDevices: nextMobile,
      maxDesktopDevices: nextDesktop,
    });
    return {
      ok: true,
      ...effective,
    };
  },
});

export const revokeDeviceAccess = mutation({
  args: {
    sessionToken: v.string(),
    deviceRecordId: v.id('devices'),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const device = await ctx.db.get(args.deviceRecordId);
    if (!device) {
      throw new ConvexError('Dispositivo no encontrado.');
    }
    if (device.status === 'revoked') {
      return { ok: true };
    }

    const owner = await ctx.db.get(device.userId);
    const now = new Date().toISOString();

    await ctx.db.patch(device._id, {
      status: 'revoked',
      revokedAt: now,
      revokedByUserId: adminUser._id,
      revokedByUsername: adminUser.username,
    });

    await revokeDeviceSessions(ctx, device.userId, device.deviceId);
    await appendAdminAuditLog(
      ctx,
      adminUser,
      'device_revoked',
      'device',
      `${owner?.username || 'usuario'} · ${device.label}`,
      `Acceso revocado al equipo ${device.deviceType === 'mobile' ? 'móvil' : 'de computadora'} "${device.label}".`,
      device.deviceId
    );

    return { ok: true };
  },
});

export const deleteDeviceRecord = mutation({
  args: {
    sessionToken: v.string(),
    deviceRecordId: v.id('devices'),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const device = await ctx.db.get(args.deviceRecordId);
    if (!device) {
      throw new ConvexError('Dispositivo no encontrado.');
    }
    const owner = await ctx.db.get(device.userId);
    await revokeDeviceSessions(ctx, device.userId, device.deviceId);
    await ctx.db.delete(device._id);
    await appendAdminAuditLog(
      ctx,
      adminUser,
      'device_deleted',
      'device',
      `${owner?.username || 'usuario'} · ${device.label}`,
      `Eliminó definitivamente el equipo ${device.deviceType === 'mobile' ? 'móvil' : 'PC'} "${device.label}" y liberó el cupo.`,
      device.deviceId
    );
    return { ok: true };
  },
});

export const reactivateDeviceAccess = mutation({
  args: {
    sessionToken: v.string(),
    deviceRecordId: v.id('devices'),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const device = await ctx.db.get(args.deviceRecordId);
    if (!device) {
      throw new ConvexError('Dispositivo no encontrado.');
    }
    if (device.status === 'active') return { ok: true };
    const owner = await ctx.db.get(device.userId);
    if (owner && owner.role === 'user') {
      const [allUserDevices, effectiveLimits] = await Promise.all([
        ctx.db
          .query('devices')
          .withIndex('by_userId', (q) => q.eq('userId', device.userId))
          .collect(),
        getEffectiveUserDeviceLimits(ctx, owner),
      ]);
      const sameTypeActive = allUserDevices.filter(
        (d) =>
          d.status === 'active' &&
          d.deviceType === device.deviceType &&
          d._id !== device._id
      );
      const limit =
        device.deviceType === 'mobile'
          ? effectiveLimits.maxMobileDevices
          : effectiveLimits.maxDesktopDevices;
      if (sameTypeActive.length >= limit) {
        throw new ConvexError(
          `El usuario ya tiene ${limit} equipos ${device.deviceType === 'mobile' ? 'móviles' : 'PC'} activos. Desactiva o elimina otro o amplía su cupo.`
        );
      }
    }
    const now = new Date().toISOString();
    await ctx.db.patch(device._id, {
      status: 'active',
      lastSeenAt: now,
      revokedAt: undefined,
      revokedByUserId: undefined,
      revokedByUsername: undefined,
    });
    await appendAdminAuditLog(
      ctx,
      adminUser,
      'device_reactivated',
      'device',
      `${owner?.username || 'usuario'} · ${device.label}`,
      `Reactivó el equipo ${device.deviceType === 'mobile' ? 'móvil' : 'PC'} "${device.label}".`,
      device.deviceId
    );
    return { ok: true };
  },
});

export const getRolePermissions = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const [rows, specialist, globalLimits] = await Promise.all([
      ctx.db.query('rolePermissions').collect(),
      getEffectiveSpecialistPermissions(ctx),
      getGlobalDeviceLimits(ctx),
    ]);
    const userDoc = rows.find((r) => r.role === 'user');
    const adminDoc = rows.find((r) => r.role === 'admin');

    return {
      user: userDoc
        ? {
            role: 'user' as const,
            registerDeliveries: userDoc.registerDeliveries,
            manageCatalog: userDoc.manageCatalog,
            exportReports: userDoc.exportReports,
            manageBackups: userDoc.manageBackups,
            viewAnalytics: userDoc.viewAnalytics,
            manageOwnPin: userDoc.manageOwnPin,
            updatedAt: userDoc.updatedAt,
            updatedByUsername: userDoc.updatedByUsername || 'sistema',
          }
        : {
            ...DEFAULT_USER_PERMISSIONS,
            updatedAt: new Date(0).toISOString(),
            updatedByUsername: 'sistema',
          },
      specialist: {
        ...specialist,
        updatedByUsername: specialist.updatedByUsername || 'sistema',
      },
      admin: {
        ...LOCKED_ADMIN_PERMISSIONS,
        updatedAt: adminDoc?.updatedAt || new Date(0).toISOString(),
        updatedByUsername: adminDoc?.updatedByUsername || 'sistema',
      },
      limits: {
        maxMobileDevices: globalLimits.maxMobileDevices,
        maxDesktopDevices: globalLimits.maxDesktopDevices,
        minLimit: globalLimits.minLimit,
        maxLimit: globalLimits.maxLimit,
      },
    };
  },
});

export const updateUserRolePermissions = mutation({
  args: {
    sessionToken: v.string(),
    registerDeliveries: v.boolean(),
    manageCatalog: v.boolean(),
    exportReports: v.boolean(),
    manageBackups: v.boolean(),
    viewAnalytics: v.boolean(),
    manageOwnPin: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const now = new Date().toISOString();

    const existing = await ctx.db
      .query('rolePermissions')
      .withIndex('by_role', (q) => q.eq('role', 'user'))
      .first();

    const patch = {
      role: 'user' as const,
      registerDeliveries: args.registerDeliveries,
      manageCatalog: args.manageCatalog,
      exportReports: args.exportReports,
      manageBackups: args.manageBackups,
      viewAnalytics: args.viewAnalytics,
      manageOwnPin: args.manageOwnPin,
      updatedAt: now,
      updatedByUserId: adminUser._id,
      updatedByUsername: adminUser.username,
    };

    if (existing) {
      await ctx.db.patch(existing._id, patch);
    } else {
      await ctx.db.insert('rolePermissions', patch);
    }

    const summary = [
      `Entregas: ${args.registerDeliveries ? 'Sí' : 'No'}`,
      `Catálogo: ${args.manageCatalog ? 'Sí' : 'No'}`,
      `Reportes: ${args.exportReports ? 'Sí' : 'No'}`,
      `Respaldos: ${args.manageBackups ? 'Sí' : 'No'}`,
      `Estadísticas: ${args.viewAnalytics ? 'Sí' : 'No'}`,
      `Cambiar PIN: ${args.manageOwnPin ? 'Sí' : 'No'}`,
    ].join(' · ');

    await appendAdminAuditLog(
      ctx,
      adminUser,
      'permissions_updated',
      'permissions',
      'Rol: Usuario',
      summary
    );

    return patch;
  },
});

export const updateSpecialistRolePermissions = mutation({
  args: {
    sessionToken: v.string(),
    viewAllStations: v.boolean(),
    viewGeneralStats: v.boolean(),
    viewIncidentalStats: v.boolean(),
    viewInstrumentalStats: v.boolean(),
    exportStatsReports: v.boolean(),
    switchWorkspaceMode: v.boolean(),
    manageOwnPin: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const now = new Date().toISOString();

    const existing = await ctx.db
      .query('rolePermissions')
      .withIndex('by_role', (q) => q.eq('role', 'specialist'))
      .first();

    const patch = {
      role: 'specialist' as const,
      registerDeliveries: false,
      manageCatalog: false,
      exportReports: false,
      manageBackups: false,
      viewAnalytics: args.viewGeneralStats || args.viewIncidentalStats || args.viewInstrumentalStats,
      manageOwnPin: args.manageOwnPin,
      viewAllStations: args.viewAllStations,
      viewGeneralStats: args.viewGeneralStats,
      viewIncidentalStats: args.viewIncidentalStats,
      viewInstrumentalStats: args.viewInstrumentalStats,
      exportStatsReports: args.exportStatsReports,
      switchWorkspaceMode: args.switchWorkspaceMode,
      updatedAt: now,
      updatedByUserId: adminUser._id,
      updatedByUsername: adminUser.username,
    };

    if (existing) {
      await ctx.db.patch(existing._id, patch);
    } else {
      await ctx.db.insert('rolePermissions', patch);
    }

    const summary = [
      `6 emisoras / Todas: ${args.viewAllStations ? 'Sí' : 'No'}`,
      `Generales: ${args.viewGeneralStats ? 'Sí' : 'No'}`,
      `Incidental: ${args.viewIncidentalStats ? 'Sí' : 'No'}`,
      `Instrumental: ${args.viewInstrumentalStats ? 'Sí' : 'No'}`,
      `Exportar informes: ${args.exportStatsReports ? 'Sí' : 'No'}`,
      `Alternar modo: ${args.switchWorkspaceMode ? 'Sí' : 'No'}`,
      `Cambiar PIN: ${args.manageOwnPin ? 'Sí' : 'No'}`,
    ].join(' · ');

    await appendAdminAuditLog(
      ctx,
      adminUser,
      'permissions_updated',
      'permissions',
      'Rol: Especialista',
      summary
    );

    return {
      ...DEFAULT_SPECIALIST_PERMISSIONS,
      viewAllStations: args.viewAllStations,
      viewGeneralStats: args.viewGeneralStats,
      viewIncidentalStats: args.viewIncidentalStats,
      viewInstrumentalStats: args.viewInstrumentalStats,
      exportStatsReports: args.exportStatsReports,
      switchWorkspaceMode: args.switchWorkspaceMode,
      manageOwnPin: args.manageOwnPin,
      updatedAt: now,
      updatedByUsername: adminUser.username,
    };
  },
});

export const getSyncOverview = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const [devices, users] = await Promise.all([
      ctx.db.query('devices').collect(),
      ctx.db.query('users').collect(),
    ]);
    const userMap = new Map(users.map((u) => [u._id, u]));

    const deviceRows = devices
      .map((d) => {
        const owner = userMap.get(d.userId);
        return {
          id: d._id,
          username: owner?.username || 'desconocido',
          displayName: owner?.displayName || 'Usuario',
          stationName: owner?.stationName || 'SRG Música',
          deviceType: d.deviceType,
          label: d.label,
          status: d.status,
          lastSeenAt: d.lastSeenAt,
          lastSyncAt: d.lastSyncAt || null,
          lastSyncStatus: d.lastSyncStatus || 'never',
          pendingChangesCount: d.pendingChangesCount ?? 0,
          lastSyncError: d.lastSyncError || '',
        };
      })
      .sort((a, b) => (b.lastSeenAt || '').localeCompare(a.lastSeenAt || ''));

    const activeDevices = deviceRows.filter((d) => d.status === 'active');
    return {
      summary: {
        totalActiveDevices: activeDevices.length,
        totalRevokedDevices: deviceRows.filter((d) => d.status === 'revoked').length,
        devicesWithErrors: activeDevices.filter((d) => d.lastSyncStatus === 'error').length,
        totalPendingChanges: activeDevices.reduce((sum, d) => sum + d.pendingChangesCount, 0),
        syncedRecentlyCount: activeDevices.filter((d) => d.lastSyncStatus === 'ok').length,
      },
      devices: deviceRows,
    };
  },
});

export const listAdminAuditLogs = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const logs = await ctx.db
      .query('adminAuditLogs')
      .withIndex('by_timestamp')
      .order('desc')
      .take(60);

    return logs.map((l) => ({
      id: l._id,
      actorUsername: l.actorUsername,
      action: l.action,
      targetType: l.targetType,
      targetLabel: l.targetLabel,
      details: l.details,
      timestamp: l.timestamp,
    }));
  },
});

function classifyUserAuditAction(action: string): {
  category: 'auth' | 'sync' | 'security' | 'activity';
  label: string;
} {
  switch (action) {
    case 'login':
      return { category: 'auth', label: 'Inicio de sesión' };
    case 'logout':
      return { category: 'auth', label: 'Cierre de sesión' };
    case 'device_limit_blocked':
      return { category: 'security', label: 'Límite de equipos' };
    case 'sync_push':
      return { category: 'sync', label: 'Sincronización' };
    case 'sync_error':
      return { category: 'sync', label: 'Error de sinc.' };
    case 'program_created':
      return { category: 'activity', label: 'Programa agregado' };
    case 'program_updated':
      return { category: 'activity', label: 'Programa editado' };
    case 'program_deleted':
      return { category: 'activity', label: 'Programa eliminado' };
    case 'delivery_created':
      return { category: 'activity', label: 'Entrega registrada' };
    case 'delivery_updated':
      return { category: 'activity', label: 'Entrega editada' };
    case 'delivery_deleted':
      return { category: 'activity', label: 'Entrega eliminada' };
    case 'settings_updated':
      return { category: 'activity', label: 'Ajustes de emisora' };
    case 'stats_general_imported':
      return { category: 'activity', label: 'Estadísticas importadas' };
    case 'stats_general_replaced':
      return { category: 'activity', label: 'Estadísticas reemplazadas' };
    case 'stats_general_deleted':
      return { category: 'activity', label: 'Estadísticas eliminadas' };
    case 'stats_validation_updated':
      return { category: 'activity', label: 'Datos de validación' };
    case 'bayamo_conflict_requested':
      return { category: 'activity', label: 'Solicitud de conflicto' };
    case 'bayamo_conflict_resolved':
      return { category: 'activity', label: 'Conflicto resuelto' };
    case 'password_change':
      return { category: 'security', label: 'Cambio de clave' };
    case 'restore_catalog':
      return { category: 'activity', label: 'Catálogo base' };
    case 'clear_deliveries':
      return { category: 'activity', label: 'Limpieza de entregas' };
    case 'restore_backup':
      return { category: 'activity', label: 'Respaldo restaurado' };
    case 'demo_load':
      return { category: 'activity', label: 'Datos de ejemplo' };
    default:
      return { category: 'activity', label: action };
  }
}

function classifyAdminAuditAction(action: string, targetType: string): {
  category: 'user' | 'device' | 'permissions';
  label: string;
} {
  if (targetType === 'permissions' || action === 'permissions_updated') {
    return { category: 'permissions', label: 'Permisos actualizados' };
  }
  if (targetType === 'device' || action.includes('device')) {
    if (action === 'device_limits_global_updated') {
      return { category: 'device', label: 'Cupo global actualizado' };
    }
    if (action === 'device_limits_user_updated') {
      return { category: 'device', label: 'Cupo de usuario actualizado' };
    }
    if (action === 'device_deleted') return { category: 'device', label: 'Equipo eliminado' };
    if (action === 'device_reactivated') return { category: 'device', label: 'Equipo reactivado' };
    return {
      category: 'device',
      label: action === 'device_revoked' ? 'Equipo desactivado' : 'Equipo desvinculado',
    };
  }
  const map: Record<string, string> = {
    user_created: 'Usuario creado',
    user_updated: 'Usuario editado',
    user_deactivated: 'Usuario desactivado',
    user_reactivated: 'Usuario reactivado',
    user_password_reset: 'Clave restablecida',
  };
  return { category: 'user', label: map[action] || 'Gestión de usuario' };
}

/**
 * Real-time unified activity & audit feed for administrators.
 * Merges administrative events and operational user activity metadata
 * without exposing any musical production titles, notes, or content.
 */
export const listRealtimeAuditLogs = query({
  args: {
    sessionToken: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const takeCount = Math.min(Math.max(Math.floor(args.limit ?? 150), 20), 250);

    const [adminLogs, userLogs, users] = await Promise.all([
      ctx.db
        .query('adminAuditLogs')
        .withIndex('by_timestamp')
        .order('desc')
        .take(takeCount),
      ctx.db
        .query('auditLogs')
        .withIndex('by_timestamp')
        .order('desc')
        .take(takeCount),
      ctx.db.query('users').collect(),
    ]);

    const userById = new Map(users.map((u) => [u._id, u]));
    const userByUsername = new Map(users.map((u) => [u.username, u]));

    const combined = [
      ...adminLogs.map((l) => {
        const actor = userById.get(l.actorUserId) || userByUsername.get(l.actorUsername);
        const cls = classifyAdminAuditAction(l.action, l.targetType);
        return {
          id: `adm_${l._id}`,
          source: 'admin' as const,
          category: cls.category,
          actionLabel: cls.label,
          actorUsername: l.actorUsername,
          actorDisplayName: actor?.displayName || l.actorUsername,
          actorRole: actor?.role || 'admin',
          isSpecialist: Boolean(actor?.isSpecialist && actor?.role !== 'admin'),
          stationName: actor?.stationName || 'SRG Música',
          targetLabel: l.targetLabel,
          details: l.details,
          timestamp: l.timestamp,
        };
      }),
      ...userLogs.map((l) => {
        const actor = userById.get(l.userId);
        const cls = classifyUserAuditAction(l.action);
        return {
          id: `usr_${l._id}`,
          source: 'user' as const,
          category: cls.category,
          actionLabel: cls.label,
          actorUsername: actor?.username || 'usuario',
          actorDisplayName: actor?.displayName || 'Usuario',
          actorRole: actor?.role || 'user',
          isSpecialist: Boolean(actor?.isSpecialist && actor?.role !== 'admin'),
          stationName: actor?.stationName || 'SRG Música',
          targetLabel: actor?.stationName || 'SRG Música',
          details: l.details,
          timestamp: l.timestamp,
        };
      }),
    ];

    combined.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    return combined.slice(0, takeCount);
  },
});

/**
 * One-off targeted cleanup for synthetic automated test devices/logs
 * (`e2e-*` and `inspect-*`). Never touches real devices (`dev_*`) or real accounts.
 */
export const cleanupTestArtifacts = internalMutation({
  args: {},
  handler: async (ctx) => {
    const devices = await ctx.db.query('devices').collect();
    let deletedDevices = 0;
    for (const d of devices) {
      if (d.deviceId.startsWith('e2e-') || d.deviceId.startsWith('inspect-')) {
        await ctx.db.delete(d._id);
        deletedDevices += 1;
      }
    }

    const adminLogs = await ctx.db.query('adminAuditLogs').collect();
    let deletedAdminLogs = 0;
    for (const l of adminLogs) {
      if (
        (l.targetId && (l.targetId.startsWith('e2e-') || l.targetId.startsWith('inspect-'))) ||
        l.targetLabel.includes('E2E Movil') ||
        l.targetLabel.includes('E2E Admin')
      ) {
        await ctx.db.delete(l._id);
        deletedAdminLogs += 1;
      }
    }

    return { ok: true, deletedDevices, deletedAdminLogs };
  },
});

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export const getAuditArchiveStatus = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const [oldestAdmin, oldestUser, adminCountRows, userCountRows] = await Promise.all([
      ctx.db.query('adminAuditLogs').withIndex('by_timestamp').order('asc').first(),
      ctx.db.query('auditLogs').withIndex('by_timestamp').order('asc').first(),
      ctx.db.query('adminAuditLogs').collect(),
      ctx.db.query('auditLogs').collect(),
    ]);

    const timestamps = [oldestAdmin?.timestamp, oldestUser?.timestamp].filter(
      (t): t is string => Boolean(t)
    );
    const oldestTimestamp = timestamps.length > 0 ? timestamps.sort()[0] : null;
    const totalEvents = adminCountRows.length + userCountRows.length;
    const ageMs = oldestTimestamp ? Date.now() - new Date(oldestTimestamp).getTime() : 0;

    return {
      totalEvents,
      oldestTimestamp,
      readyFor24hRotation: Boolean(oldestTimestamp && ageMs >= TWENTY_FOUR_HOURS_MS),
      ageHours: oldestTimestamp ? Math.floor(ageMs / (60 * 60 * 1000)) : 0,
    };
  },
});

/**
 * Fetches all currently stored audit records for safe local JSON archival
 * into the administrator's dedicated folder BEFORE clearing Convex.
 */
export const getAllAuditLogsForArchive = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const [adminLogs, userLogs, users] = await Promise.all([
      ctx.db.query('adminAuditLogs').withIndex('by_timestamp').order('asc').collect(),
      ctx.db.query('auditLogs').withIndex('by_timestamp').order('asc').collect(),
      ctx.db.query('users').collect(),
    ]);

    const userById = new Map(users.map((u) => [u._id, u]));
    const userByUsername = new Map(users.map((u) => [u.username, u]));

    const events = [
      ...adminLogs.map((l) => {
        const actor = userById.get(l.actorUserId) || userByUsername.get(l.actorUsername);
        const cls = classifyAdminAuditAction(l.action, l.targetType);
        return {
          id: `adm_${l._id}`,
          source: 'admin' as const,
          category: cls.category,
          actionLabel: cls.label,
          actorUsername: l.actorUsername,
          actorDisplayName: actor?.displayName || l.actorUsername,
          actorRole: actor?.role || 'admin',
          isSpecialist: Boolean(actor?.isSpecialist && actor?.role !== 'admin'),
          stationName: actor?.stationName || 'SRG Música',
          targetLabel: l.targetLabel,
          details: l.details,
          timestamp: l.timestamp,
        };
      }),
      ...userLogs.map((l) => {
        const actor = userById.get(l.userId);
        const cls = classifyUserAuditAction(l.action);
        return {
          id: `usr_${l._id}`,
          source: 'user' as const,
          category: cls.category,
          actionLabel: cls.label,
          actorUsername: actor?.username || 'usuario',
          actorDisplayName: actor?.displayName || 'Usuario',
          actorRole: actor?.role || 'user',
          isSpecialist: Boolean(actor?.isSpecialist && actor?.role !== 'admin'),
          stationName: actor?.stationName || 'SRG Música',
          targetLabel: actor?.stationName || 'SRG Música',
          details: l.details,
          timestamp: l.timestamp,
        };
      }),
    ].sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));

    const cutoffTimestamp =
      events.length > 0 ? events[events.length - 1].timestamp : new Date().toISOString();

    return {
      periodStart: events.length > 0 ? events[0].timestamp : null,
      periodEnd: cutoffTimestamp,
      cutoffTimestamp,
      totalEvents: events.length,
      events,
    };
  },
});

/**
 * Deletes archived audit entries from BOTH Convex tables after the frontend
 * verifies the daily JSON archive file was saved inside the Admin's local folder.
 */
export const clearArchivedAuditLogs = mutation({
  args: {
    sessionToken: v.string(),
    upToTimestamp: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    if (!args.upToTimestamp || Number.isNaN(new Date(args.upToTimestamp).getTime())) {
      throw new ConvexError('Marca de tiempo de archivo inválida.');
    }

    const [adminLogs, userLogs] = await Promise.all([
      ctx.db
        .query('adminAuditLogs')
        .withIndex('by_timestamp', (q) => q.lte('timestamp', args.upToTimestamp))
        .collect(),
      ctx.db
        .query('auditLogs')
        .withIndex('by_timestamp', (q) => q.lte('timestamp', args.upToTimestamp))
        .collect(),
    ]);

    for (const row of adminLogs) {
      await ctx.db.delete(row._id);
    }
    for (const row of userLogs) {
      await ctx.db.delete(row._id);
    }

    return {
      ok: true,
      deletedAdminLogs: adminLogs.length,
      deletedUserLogs: userLogs.length,
      totalDeleted: adminLogs.length + userLogs.length,
    };
  },
});

/**
 * Config-only admin backup snapshot saved continuously to the Admin folder.
 * Intentionally excludes audit logs (rotated every 24h to separate JSON files)
 * and never exposes password hashes, salts, or session tokens.
 */
export const getAdminBackupSnapshot = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const [users, devices, roleRows, specialistPerms, globalLimits] = await Promise.all([
      ctx.db.query('users').collect(),
      ctx.db.query('devices').collect(),
      ctx.db.query('rolePermissions').collect(),
      getEffectiveSpecialistPermissions(ctx),
      getGlobalDeviceLimits(ctx),
    ]);

    const userMap = new Map(users.map((u) => [u._id, u]));
    const userPermDoc = roleRows.find((r) => r.role === 'user');
    const adminPermDoc = roleRows.find((r) => r.role === 'admin');

    return {
      schemaVersion: 1,
      app: 'SRG Música',
      type: 'admin_config_backup' as const,
      exportedAt: new Date().toISOString(),
      deviceLimits: {
        maxMobileDevices: globalLimits.maxMobileDevices,
        maxDesktopDevices: globalLimits.maxDesktopDevices,
        updatedAt: globalLimits.updatedAt,
        updatedByUsername: globalLimits.updatedByUsername || 'sistema',
      },
      users: users
        .map((u) => {
          const limits = resolveEffectiveDeviceLimits(u, globalLimits);
          return {
            ...toSafeUser(u),
            maxMobileDevices: u.role === 'admin' ? null : limits.maxMobileDevices,
            maxDesktopDevices: u.role === 'admin' ? null : limits.maxDesktopDevices,
            usesCustomDeviceLimits: u.role === 'admin' ? false : limits.usesCustomDeviceLimits,
          };
        })
        .sort((a, b) => a.username.localeCompare(b.username, 'es')),
      devices: devices.map((d) => {
        const owner = userMap.get(d.userId);
        return {
          id: d._id,
          username: owner?.username || 'desconocido',
          deviceId: d.deviceId,
          deviceType: d.deviceType,
          label: d.label,
          platformHint: d.platformHint || '',
          status: d.status,
          registeredAt: d.registeredAt,
          lastSeenAt: d.lastSeenAt,
          lastSyncAt: d.lastSyncAt || null,
          lastSyncStatus: d.lastSyncStatus || 'never',
          pendingChangesCount: d.pendingChangesCount ?? 0,
        };
      }),
      permissions: {
        user: userPermDoc
          ? {
              registerDeliveries: userPermDoc.registerDeliveries,
              manageCatalog: userPermDoc.manageCatalog,
              exportReports: userPermDoc.exportReports,
              manageBackups: userPermDoc.manageBackups,
              viewAnalytics: userPermDoc.viewAnalytics,
              manageOwnPin: userPermDoc.manageOwnPin,
              updatedAt: userPermDoc.updatedAt,
              updatedByUsername: userPermDoc.updatedByUsername || 'sistema',
            }
          : DEFAULT_USER_PERMISSIONS,
        specialist: specialistPerms,
        admin: {
          ...LOCKED_ADMIN_PERMISSIONS,
          updatedAt: adminPermDoc?.updatedAt || new Date(0).toISOString(),
        },
      },
    };
  },
});
