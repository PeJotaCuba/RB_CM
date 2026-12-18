import { ConvexError, v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import { computeServerPeriodAnalytics } from './lib/analytics';
import {
  appendAuditLog,
  generateSharedClientId,
  requireProductionUser,
} from './lib/auth';
import { DEFAULT_CATALOG_SEED } from './lib/catalogSeed';

const frequencyTypeValidator = v.union(
  v.literal('L-V'),
  v.literal('L-S'),
  v.literal('D-V'),
  v.literal('L-D'),
  v.literal('S'),
  v.literal('D'),
  v.literal('CUSTOM'),
  v.literal('ESP')
);

const deliveryStatusValidator = v.union(
  v.literal('delivered'),
  v.literal('pending'),
  v.literal('no_emission')
);

function mapProgram(doc: Doc<'programs'>) {
  const sharedId = doc.clientId || `legacy-${doc._id}`;
  return {
    id: sharedId,
    clientId: sharedId,
    code: doc.code,
    name: doc.name,
    frequencyType: doc.frequencyType,
    daysOfWeek: doc.daysOfWeek,
    isSpecial: doc.isSpecial,
    scheduleTime: doc.scheduleTime || '',
    responsible: doc.responsible || '',
    notes: doc.notes || '',
    active: doc.active,
    orderIndex: doc.orderIndex,
    deletedAt: doc.deletedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapDelivery(doc: Doc<'deliveries'>, progIdMap: Map<string, string>) {
  const progSharedId = doc.programClientId || progIdMap.get(doc.programId) || '';
  const sharedId = doc.clientId || `${progSharedId}__${doc.date}`;
  return {
    id: sharedId,
    clientId: sharedId,
    programId: progSharedId,
    programClientId: progSharedId,
    date: doc.date,
    status: doc.status,
    note: doc.note || '',
    deletedAt: doc.deletedAt,
    updatedAt: doc.updatedAt,
  };
}

export const getWorkspaceSnapshot = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user, permissions } = await requireProductionUser(ctx, args.sessionToken);

    const [programs, deliveries, settings] = await Promise.all([
      ctx.db
        .query('programs')
        .withIndex('by_user_order', (q) => q.eq('userId', user._id))
        .collect(),
      ctx.db
        .query('deliveries')
        .withIndex('by_userId', (q) => q.eq('userId', user._id))
        .collect(),
      ctx.db
        .query('userSettings')
        .withIndex('by_userId', (q) => q.eq('userId', user._id))
        .first(),
    ]);

    const progIdMap = new Map<string, string>();
    const activePrograms = programs.filter((p) => !p.deletedAt);
    for (const p of programs) {
      progIdMap.set(p._id, p.clientId || `legacy-${p._id}`);
    }

    const activeDeliveries = deliveries
      .filter((d) => !d.deletedAt)
      .map((d) => mapDelivery(d, progIdMap))
      .filter((d) => Boolean(d.programId));

    return {
      userId: user._id,
      permissions,
      programs: activePrograms.map(mapProgram),
      deliveries: activeDeliveries,
      settings: settings
        ? {
            stationName: settings.stationName,
            theme: settings.theme,
            onboardingCompleted: settings.onboardingCompleted,
            mondayAckWeek: settings.mondayAckWeek || '',
            lastBackupAt: settings.lastBackupAt || '',
            updatedAt: settings.updatedAt,
          }
        : {
            stationName: user.stationName || 'SRG Música',
            theme: 'light' as const,
            onboardingCompleted: false,
            mondayAckWeek: '',
            lastBackupAt: '',
            updatedAt: new Date(0).toISOString(),
          },
      syncedAt: new Date().toISOString(),
    };
  },
});

export const getPeriodAnalytics = query({
  args: {
    sessionToken: v.string(),
    periodStart: v.string(),
    periodEnd: v.string(),
    cutoffMode: v.union(v.literal('last_data'), v.literal('today'), v.literal('full_period')),
    referenceToday: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken, 'viewAnalytics');

    const [programs, deliveries] = await Promise.all([
      ctx.db
        .query('programs')
        .withIndex('by_user_order', (q) => q.eq('userId', user._id))
        .collect(),
      ctx.db
        .query('deliveries')
        .withIndex('by_userId', (q) => q.eq('userId', user._id))
        .collect(),
    ]);

    return computeServerPeriodAnalytics({
      programs: programs.filter((p) => !p.deletedAt),
      deliveries: deliveries.filter((d) => !d.deletedAt),
      periodStart: args.periodStart,
      periodEnd: args.periodEnd,
      cutoffMode: args.cutoffMode,
      referenceToday: args.referenceToday,
    });
  },
});

export const restoreDefaultCatalog = mutation({
  args: {
    sessionToken: v.string(),
    onlyMissing: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken, 'manageCatalog');
    const onlyMissing = args.onlyMissing ?? true;
    const existing = await ctx.db
      .query('programs')
      .withIndex('by_user_order', (q) => q.eq('userId', user._id))
      .collect();

    const existingNames = new Set(
      existing.filter((p) => !p.deletedAt).map((p) => p.name.trim().toLowerCase())
    );
    let maxOrder = existing.reduce((acc, p) => Math.max(acc, p.orderIndex || 0), 0);
    const now = new Date().toISOString();
    let added = 0;

    for (const item of DEFAULT_CATALOG_SEED) {
      if (onlyMissing && existingNames.has(item.name.trim().toLowerCase())) {
        continue;
      }
      maxOrder += 1;
      await ctx.db.insert('programs', {
        userId: user._id,
        clientId: generateSharedClientId(),
        code: `PRG-${String(maxOrder).padStart(3, '0')}`,
        name: item.name,
        frequencyType: item.frequencyType,
        daysOfWeek: [...item.daysOfWeek],
        isSpecial: item.isSpecial,
        scheduleTime: '',
        responsible: '',
        notes: '',
        active: true,
        orderIndex: maxOrder,
        createdAt: now,
        updatedAt: now,
      });
      added += 1;
    }

    if (added > 0) {
      await appendAuditLog(ctx, user._id, 'restore_catalog', `Se añadieron ${added} programas del catálogo base`);
    }

    return { added };
  },
});

export const clearAllDeliveries = mutation({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken, 'registerDeliveries');
    const rows = await ctx.db
      .query('deliveries')
      .withIndex('by_userId', (q) => q.eq('userId', user._id))
      .collect();
    const now = new Date().toISOString();
    let deleted = 0;
    for (const row of rows) {
      if (!row.deletedAt) {
        await ctx.db.patch(row._id, {
          deletedAt: now,
          updatedAt: now,
        });
        deleted += 1;
      }
    }
    await appendAuditLog(ctx, user._id, 'clear_deliveries', `Se limpiaron ${deleted} registros de entregas`);
    return { deleted };
  },
});

export const seedSampleDeliveries = mutation({
  args: {
    sessionToken: v.string(),
    year: v.number(),
    month: v.number(),
    upToDay: v.number(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken, 'registerDeliveries');
    const programs = await ctx.db
      .query('programs')
      .withIndex('by_user_order', (q) => q.eq('userId', user._id))
      .collect();

    const active = programs.filter((p) => p.active && !p.deletedAt);
    const now = new Date().toISOString();
    let count = 0;

    for (let day = 1; day <= args.upToDay; day += 1) {
      const dt = `${args.year}-${String(args.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dow = new Date(Date.UTC(args.year, args.month - 1, day)).getUTCDay();

      for (const p of active) {
        let shouldWrite = false;
        if (p.isSpecial) {
          shouldWrite = day === 3 || day === 10;
        } else if (p.daysOfWeek.includes(dow)) {
          shouldWrite = true;
        }
        if (!shouldWrite) continue;

        const progCid = p.clientId || `legacy-${p._id}`;
        const seedVal = ((p.orderIndex || 1) * 31 + day * 17) % 100;
        const status: 'delivered' | 'pending' | 'no_emission' =
          seedVal === 0 && !p.isSpecial ? 'no_emission' : seedVal < 82 ? 'delivered' : 'pending';

        const existing = await ctx.db
          .query('deliveries')
          .withIndex('by_user_program_date', (q) =>
            q.eq('userId', user._id).eq('programId', p._id).eq('date', dt)
          )
          .first();

        if (existing) {
          await ctx.db.patch(existing._id, {
            clientId: existing.clientId || `${progCid}__${dt}`,
            programClientId: progCid,
            status,
            deletedAt: undefined,
            updatedAt: now,
          });
        } else {
          await ctx.db.insert('deliveries', {
            userId: user._id,
            clientId: `${progCid}__${dt}`,
            programId: p._id,
            programClientId: progCid,
            date: dt,
            status,
            note: status === 'no_emission' ? 'Programa especial en cadena' : '',
            updatedAt: now,
          });
        }
        count += 1;
      }
    }

    await appendAuditLog(
      ctx,
      user._id,
      'demo_load',
      `Datos de ejemplo cargados (${count} registros) para ${args.year}-${String(args.month).padStart(2, '0')}`
    );
    return { count };
  },
});

export const restoreBackup = mutation({
  args: {
    sessionToken: v.string(),
    mode: v.union(v.literal('replace'), v.literal('merge')),
    stationName: v.optional(v.string()),
    theme: v.optional(v.union(v.literal('light'), v.literal('dark'), v.literal('system'))),
    programs: v.array(
      v.object({
        sourceId: v.string(),
        code: v.string(),
        name: v.string(),
        frequencyType: frequencyTypeValidator,
        daysOfWeek: v.array(v.number()),
        isSpecial: v.boolean(),
        scheduleTime: v.optional(v.string()),
        responsible: v.optional(v.string()),
        notes: v.optional(v.string()),
        active: v.boolean(),
        orderIndex: v.number(),
        createdAt: v.optional(v.string()),
        updatedAt: v.optional(v.string()),
      })
    ),
    deliveries: v.array(
      v.object({
        sourceProgramId: v.string(),
        date: v.string(),
        status: deliveryStatusValidator,
        note: v.optional(v.string()),
        updatedAt: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken, 'manageBackups');
    const now = new Date().toISOString();
    const idMap = new Map<string, { docId: Id<'programs'>; clientId: string }>();

    if (args.mode === 'replace') {
      // Soft-delete existing records so other devices also drop them cleanly on sync!
      const oldDeliveries = await ctx.db
        .query('deliveries')
        .withIndex('by_userId', (q) => q.eq('userId', user._id))
        .collect();
      for (const d of oldDeliveries) {
        if (!d.deletedAt) {
          await ctx.db.patch(d._id, { deletedAt: now, updatedAt: now });
        }
      }

      const oldPrograms = await ctx.db
        .query('programs')
        .withIndex('by_userId', (q) => q.eq('userId', user._id))
        .collect();
      for (const p of oldPrograms) {
        if (!p.deletedAt) {
          await ctx.db.patch(p._id, { deletedAt: now, updatedAt: now });
        }
      }

      for (const p of args.programs) {
        const sharedCid = p.sourceId.length >= 16 ? p.sourceId : generateSharedClientId();
        const existingSame = oldPrograms.find((op) => op.clientId === sharedCid);
        let docId: Id<'programs'>;
        if (existingSame) {
          await ctx.db.patch(existingSame._id, {
            code: p.code,
            name: p.name,
            frequencyType: p.frequencyType,
            daysOfWeek: p.daysOfWeek,
            isSpecial: p.isSpecial,
            scheduleTime: p.scheduleTime || '',
            responsible: p.responsible || '',
            notes: p.notes || '',
            active: p.active,
            orderIndex: p.orderIndex,
            deletedAt: undefined,
            updatedAt: now,
          });
          docId = existingSame._id;
        } else {
          docId = await ctx.db.insert('programs', {
            userId: user._id,
            clientId: sharedCid,
            code: p.code,
            name: p.name,
            frequencyType: p.frequencyType,
            daysOfWeek: p.daysOfWeek,
            isSpecial: p.isSpecial,
            scheduleTime: p.scheduleTime || '',
            responsible: p.responsible || '',
            notes: p.notes || '',
            active: p.active,
            orderIndex: p.orderIndex,
            createdAt: p.createdAt || now,
            updatedAt: now,
          });
        }
        idMap.set(p.sourceId, { docId, clientId: sharedCid });
      }

      for (const d of args.deliveries) {
        const mapped = idMap.get(d.sourceProgramId);
        if (!mapped) continue;
        const naturalKey = `${mapped.clientId}__${d.date}`;
        const existingDel = oldDeliveries.find(
          (od) => od.programClientId === mapped.clientId && od.date === d.date
        );
        if (existingDel) {
          await ctx.db.patch(existingDel._id, {
            programId: mapped.docId,
            programClientId: mapped.clientId,
            clientId: naturalKey,
            status: d.status,
            note: d.note || '',
            deletedAt: undefined,
            updatedAt: now,
          });
        } else {
          await ctx.db.insert('deliveries', {
            userId: user._id,
            clientId: naturalKey,
            programId: mapped.docId,
            programClientId: mapped.clientId,
            date: d.date,
            status: d.status,
            note: d.note || '',
            updatedAt: now,
          });
        }
      }
    } else {
      const existingPrograms = await ctx.db
        .query('programs')
        .withIndex('by_user_order', (q) => q.eq('userId', user._id))
        .collect();
      const byName = new Map<string, Doc<'programs'>>();
      let maxOrder = 0;
      for (const ep of existingPrograms) {
        if (!ep.deletedAt) byName.set(ep.name.trim().toLowerCase(), ep);
        maxOrder = Math.max(maxOrder, ep.orderIndex || 0);
      }

      for (const p of args.programs) {
        const found = byName.get(p.name.trim().toLowerCase());
        if (found) {
          const cid = found.clientId || generateSharedClientId();
          idMap.set(p.sourceId, { docId: found._id, clientId: cid });
          await ctx.db.patch(found._id, {
            clientId: cid,
            frequencyType: p.frequencyType,
            daysOfWeek: p.daysOfWeek,
            isSpecial: p.isSpecial,
            scheduleTime: p.scheduleTime || found.scheduleTime || '',
            responsible: p.responsible || found.responsible || '',
            notes: p.notes || found.notes || '',
            active: p.active,
            deletedAt: undefined,
            updatedAt: now,
          });
        } else {
          maxOrder += 1;
          const cid = p.sourceId.length >= 16 ? p.sourceId : generateSharedClientId();
          const newId = await ctx.db.insert('programs', {
            userId: user._id,
            clientId: cid,
            code: p.code || `PRG-${String(maxOrder).padStart(3, '0')}`,
            name: p.name,
            frequencyType: p.frequencyType,
            daysOfWeek: p.daysOfWeek,
            isSpecial: p.isSpecial,
            scheduleTime: p.scheduleTime || '',
            responsible: p.responsible || '',
            notes: p.notes || '',
            active: p.active,
            orderIndex: maxOrder,
            createdAt: p.createdAt || now,
            updatedAt: now,
          });
          idMap.set(p.sourceId, { docId: newId, clientId: cid });
        }
      }

      for (const d of args.deliveries) {
        const mapped = idMap.get(d.sourceProgramId);
        if (!mapped) continue;
        const naturalKey = `${mapped.clientId}__${d.date}`;
        const existing = await ctx.db
          .query('deliveries')
          .withIndex('by_user_program_date', (q) =>
            q.eq('userId', user._id).eq('programId', mapped.docId).eq('date', d.date)
          )
          .first();
        if (existing) {
          await ctx.db.patch(existing._id, {
            clientId: naturalKey,
            programClientId: mapped.clientId,
            status: d.status,
            note: d.note || existing.note || '',
            deletedAt: undefined,
            updatedAt: now,
          });
        } else {
          await ctx.db.insert('deliveries', {
            userId: user._id,
            clientId: naturalKey,
            programId: mapped.docId,
            programClientId: mapped.clientId,
            date: d.date,
            status: d.status,
            note: d.note || '',
            updatedAt: now,
          });
        }
      }
    }

    const existingSettings = await ctx.db
      .query('userSettings')
      .withIndex('by_userId', (q) => q.eq('userId', user._id))
      .first();

    const nextStation = (args.stationName || existingSettings?.stationName || 'SRG Música').trim();
    const nextTheme = args.theme || existingSettings?.theme || 'light';

    if (existingSettings) {
      await ctx.db.patch(existingSettings._id, {
        stationName: nextStation,
        theme: nextTheme,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert('userSettings', {
        userId: user._id,
        stationName: nextStation,
        theme: nextTheme,
        onboardingCompleted: true,
        updatedAt: now,
      });
    }

    await appendAuditLog(
      ctx,
      user._id,
      'restore_backup',
      `Respaldo restaurado (${args.mode}): ${args.programs.length} programas, ${args.deliveries.length} entregas`
    );

    return {
      programs: args.programs.length,
      deliveries: args.deliveries.length,
    };
  },
});

export const updateUserSettings = mutation({
  args: {
    sessionToken: v.string(),
    stationName: v.optional(v.string()),
    theme: v.optional(v.union(v.literal('light'), v.literal('dark'), v.literal('system'))),
    onboardingCompleted: v.optional(v.boolean()),
    mondayAckWeek: v.optional(v.string()),
    lastBackupAt: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const existing = await ctx.db
      .query('userSettings')
      .withIndex('by_userId', (q) => q.eq('userId', user._id))
      .first();
    const now = new Date().toISOString();

    const patch = {
      stationName:
        args.stationName !== undefined
          ? args.stationName.trim() || 'SRG Música'
          : existing?.stationName || user.stationName || 'SRG Música',
      theme: args.theme ?? existing?.theme ?? 'light',
      onboardingCompleted: args.onboardingCompleted ?? existing?.onboardingCompleted ?? false,
      mondayAckWeek: args.mondayAckWeek ?? existing?.mondayAckWeek,
      lastBackupAt: args.lastBackupAt ?? existing?.lastBackupAt,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, patch);
    } else {
      await ctx.db.insert('userSettings', {
        userId: user._id,
        ...patch,
      });
    }

    if (args.stationName !== undefined) {
      await ctx.db.patch(user._id, {
        stationName: patch.stationName,
        updatedAt: now,
      });
    }

    return patch;
  },
});
