import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  DEFAULT_USER_PERMISSIONS,
  LOCKED_ADMIN_PERMISSIONS,
  MAX_DESKTOP_DEVICES,
  MAX_MOBILE_DEVICES,
  appendAdminAuditLog,
  requireAdmin,
  revokeDeviceSessions,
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

export const getRolePermissions = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const rows = await ctx.db.query('rolePermissions').collect();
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
      admin: {
        ...LOCKED_ADMIN_PERMISSIONS,
        updatedAt: adminDoc?.updatedAt || new Date(0).toISOString(),
        updatedByUsername: adminDoc?.updatedByUsername || 'sistema',
      },
      limits: {
        maxMobileDevices: MAX_MOBILE_DEVICES,
        maxDesktopDevices: MAX_DESKTOP_DEVICES,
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
