import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  MAX_DESKTOP_DEVICES,
  MAX_MOBILE_DEVICES,
  appendAdminAuditLog,
  generateSharedClientId,
  hashPassword,
  requireAdmin,
  revokeAllUserSessions,
  toSafeUser,
  validateEmail,
  validatePasswordOrPin,
  validateUsername,
} from './lib/auth';
import { DEFAULT_CATALOG_SEED } from './lib/catalogSeed';

// Admin user listing returns account & device counts only — zero production content.
export const listUsers = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const [users, devices] = await Promise.all([
      ctx.db.query('users').collect(),
      ctx.db.query('devices').collect(),
    ]);

    const enriched = users.map((u) => {
      const userDevices = devices.filter((d) => d.userId === u._id && d.status === 'active');
      const mobileCount = userDevices.filter((d) => d.deviceType === 'mobile').length;
      const desktopCount = userDevices.filter((d) => d.deviceType === 'desktop').length;
      return {
        ...toSafeUser(u),
        mobileDeviceCount: mobileCount,
        desktopDeviceCount: desktopCount,
        maxMobileDevices: MAX_MOBILE_DEVICES,
        maxDesktopDevices: MAX_DESKTOP_DEVICES,
      };
    });

    enriched.sort((a, b) => a.username.localeCompare(b.username, 'es'));
    return enriched;
  },
});

export const createUser = mutation({
  args: {
    sessionToken: v.string(),
    username: v.string(),
    email: v.optional(v.string()),
    displayName: v.string(),
    stationName: v.optional(v.string()),
    role: v.union(v.literal('admin'), v.literal('user')),
    password: v.string(),
    seedDefaultCatalog: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const username = validateUsername(args.username);
    const email = validateEmail(args.email);
    const displayName = args.displayName.trim();
    if (!displayName) {
      throw new ConvexError('El nombre visible es obligatorio.');
    }
    const stationName = (args.stationName || 'SRG Música').trim() || 'SRG Música';
    const validatedPassword = validatePasswordOrPin(args.password);

    const dupUsername = await ctx.db
      .query('users')
      .withIndex('by_username', (q) => q.eq('username', username))
      .first();
    if (dupUsername) {
      throw new ConvexError(`El usuario "${username}" ya existe.`);
    }

    if (email) {
      const dupEmail = await ctx.db
        .query('users')
        .withIndex('by_email', (q) => q.eq('email', email))
        .first();
      if (dupEmail) {
        throw new ConvexError(`El correo "${email}" ya está registrado.`);
      }
    }

    const hashed = await hashPassword(validatedPassword);
    const now = new Date().toISOString();

    const newUserId = await ctx.db.insert('users', {
      username,
      email,
      displayName,
      stationName,
      role: args.role,
      passwordHash: hashed.hash,
      passwordSalt: hashed.salt,
      passwordIterations: hashed.iterations,
      active: true,
      mustChangePassword: false,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert('userSettings', {
      userId: newUserId,
      stationName,
      theme: 'light',
      onboardingCompleted: args.role === 'admin',
      updatedAt: now,
    });

    if (args.role === 'user' && args.seedDefaultCatalog) {
      for (let i = 0; i < DEFAULT_CATALOG_SEED.length; i += 1) {
        const item = DEFAULT_CATALOG_SEED[i];
        await ctx.db.insert('programs', {
          userId: newUserId,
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
      }
    }

    await appendAdminAuditLog(
      ctx,
      adminUser,
      'user_created',
      'user',
      username,
      `Cuenta creada con rol "${args.role}" (${displayName}).`,
      newUserId
    );

    const createdDoc = await ctx.db.get(newUserId);
    return createdDoc ? toSafeUser(createdDoc) : null;
  },
});

export const updateUser = mutation({
  args: {
    sessionToken: v.string(),
    targetUserId: v.id('users'),
    displayName: v.optional(v.string()),
    email: v.optional(v.string()),
    stationName: v.optional(v.string()),
    role: v.optional(v.union(v.literal('admin'), v.literal('user'))),
    active: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const target = await ctx.db.get(args.targetUserId);
    if (!target) {
      throw new ConvexError('Usuario no encontrado.');
    }

    if (target._id === adminUser._id) {
      if (args.active === false) {
        throw new ConvexError('No puedes desactivar tu propia cuenta de administrador.');
      }
      if (args.role === 'user') {
        throw new ConvexError('No puedes quitarte a ti mismo el rol de administrador.');
      }
    }

    let email = target.email;
    if (args.email !== undefined) {
      email = validateEmail(args.email);
      if (email && email !== target.email) {
        const dupEmail = await ctx.db
          .query('users')
          .withIndex('by_email', (q) => q.eq('email', email))
          .first();
        if (dupEmail && dupEmail._id !== target._id) {
          throw new ConvexError(`El correo "${email}" ya pertenece a otro usuario.`);
        }
      }
    }

    const now = new Date().toISOString();
    const patch = {
      displayName:
        args.displayName !== undefined ? args.displayName.trim() || target.displayName : target.displayName,
      email,
      stationName:
        args.stationName !== undefined ? args.stationName.trim() || 'SRG Música' : target.stationName,
      role: args.role ?? target.role,
      active: args.active ?? target.active,
      updatedAt: now,
    };

    await ctx.db.patch(target._id, patch);

    if (args.active === false) {
      await revokeAllUserSessions(ctx, target._id);
    }

    await appendAdminAuditLog(
      ctx,
      adminUser,
      args.active === false ? 'user_deactivated' : args.active === true && !target.active ? 'user_reactivated' : 'user_updated',
      'user',
      target.username,
      `Rol: ${patch.role} · Estado: ${patch.active ? 'Activo' : 'Inactivo'}.`,
      target._id
    );

    const updated = await ctx.db.get(target._id);
    return updated ? toSafeUser(updated) : null;
  },
});

export const resetUserPassword = mutation({
  args: {
    sessionToken: v.string(),
    targetUserId: v.id('users'),
    newPassword: v.string(),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const target = await ctx.db.get(args.targetUserId);
    if (!target) {
      throw new ConvexError('Usuario no encontrado.');
    }

    const validatedPassword = validatePasswordOrPin(args.newPassword);
    const hashed = await hashPassword(validatedPassword);
    const now = new Date().toISOString();

    await ctx.db.patch(target._id, {
      passwordHash: hashed.hash,
      passwordSalt: hashed.salt,
      passwordIterations: hashed.iterations,
      mustChangePassword: false,
      updatedAt: now,
    });

    if (target._id !== adminUser._id) {
      await revokeAllUserSessions(ctx, target._id);
    }

    await appendAdminAuditLog(
      ctx,
      adminUser,
      'user_password_reset',
      'user',
      target.username,
      'PIN/Contraseña restablecida por administración y sesiones previas cerradas.',
      target._id
    );

    return { ok: true };
  },
});
