import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  appendAdminAuditLog,
  getGlobalDeviceLimits,
  hashPassword,
  requireAdmin,
  resolveEffectiveDeviceLimits,
  revokeAllUserSessions,
  toSafeUser,
  validateDeviceLimit,
  validateEmail,
  validatePasswordOrPin,
  validatePhone,
  validateUsername,
} from './lib/auth';
import {
  OFFICIAL_STATIONS,
  RADIO_BAYAMO_STATION,
  resolveOfficialStation,
  type OfficialStationName,
} from './lib/stations';

function validateStationAndSpecialistAssignment(
  allUsers: Array<{
    _id: string;
    username: string;
    role: 'admin' | 'user';
    isSpecialist?: boolean;
    stationName?: string;
    active: boolean;
  }>,
  params: {
    role: 'admin' | 'user';
    isSpecialist: boolean;
    rawStationName?: string;
    excludeUserId?: string;
  }
): { stationName: string; isSpecialist: boolean } {
  if (params.role === 'admin') {
    if (params.isSpecialist) {
      throw new ConvexError('Una cuenta de administrador no puede asignarse como Especialista.');
    }
    return { stationName: 'SRG Música', isSpecialist: false };
  }

  const official: OfficialStationName | null = resolveOfficialStation(params.rawStationName);
  if (!official) {
    throw new ConvexError(
      `Selecciona una emisora válida de la lista oficial: ${OFFICIAL_STATIONS.join(', ')}.`
    );
  }

  const otherProductionUsers = allUsers.filter(
    (u) => u._id !== params.excludeUserId && u.role === 'user'
  );

  // Strict single-specialist rule across the entire system, restricted to CMKX Radio Bayamo
  if (params.isSpecialist) {
    if (official !== RADIO_BAYAMO_STATION) {
      throw new ConvexError(
        `El rol de Especialista solo se permite en ${RADIO_BAYAMO_STATION}.`
      );
    }
    const existingSpecialist = otherProductionUsers.find((u) => Boolean(u.isSpecialist));
    if (existingSpecialist) {
      throw new ConvexError(
        `Ya existe una cuenta de Especialista en el sistema (@${existingSpecialist.username}). Solo se permite un Especialista en todo el sistema.`
      );
    }
    return { stationName: official, isSpecialist: true };
  }

  // Regular production user uniqueness per station
  const usersInSameStation = otherProductionUsers.filter(
    (u) => resolveOfficialStation(u.stationName) === official
  );

  if (official === RADIO_BAYAMO_STATION) {
    const existingRegularInBayamo = usersInSameStation.find((u) => !u.isSpecialist);
    if (existingRegularInBayamo) {
      throw new ConvexError(
        `${RADIO_BAYAMO_STATION} ya tiene asignado un usuario de producción (@${existingRegularInBayamo.username}). Solo admite un Especialista y un usuario adicional.`
      );
    }
  } else if (usersInSameStation.length > 0) {
    const occupant = usersInSameStation[0];
    throw new ConvexError(
      `${official} ya tiene un usuario asignado (@${occupant.username}). Solo se permite un usuario por emisora.`
    );
  }

  return { stationName: official, isSpecialist: false };
}

// Admin user listing returns account & device counts only — zero production content.
export const listUsers = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken);
    const [users, devices, globalLimits] = await Promise.all([
      ctx.db.query('users').collect(),
      ctx.db.query('devices').collect(),
      getGlobalDeviceLimits(ctx),
    ]);

    const enriched = users.map((u) => {
      const userDevices = devices.filter((d) => d.userId === u._id && d.status === 'active');
      const mobileCount = userDevices.filter((d) => d.deviceType === 'mobile').length;
      const desktopCount = userDevices.filter((d) => d.deviceType === 'desktop').length;
      const canonicalStation =
        u.role === 'user' ? resolveOfficialStation(u.stationName) || u.stationName : u.stationName;
      const limits = resolveEffectiveDeviceLimits(u, globalLimits);
      return {
        ...toSafeUser(u),
        stationName: canonicalStation,
        mobileDeviceCount: mobileCount,
        desktopDeviceCount: desktopCount,
        maxMobileDevices: limits.maxMobileDevices,
        maxDesktopDevices: limits.maxDesktopDevices,
        customMaxMobileDevices: limits.customMaxMobileDevices,
        customMaxDesktopDevices: limits.customMaxDesktopDevices,
        usesCustomDeviceLimits: u.role === 'admin' ? false : limits.usesCustomDeviceLimits,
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
    phone: v.optional(v.string()),
    displayName: v.string(),
    stationName: v.optional(v.string()),
    role: v.union(v.literal('admin'), v.literal('user')),
    isSpecialist: v.optional(v.boolean()),
    password: v.string(),
    seedDefaultCatalog: v.optional(v.boolean()),
    maxMobileDevices: v.optional(v.union(v.number(), v.null())),
    maxDesktopDevices: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const { user: adminUser } = await requireAdmin(ctx, args.sessionToken);
    const username = validateUsername(args.username);
    const email = validateEmail(args.email);
    const phone = validatePhone(args.phone);
    const displayName = args.displayName.trim();
    if (!displayName) {
      throw new ConvexError('El nombre completo es obligatorio.');
    }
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

    const allUsers = await ctx.db.query('users').collect();
    const { stationName, isSpecialist } = validateStationAndSpecialistAssignment(
      allUsers.map((u) => ({
        _id: u._id,
        username: u.username,
        role: u.role,
        isSpecialist: u.isSpecialist,
        stationName: u.stationName,
        active: u.active,
      })),
      {
        role: args.role,
        isSpecialist: Boolean(args.isSpecialist),
        rawStationName: args.stationName,
      }
    );

    const customMaxMobile =
      args.role === 'admin' || args.maxMobileDevices === undefined || args.maxMobileDevices === null
        ? undefined
        : validateDeviceLimit(args.maxMobileDevices, 'móviles');
    const customMaxDesktop =
      args.role === 'admin' || args.maxDesktopDevices === undefined || args.maxDesktopDevices === null
        ? undefined
        : validateDeviceLimit(args.maxDesktopDevices, 'PC');

    const hashed = await hashPassword(validatedPassword);
    const now = new Date().toISOString();

    const newUserId = await ctx.db.insert('users', {
      username,
      email,
      phone,
      displayName,
      stationName,
      role: args.role,
      isSpecialist,
      passwordHash: hashed.hash,
      passwordSalt: hashed.salt,
      passwordIterations: hashed.iterations,
      active: true,
      mustChangePassword: false,
      maxMobileDevices: customMaxMobile,
      maxDesktopDevices: customMaxDesktop,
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

    await appendAdminAuditLog(
      ctx,
      adminUser,
      'user_created',
      'user',
      username,
      `Cuenta creada con perfil "${
        args.role === 'admin' ? 'Administrador' : isSpecialist ? 'Especialista' : 'Usuario'
      }" en ${stationName} (${displayName}).`,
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
    phone: v.optional(v.string()),
    stationName: v.optional(v.string()),
    role: v.optional(v.union(v.literal('admin'), v.literal('user'))),
    isSpecialist: v.optional(v.boolean()),
    active: v.optional(v.boolean()),
    maxMobileDevices: v.optional(v.union(v.number(), v.null())),
    maxDesktopDevices: v.optional(v.union(v.number(), v.null())),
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

    const phone = args.phone !== undefined ? validatePhone(args.phone) : target.phone;
    const nextRole = args.role ?? target.role;
    const requestedSpecialist =
      nextRole === 'admin'
        ? false
        : args.isSpecialist !== undefined
        ? args.isSpecialist
        : Boolean(target.isSpecialist);
    const requestedStation =
      args.stationName !== undefined ? args.stationName : target.stationName;

    // Validate only when changing role, specialist flag, or station — or when creating/editing user
    let nextStation = requestedStation || 'SRG Música';
    let nextIsSpecialist = requestedSpecialist;
    const isChangingAssignment =
      args.role !== undefined ||
      args.isSpecialist !== undefined ||
      args.stationName !== undefined;

    if (isChangingAssignment) {
      const allUsers = await ctx.db.query('users').collect();
      const validated = validateStationAndSpecialistAssignment(
        allUsers.map((u) => ({
          _id: u._id,
          username: u.username,
          role: u.role,
          isSpecialist: u.isSpecialist,
          stationName: u.stationName,
          active: u.active,
        })),
        {
          role: nextRole,
          isSpecialist: requestedSpecialist,
          rawStationName: requestedStation,
          excludeUserId: target._id,
        }
      );
      nextStation = validated.stationName;
      nextIsSpecialist = validated.isSpecialist;
    }

    const now = new Date().toISOString();
    let nextMaxMobile = nextRole === 'admin' ? undefined : target.maxMobileDevices;
    let nextMaxDesktop = nextRole === 'admin' ? undefined : target.maxDesktopDevices;
    if (nextRole !== 'admin') {
      if (args.maxMobileDevices !== undefined) {
        nextMaxMobile =
          args.maxMobileDevices === null
            ? undefined
            : validateDeviceLimit(args.maxMobileDevices, 'móviles');
      }
      if (args.maxDesktopDevices !== undefined) {
        nextMaxDesktop =
          args.maxDesktopDevices === null
            ? undefined
            : validateDeviceLimit(args.maxDesktopDevices, 'PC');
      }
    }

    const patch = {
      displayName:
        args.displayName !== undefined
          ? args.displayName.trim() || target.displayName
          : target.displayName,
      email,
      phone,
      stationName: nextStation,
      role: nextRole,
      isSpecialist: nextIsSpecialist,
      active: args.active ?? target.active,
      maxMobileDevices: nextMaxMobile,
      maxDesktopDevices: nextMaxDesktop,
      updatedAt: now,
    };

    await ctx.db.patch(target._id, patch);

    if (isChangingAssignment && nextStation) {
      const settings = await ctx.db
        .query('userSettings')
        .withIndex('by_userId', (q) => q.eq('userId', target._id))
        .first();
      if (settings) {
        await ctx.db.patch(settings._id, {
          stationName: nextStation,
          updatedAt: now,
        });
      }
    }

    if (args.active === false) {
      await revokeAllUserSessions(ctx, target._id);
    }

    const changes: string[] = [];
    if (patch.displayName !== target.displayName) {
      changes.push(`nombre: "${target.displayName}" → "${patch.displayName}"`);
    }
    if ((patch.email || '') !== (target.email || '')) {
      changes.push(`correo: "${target.email || '—'}" → "${patch.email || '—'}"`);
    }
    if ((patch.phone || '') !== (target.phone || '')) {
      changes.push(`móvil: "${target.phone || '—'}" → "${patch.phone || '—'}"`);
    }
    if ((patch.stationName || '') !== (target.stationName || '')) {
      changes.push(`emisora: "${target.stationName || '—'}" → "${patch.stationName || '—'}"`);
    }
    if (patch.role !== target.role) {
      changes.push(`rol: ${target.role} → ${patch.role}`);
    }
    if (Boolean(patch.isSpecialist) !== Boolean(target.isSpecialist)) {
      changes.push(
        `especialista: ${target.isSpecialist ? 'Sí' : 'No'} → ${patch.isSpecialist ? 'Sí' : 'No'}`
      );
    }
    if (patch.active !== target.active) {
      changes.push(
        `estado: ${target.active ? 'Activo' : 'Inactivo'} → ${patch.active ? 'Activo' : 'Inactivo'}`
      );
    }
    if (patch.maxMobileDevices !== target.maxMobileDevices || patch.maxDesktopDevices !== target.maxDesktopDevices) {
      const mLabel = patch.maxMobileDevices !== undefined ? `${patch.maxMobileDevices}` : 'global';
      const dLabel = patch.maxDesktopDevices !== undefined ? `${patch.maxDesktopDevices}` : 'global';
      changes.push(`cupos: móviles=${mLabel}, PC=${dLabel}`);
    }

    await appendAdminAuditLog(
      ctx,
      adminUser,
      args.active === false
        ? 'user_deactivated'
        : args.active === true && !target.active
        ? 'user_reactivated'
        : 'user_updated',
      'user',
      target.username,
      changes.length > 0
        ? `Cambió ${changes.join(' · ')}.`
        : `Rol: ${patch.role} · Estado: ${patch.active ? 'Activo' : 'Inactivo'}.`,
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
