import { ConvexError, v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, mutation, query, type MutationCtx } from './_generated/server';
import {
  DEFAULT_USER_PERMISSIONS,
  LOCKED_ADMIN_PERMISSIONS,
  MAX_DESKTOP_DEVICES,
  MAX_MOBILE_DEVICES,
  appendAdminAuditLog,
  appendAuditLog,
  generateSessionToken,
  generateSharedClientId,
  getEffectiveRolePermissions,
  getSessionExpiresAt,
  getUnlinkChallengeExpiresAt,
  hashPassword,
  normalizeIdentifier,
  requireSession,
  revokeAllUserSessions,
  revokeDeviceSessions,
  sanitizeDeviceId,
  sanitizeDeviceLabel,
  sha256Hex,
  toSafeUser,
  validatePasswordOrPin,
  verifyPassword,
} from './lib/auth';
import { DEFAULT_CATALOG_SEED } from './lib/catalogSeed';

interface DeviceInfoInput {
  deviceId?: string;
  deviceType?: 'mobile' | 'desktop';
  label?: string;
  platformHint?: string;
}

function toSafeDevice(d: Doc<'devices'>) {
  return {
    id: d._id,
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
  };
}

async function createSessionBundle(
  ctx: MutationCtx,
  user: Doc<'users'>,
  deviceDoc: Doc<'devices'> | null,
  now: string
) {
  const rawToken = generateSessionToken();
  const tokenHash = await sha256Hex(rawToken);
  await ctx.db.insert('sessions', {
    userId: user._id,
    tokenHash,
    deviceId: deviceDoc?.deviceId,
    purpose: 'session',
    createdAt: now,
    expiresAt: getSessionExpiresAt(),
  });

  const [settings, permissions] = await Promise.all([
    ctx.db
      .query('userSettings')
      .withIndex('by_userId', (q) => q.eq('userId', user._id))
      .first(),
    getEffectiveRolePermissions(ctx, user.role),
  ]);

  const deviceNote = deviceDoc
    ? ` desde ${deviceDoc.deviceType === 'mobile' ? 'móvil' : 'PC'} (${deviceDoc.label})`
    : '';
  await appendAuditLog(ctx, user._id, 'login', `Inicio de sesión (${user.username})${deviceNote}`);

  return {
    status: 'ok' as const,
    sessionToken: rawToken,
    user: toSafeUser({ ...user, lastLoginAt: now, updatedAt: now }),
    device: deviceDoc ? toSafeDevice(deviceDoc) : null,
    permissions,
    settings: settings
      ? {
          stationName: settings.stationName,
          theme: settings.theme,
          onboardingCompleted: settings.onboardingCompleted,
          mondayAckWeek: settings.mondayAckWeek || '',
          lastBackupAt: settings.lastBackupAt || '',
        }
      : {
          stationName: user.stationName || 'SRG Música',
          theme: 'light' as const,
          onboardingCompleted: false,
          mondayAckWeek: '',
          lastBackupAt: '',
        },
  };
}

async function ensureOrCheckDevice(
  ctx: MutationCtx,
  user: Doc<'users'>,
  info: DeviceInfoInput,
  now: string
): Promise<
  | { ok: true; device: Doc<'devices'> | null }
  | { ok: false; deviceType: 'mobile' | 'desktop'; limit: number; activeDevices: ReturnType<typeof toSafeDevice>[] }
> {
  const deviceId = sanitizeDeviceId(info.deviceId);
  if (!deviceId) {
    return { ok: true, device: null };
  }

  const deviceType: 'mobile' | 'desktop' = info.deviceType === 'mobile' ? 'mobile' : 'desktop';
  const label = sanitizeDeviceLabel(info.label, deviceType);
  const platformHint = (info.platformHint || '').trim().slice(0, 60);

  const existing = await ctx.db
    .query('devices')
    .withIndex('by_user_device', (q) => q.eq('userId', user._id).eq('deviceId', deviceId))
    .first();

  if (existing && existing.status === 'active') {
    await ctx.db.patch(existing._id, {
      lastSeenAt: now,
      label: label || existing.label,
      platformHint: platformHint || existing.platformHint,
    });
    const updated = await ctx.db.get(existing._id);
    return { ok: true, device: updated };
  }

  // Admin accounts are not capped by production device limits
  if (user.role === 'admin') {
    if (existing) {
      await ctx.db.patch(existing._id, {
        status: 'active',
        deviceType,
        label,
        platformHint,
        lastSeenAt: now,
        revokedAt: undefined,
        revokedByUserId: undefined,
        revokedByUsername: undefined,
      });
      return { ok: true, device: await ctx.db.get(existing._id) };
    }
    const id = await ctx.db.insert('devices', {
      userId: user._id,
      deviceId,
      deviceType,
      label,
      platformHint,
      status: 'active',
      registeredAt: now,
      lastSeenAt: now,
      lastSyncStatus: 'never',
      pendingChangesCount: 0,
    });
    return { ok: true, device: await ctx.db.get(id) };
  }

  // Check active devices quota for standard production users (max 2 mobile + 2 desktop)
  const allDevices = await ctx.db
    .query('devices')
    .withIndex('by_userId', (q) => q.eq('userId', user._id))
    .collect();

  const activeSameType = allDevices.filter(
    (d) => d.status === 'active' && d.deviceType === deviceType && d.deviceId !== deviceId
  );
  const limit = deviceType === 'mobile' ? MAX_MOBILE_DEVICES : MAX_DESKTOP_DEVICES;

  if (activeSameType.length >= limit) {
    return {
      ok: false,
      deviceType,
      limit,
      activeDevices: activeSameType
        .sort((a, b) => (b.lastSeenAt || '').localeCompare(a.lastSeenAt || ''))
        .map(toSafeDevice),
    };
  }

  if (existing) {
    await ctx.db.patch(existing._id, {
      status: 'active',
      deviceType,
      label,
      platformHint,
      registeredAt: now,
      lastSeenAt: now,
      revokedAt: undefined,
      revokedByUserId: undefined,
      revokedByUsername: undefined,
    });
    return { ok: true, device: await ctx.db.get(existing._id) };
  }

  const newDeviceDocId = await ctx.db.insert('devices', {
    userId: user._id,
    deviceId,
    deviceType,
    label,
    platformHint,
    status: 'active',
    registeredAt: now,
    lastSeenAt: now,
    lastSyncStatus: 'never',
    pendingChangesCount: 0,
  });

  return { ok: true, device: await ctx.db.get(newDeviceDocId) };
}

export const login = mutation({
  args: {
    identifier: v.string(),
    password: v.string(),
    deviceId: v.optional(v.string()),
    deviceType: v.optional(v.union(v.literal('mobile'), v.literal('desktop'))),
    deviceLabel: v.optional(v.string()),
    platformHint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const idNormalized = normalizeIdentifier(args.identifier);
    const pwd = args.password.trim();

    if (!idNormalized || !pwd) {
      throw new ConvexError('Ingresa tu usuario o correo y tu contraseña/PIN.');
    }

    let user = await ctx.db
      .query('users')
      .withIndex('by_username', (q) => q.eq('username', idNormalized))
      .first();

    if (!user) {
      user = await ctx.db
        .query('users')
        .withIndex('by_email', (q) => q.eq('email', idNormalized))
        .first();
    }

    if (!user) {
      throw new ConvexError('Credenciales incorrectas.');
    }

    if (!user.active) {
      throw new ConvexError('Esta cuenta se encuentra desactivada. Contacta al administrador.');
    }

    const ok = await verifyPassword(
      pwd,
      user.passwordHash,
      user.passwordSalt,
      user.passwordIterations
    );

    if (!ok) {
      throw new ConvexError('Credenciales incorrectas.');
    }

    const now = new Date().toISOString();
    const deviceCheck = await ensureOrCheckDevice(
      ctx,
      user,
      {
        deviceId: args.deviceId,
        deviceType: args.deviceType,
        label: args.deviceLabel,
        platformHint: args.platformHint,
      },
      now
    );

    if (!deviceCheck.ok) {
      const typeLabel =
        deviceCheck.deviceType === 'mobile' ? 'móviles' : 'de escritorio (PC)';
      await appendAuditLog(
        ctx,
        user._id,
        'device_limit_blocked',
        `Intento bloqueado en un nuevo equipo ${deviceCheck.deviceType === 'mobile' ? 'móvil' : 'PC'} (${sanitizeDeviceLabel(args.deviceLabel, deviceCheck.deviceType)}): límite de ${deviceCheck.limit} ${typeLabel} alcanzado.`
      );
      throw new ConvexError(
        `Has alcanzado el límite de ${deviceCheck.limit} dispositivos ${typeLabel} registrados para esta cuenta. Solo el administrador puede desactivar o eliminar un equipo anterior para autorizar uno nuevo.`
      );
    }

    await ctx.db.patch(user._id, {
      lastLoginAt: now,
      updatedAt: now,
    });

    return createSessionBundle(ctx, user, deviceCheck.device, now);
  },
});

export const unlinkDeviceAndCompleteLogin = mutation({
  args: {
    unlinkToken: v.string(),
    deviceRecordIdToUnlink: v.id('devices'),
    deviceId: v.string(),
    deviceType: v.union(v.literal('mobile'), v.literal('desktop')),
    deviceLabel: v.optional(v.string()),
    platformHint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, session } = await requireSession(ctx, args.unlinkToken, 'device_unlink');
    if (user.role !== 'admin') {
      throw new ConvexError(
        'Solo el administrador puede desvincular o eliminar dispositivos registrados.'
      );
    }
    const targetDevice = await ctx.db.get(args.deviceRecordIdToUnlink);

    if (!targetDevice || targetDevice.userId !== user._id) {
      throw new ConvexError('Dispositivo no encontrado en tu cuenta.');
    }

    const now = new Date().toISOString();
    await ctx.db.patch(targetDevice._id, {
      status: 'revoked',
      revokedAt: now,
      revokedByUserId: user._id,
      revokedByUsername: user.username,
    });
    await revokeDeviceSessions(ctx, user._id, targetDevice.deviceId);
    await appendAdminAuditLog(
      ctx,
      user,
      'device_unlink_self',
      'device',
      `${user.username} · ${targetDevice.label}`,
      `El usuario desvinculó un equipo (${targetDevice.deviceType}) para autorizar uno nuevo.`,
      targetDevice.deviceId
    );

    // Consume short-lived challenge token
    await ctx.db.delete(session._id);

    const check = await ensureOrCheckDevice(
      ctx,
      user,
      {
        deviceId: args.deviceId,
        deviceType: args.deviceType,
        label: args.deviceLabel,
        platformHint: args.platformHint,
      },
      now
    );

    if (!check.ok) {
      throw new ConvexError(
        `Aún tienes ${check.activeDevices.length} equipos ${check.deviceType === 'mobile' ? 'móviles' : 'de escritorio'} activos. Desvincula otro para continuar.`
      );
    }

    await ctx.db.patch(user._id, { lastLoginAt: now, updatedAt: now });
    return createSessionBundle(ctx, user, check.device, now);
  },
});

export const logout = mutation({
  args: {
    sessionToken: v.string(),
    unlinkCurrentDevice: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    if (!args.sessionToken) return { ok: true };
    const tokenHash = await sha256Hex(args.sessionToken);
    const session = await ctx.db
      .query('sessions')
      .withIndex('by_tokenHash', (q) => q.eq('tokenHash', tokenHash))
      .first();

    if (session) {
      let deviceLabel = '';
      if (session.deviceId) {
        const device = await ctx.db
          .query('devices')
          .withIndex('by_user_device', (q) =>
            q.eq('userId', session.userId).eq('deviceId', session.deviceId!)
          )
          .first();
        if (device) {
          deviceLabel = `${device.deviceType === 'mobile' ? 'móvil' : 'PC'} (${device.label})`;
          if (args.unlinkCurrentDevice) {
            const user = await ctx.db.get(session.userId);
            await ctx.db.patch(device._id, {
              status: 'revoked',
              revokedAt: new Date().toISOString(),
              revokedByUserId: session.userId,
              revokedByUsername: user?.username,
            });
            if (user) {
              await appendAdminAuditLog(
                ctx,
                user,
                'device_unlink_self',
                'device',
                `${user.username} · ${device.label}`,
                `El usuario desvinculó su dispositivo al cerrar sesión (${device.deviceType}).`,
                device.deviceId
              );
            }
          }
        }
      }
      const user = await ctx.db.get(session.userId);
      if (user) {
        await appendAuditLog(
          ctx,
          user._id,
          'logout',
          `Cierre de sesión (${user.username})${deviceLabel ? ` desde ${deviceLabel}` : ''}`
        );
      }
      await ctx.db.delete(session._id);
    }
    return { ok: true };
  },
});

export const me = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    if (!args.sessionToken) return null;
    try {
      const { user, device } = await requireSession(ctx, args.sessionToken);
      const [settings, permissions] = await Promise.all([
        ctx.db
          .query('userSettings')
          .withIndex('by_userId', (q) => q.eq('userId', user._id))
          .first(),
        getEffectiveRolePermissions(ctx, user.role),
      ]);
      return {
        user: toSafeUser(user),
        device: device ? toSafeDevice(device) : null,
        permissions,
        settings: settings
          ? {
              stationName: settings.stationName,
              theme: settings.theme,
              onboardingCompleted: settings.onboardingCompleted,
              mondayAckWeek: settings.mondayAckWeek || '',
              lastBackupAt: settings.lastBackupAt || '',
            }
          : {
              stationName: user.stationName || 'SRG Música',
              theme: 'light' as const,
              onboardingCompleted: false,
              mondayAckWeek: '',
              lastBackupAt: '',
            },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('DEVICE_REVOKED')) {
        return { revoked: true as const };
      }
      return null;
    }
  },
});

export const listMyDevices = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user, device: currentDevice } = await requireSession(ctx, args.sessionToken);
    const rows = await ctx.db
      .query('devices')
      .withIndex('by_userId', (q) => q.eq('userId', user._id))
      .collect();
    return rows
      .sort((a, b) => (b.lastSeenAt || '').localeCompare(a.lastSeenAt || ''))
      .map((d) => ({
        ...toSafeDevice(d),
        isCurrent: Boolean(currentDevice && d.deviceId === currentDevice.deviceId),
      }));
  },
});

export const unlinkMyDevice = mutation({
  args: {
    sessionToken: v.string(),
    targetDeviceRecordId: v.id('devices'),
  },
  handler: async (ctx, args) => {
    const { user } = await requireSession(ctx, args.sessionToken);
    if (user.role !== 'admin') {
      throw new ConvexError(
        'Solo el administrador puede desactivar o eliminar dispositivos registrados.'
      );
    }
    const target = await ctx.db.get(args.targetDeviceRecordId);
    if (!target || target.userId !== user._id) {
      throw new ConvexError('Dispositivo no encontrado.');
    }
    const now = new Date().toISOString();
    await ctx.db.patch(target._id, {
      status: 'revoked',
      revokedAt: now,
      revokedByUserId: user._id,
      revokedByUsername: user.username,
    });
    await revokeDeviceSessions(ctx, user._id, target.deviceId);
    await appendAdminAuditLog(
      ctx,
      user,
      'device_unlink_self',
      'device',
      `${user.username} · ${target.label}`,
      `El usuario desvinculó su dispositivo (${target.deviceType}).`,
      target.deviceId
    );
    return { ok: true };
  },
});

export const changeOwnPassword = mutation({
  args: {
    sessionToken: v.string(),
    currentPassword: v.string(),
    newPassword: v.string(),
  },
  handler: async (ctx, args) => {
    const { user, session } = await requireSession(ctx, args.sessionToken);
    const perms = await getEffectiveRolePermissions(ctx, user.role);
    if (!perms.manageOwnPin) {
      throw new ConvexError('Tu rol no tiene permiso para cambiar la contraseña o PIN.');
    }

    const currentOk = await verifyPassword(
      args.currentPassword.trim(),
      user.passwordHash,
      user.passwordSalt,
      user.passwordIterations
    );
    if (!currentOk) {
      throw new ConvexError('La contraseña o PIN actual no es correcta.');
    }

    const validatedNew = validatePasswordOrPin(args.newPassword);
    const hashed = await hashPassword(validatedNew);
    const now = new Date().toISOString();

    await ctx.db.patch(user._id, {
      passwordHash: hashed.hash,
      passwordSalt: hashed.salt,
      passwordIterations: hashed.iterations,
      mustChangePassword: false,
      updatedAt: now,
    });

    await revokeAllUserSessions(ctx, user._id, session._id);
    await appendAuditLog(ctx, user._id, 'password_change', 'Cambio de contraseña/PIN del usuario');

    return { ok: true };
  },
});

export const seedInitialUsers = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = new Date().toISOString();
    const created: string[] = [];

    // Ensure default role permissions documents exist
    const userPermDoc = await ctx.db
      .query('rolePermissions')
      .withIndex('by_role', (q) => q.eq('role', 'user'))
      .first();
    if (!userPermDoc) {
      await ctx.db.insert('rolePermissions', {
        ...DEFAULT_USER_PERMISSIONS,
        updatedAt: now,
      });
    }

    const adminPermDoc = await ctx.db
      .query('rolePermissions')
      .withIndex('by_role', (q) => q.eq('role', 'admin'))
      .first();
    if (!adminPermDoc) {
      await ctx.db.insert('rolePermissions', {
        ...LOCKED_ADMIN_PERMISSIONS,
        updatedAt: now,
      });
    }

    // 1. Admin account (administration panel only)
    let admin = await ctx.db
      .query('users')
      .withIndex('by_username', (q) => q.eq('username', 'admin'))
      .first();

    if (!admin) {
      const adminPwd = await hashPassword('2233');
      const adminId = await ctx.db.insert('users', {
        username: 'admin',
        displayName: 'Administrador',
        stationName: 'SRG Música',
        role: 'admin',
        isSpecialist: false,
        passwordHash: adminPwd.hash,
        passwordSalt: adminPwd.salt,
        passwordIterations: adminPwd.iterations,
        active: true,
        mustChangePassword: false,
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert('userSettings', {
        userId: adminId,
        stationName: 'SRG Música',
        theme: 'light',
        onboardingCompleted: true,
        updatedAt: now,
      });
      admin = await ctx.db.get(adminId);
      created.push('admin');
    }

    // 2. Initial production user rbcesar (Radio Bayamo + Specialist account flag)
    let rbcesar = await ctx.db
      .query('users')
      .withIndex('by_username', (q) => q.eq('username', 'rbcesar'))
      .first();

    let seededPrograms = 0;
    if (!rbcesar) {
      const userPwd = await hashPassword('1122');
      const userId = await ctx.db.insert('users', {
        username: 'rbcesar',
        displayName: 'RB César',
        stationName: 'CMKX Radio Bayamo',
        role: 'user',
        isSpecialist: true,
        passwordHash: userPwd.hash,
        passwordSalt: userPwd.salt,
        passwordIterations: userPwd.iterations,
        active: true,
        mustChangePassword: false,
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert('userSettings', {
        userId,
        stationName: 'CMKX Radio Bayamo',
        theme: 'light',
        onboardingCompleted: false,
        updatedAt: now,
      });
      rbcesar = await ctx.db.get(userId);
      created.push('rbcesar');
    }

    if (rbcesar) {
      const existingPrograms = await ctx.db
        .query('programs')
        .withIndex('by_userId', (q) => q.eq('userId', rbcesar!._id))
        .collect();
      if (existingPrograms.length === 0) {
        for (let i = 0; i < DEFAULT_CATALOG_SEED.length; i += 1) {
          const item = DEFAULT_CATALOG_SEED[i];
          await ctx.db.insert('programs', {
            userId: rbcesar._id,
            clientId: generateSharedClientId(),
            code: `PRG-${String(i + 1).padStart(3, '0')}`,
            name: item.name,
            frequencyType: item.frequencyType,
            daysOfWeek: [...item.daysOfWeek],
            isSpecial: item.isSpecial,
            scheduleTime: '',
            responsible: '',
            notes: '',
            active: true,
            orderIndex: i + 1,
            createdAt: now,
            updatedAt: now,
          });
          seededPrograms += 1;
        }
      }
    }

    return {
      created,
      seededProgramsForRbcesar: seededPrograms,
      ok: true,
    };
  },
});

export const migrateSpecialistAccount = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = new Date().toISOString();
    let updatedRbcesar = false;
    let ensuredAdminNonSpecialist = false;

    const rbcesar = await ctx.db
      .query('users')
      .withIndex('by_username', (q) => q.eq('username', 'rbcesar'))
      .first();

    if (rbcesar) {
      const nextStation =
        !rbcesar.stationName ||
        rbcesar.stationName === 'SRG Música' ||
        rbcesar.stationName === 'Radio Bayamo'
          ? 'CMKX Radio Bayamo'
          : rbcesar.stationName;
      await ctx.db.patch(rbcesar._id, {
        displayName: rbcesar.displayName === 'César' ? 'RB César' : rbcesar.displayName,
        stationName: nextStation,
        isSpecialist: true,
        updatedAt: now,
      });
      const settings = await ctx.db
        .query('userSettings')
        .withIndex('by_userId', (q) => q.eq('userId', rbcesar._id))
        .first();
      if (
        settings &&
        (!settings.stationName ||
          settings.stationName === 'SRG Música' ||
          settings.stationName === 'Radio Bayamo')
      ) {
        await ctx.db.patch(settings._id, {
          stationName: nextStation,
          theme: 'light',
          updatedAt: now,
        });
      }
      updatedRbcesar = true;
    }

    const admins = (await ctx.db.query('users').collect()).filter((u) => u.role === 'admin');
    for (const adm of admins) {
      if (adm.isSpecialist) {
        await ctx.db.patch(adm._id, { isSpecialist: false, updatedAt: now });
        ensuredAdminNonSpecialist = true;
      }
    }

    // Force light theme preference in stored userSettings without touching data
    const allSettings = await ctx.db.query('userSettings').collect();
    for (const s of allSettings) {
      if (s.theme !== 'light') {
        await ctx.db.patch(s._id, { theme: 'light', updatedAt: now });
      }
    }

    return { ok: true, updatedRbcesar, ensuredAdminNonSpecialist };
  },
});

export const getDeploymentStats = query({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query('users').collect();
    const devices = await ctx.db.query('devices').collect();
    return {
      userCount: users.length,
      activeCount: users.filter((u) => u.active).length,
      activeDevices: devices.filter((d) => d.status === 'active').length,
    };
  },
});
