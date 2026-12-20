import { ConvexError, v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, mutation } from './_generated/server';
import {
  DEFAULT_USER_PERMISSIONS,
  LOCKED_ADMIN_PERMISSIONS,
  appendAuditLog,
  generateSharedClientId,
  requireProductionUser,
} from './lib/auth';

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

/**
 * Bidirectional delta sync with shared UUIDs (`clientId` for programs,
 * `programClientId + date` for deliveries), soft-delete tombstones (`deletedAt`),
 * and Last-Write-Wins per record so offline edits never duplicate or overwrite
 * newer changes from another device.
 */
export const syncBatch = mutation({
  args: {
    sessionToken: v.string(),
    deviceId: v.string(),
    lastPulledAt: v.optional(v.string()),
    programs: v.array(
      v.object({
        clientId: v.string(),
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
        createdAt: v.string(),
        updatedAt: v.string(),
        deletedAt: v.optional(v.string()),
      })
    ),
    deliveries: v.array(
      v.object({
        clientId: v.string(),
        programClientId: v.string(),
        date: v.string(),
        status: deliveryStatusValidator,
        note: v.optional(v.string()),
        updatedAt: v.string(),
        deletedAt: v.optional(v.string()),
      })
    ),
    settings: v.optional(
      v.object({
        stationName: v.optional(v.string()),
        theme: v.optional(v.union(v.literal('light'), v.literal('dark'), v.literal('system'))),
        onboardingCompleted: v.optional(v.boolean()),
        mondayAckWeek: v.optional(v.string()),
        lastBackupAt: v.optional(v.string()),
        updatedAt: v.string(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const { user, device, permissions } = await requireProductionUser(ctx, args.sessionToken);
    const now = new Date().toISOString();
    const deviceId = args.deviceId.trim().slice(0, 80);

    try {
      let appliedPrograms = 0;
      let appliedDeliveries = 0;
      let skippedByNewerRemote = 0;
      let settingsUpdated = false;
      const detailEvents: Array<{ action: string; details: string }> = [];
      const formatStatusEs = (status: string): string => {
        if (status === 'delivered') return 'Entregada';
        if (status === 'pending') return 'Pendiente';
        if (status === 'no_emission') return 'Sin emisión';
        return status;
      };

      const since = args.lastPulledAt || '';
      const isInitialPull = !since;
      const isSmallPush = args.programs.length <= 20 && args.deliveries.length <= 25;
      const MAX_DETAILED_EVENTS = 3;

      const programClientToDocId = new Map<string, Id<'programs'>>();
      const programClientToCode = new Map<string, string>();
      const existingProgByClientId = new Map<string, Doc<'programs'>>();
      let allProgramsCache: Doc<'programs'>[] = [];
      let allProgramsLoaded = false;

      const ensureAllProgramsLoaded = async (): Promise<Doc<'programs'>[]> => {
        if (allProgramsLoaded) return allProgramsCache;
        const rows = await ctx.db
          .query('programs')
          .withIndex('by_user_order', (q) => q.eq('userId', user._id))
          .collect();
        for (const ep of rows) {
          let cid = ep.clientId;
          if (!cid) {
            cid = `legacy-${ep._id}`;
            await ctx.db.patch(ep._id, { clientId: cid });
          }
          existingProgByClientId.set(cid, { ...ep, clientId: cid });
          programClientToDocId.set(cid, ep._id);
          programClientToCode.set(cid, ep.code || cid.slice(0, 8));
        }
        allProgramsCache = rows;
        allProgramsLoaded = true;
        return rows;
      };

      const findProgramByClientId = async (cid: string): Promise<Doc<'programs'> | undefined> => {
        const cached = existingProgByClientId.get(cid);
        if (cached) return cached;
        if (allProgramsLoaded) return undefined;

        const direct = await ctx.db
          .query('programs')
          .withIndex('by_user_clientId', (q) => q.eq('userId', user._id).eq('clientId', cid))
          .first();
        if (direct) {
          existingProgByClientId.set(cid, direct);
          programClientToDocId.set(cid, direct._id);
          programClientToCode.set(cid, direct.code || cid.slice(0, 8));
          return direct;
        }
        if (cid.startsWith('legacy-')) {
          await ensureAllProgramsLoaded();
          return existingProgByClientId.get(cid);
        }
        return undefined;
      };

      // Only preload all programs on initial pull or large batches
      if (isInitialPull || !isSmallPush) {
        await ensureAllProgramsLoaded();
      }

      // 1. Push programs (if role has manageCatalog permission)
      if (args.programs.length > 0 && permissions.manageCatalog) {
        for (const incoming of args.programs) {
          const cid = incoming.clientId.trim();
          if (!cid) continue;
          const existing = await findProgramByClientId(cid);

          if (!existing) {
            const newId = await ctx.db.insert('programs', {
              userId: user._id,
              clientId: cid,
              code: incoming.code,
              name: incoming.name.trim(),
              frequencyType: incoming.frequencyType,
              daysOfWeek: incoming.daysOfWeek,
              isSpecial: incoming.isSpecial,
              scheduleTime: incoming.scheduleTime || '',
              responsible: incoming.responsible || '',
              notes: incoming.notes || '',
              active: incoming.active,
              orderIndex: incoming.orderIndex,
              deletedAt: incoming.deletedAt,
              lastDeviceId: deviceId,
              createdAt: incoming.createdAt || now,
              updatedAt: incoming.updatedAt || now,
            });
            programClientToDocId.set(cid, newId);
            programClientToCode.set(cid, incoming.code || cid.slice(0, 8));
            appliedPrograms += 1;
            if (detailEvents.length < MAX_DETAILED_EVENTS) {
              detailEvents.push({
                action: incoming.deletedAt ? 'program_deleted' : 'program_created',
                details: incoming.deletedAt
                  ? `Eliminó programa ${incoming.code} ("${incoming.name.trim().slice(0, 50)}").`
                  : `Agregó programa ${incoming.code} ("${incoming.name.trim().slice(0, 50)}", frec. ${incoming.frequencyType}).`,
              });
            }
          } else {
            const remoteUpdated = existing.updatedAt || '';
            const incomingUpdated = incoming.updatedAt || '';
            if (incomingUpdated > remoteUpdated) {
              const changedFields: string[] = [];
              if ((incoming.name.trim() || existing.name) !== existing.name) {
                changedFields.push(`nombre ("${existing.name.slice(0, 30)}" → "${incoming.name.trim().slice(0, 30)}")`);
              }
              if (incoming.frequencyType !== existing.frequencyType) {
                changedFields.push(`frecuencia (${existing.frequencyType} → ${incoming.frequencyType})`);
              }
              if ((incoming.scheduleTime ?? existing.scheduleTime ?? '') !== (existing.scheduleTime ?? '')) {
                changedFields.push(`horario`);
              }
              if ((incoming.responsible ?? existing.responsible ?? '') !== (existing.responsible ?? '')) {
                changedFields.push(`responsable`);
              }
              if ((incoming.notes ?? existing.notes ?? '') !== (existing.notes ?? '')) {
                changedFields.push(`notas`);
              }
              if (incoming.active !== existing.active) {
                changedFields.push(incoming.active ? 'reactivado' : 'archivado');
              }
              if (incoming.orderIndex !== existing.orderIndex) {
                changedFields.push('orden');
              }

              await ctx.db.patch(existing._id, {
                code: incoming.code || existing.code,
                name: incoming.name.trim() || existing.name,
                frequencyType: incoming.frequencyType,
                daysOfWeek: incoming.daysOfWeek,
                isSpecial: incoming.isSpecial,
                scheduleTime: incoming.scheduleTime ?? existing.scheduleTime ?? '',
                responsible: incoming.responsible ?? existing.responsible ?? '',
                notes: incoming.notes ?? existing.notes ?? '',
                active: incoming.active,
                orderIndex: incoming.orderIndex,
                deletedAt: incoming.deletedAt,
                lastDeviceId: deviceId,
                updatedAt: incomingUpdated,
              });
              appliedPrograms += 1;
              if (detailEvents.length < MAX_DETAILED_EVENTS) {
                if (incoming.deletedAt && !existing.deletedAt) {
                  detailEvents.push({
                    action: 'program_deleted',
                    details: `Eliminó programa ${existing.code} ("${existing.name.slice(0, 50)}").`,
                  });
                } else {
                  detailEvents.push({
                    action: 'program_updated',
                    details: `Editó programa ${existing.code}: ${changedFields.length > 0 ? changedFields.join(', ') : 'datos actualizados'}.`,
                  });
                }
              }
            } else {
              skippedByNewerRemote += 1;
            }
          }
        }
      }

      // 2. Push deliveries (if role has registerDeliveries permission)
      if (args.deliveries.length > 0 && permissions.registerDeliveries) {
        let existingDelByKey: Map<string, Doc<'deliveries'>> | null = null;
        if (!isSmallPush) {
          const allPrograms = await ensureAllProgramsLoaded();
          const allDeliveries = await ctx.db
            .query('deliveries')
            .withIndex('by_userId', (q) => q.eq('userId', user._id))
            .collect();
          existingDelByKey = new Map<string, Doc<'deliveries'>>();
          for (const ed of allDeliveries) {
            let progCid = ed.programClientId;
            if (!progCid) {
              const matchedProg = allPrograms.find((p) => p._id === ed.programId);
              progCid = matchedProg?.clientId || `legacy-${ed.programId}`;
              await ctx.db.patch(ed._id, {
                programClientId: progCid,
                clientId: ed.clientId || `${progCid}__${ed.date}`,
              });
            }
            existingDelByKey.set(`${progCid}__${ed.date}`, {
              ...ed,
              programClientId: progCid,
              clientId: ed.clientId || `${progCid}__${ed.date}`,
            });
          }
        }

        for (const incoming of args.deliveries) {
          if (!programClientToDocId.has(incoming.programClientId)) {
            await findProgramByClientId(incoming.programClientId);
          }
          const progDocId = programClientToDocId.get(incoming.programClientId);
          if (!progDocId) continue;

          const naturalKey = `${incoming.programClientId}__${incoming.date}`;
          let existing: Doc<'deliveries'> | null | undefined = existingDelByKey?.get(naturalKey);

          if (!existingDelByKey) {
            existing = await ctx.db
              .query('deliveries')
              .withIndex('by_user_progClient_date', (q) =>
                q
                  .eq('userId', user._id)
                  .eq('programClientId', incoming.programClientId)
                  .eq('date', incoming.date)
              )
              .first();
            if (!existing) {
              existing = await ctx.db
                .query('deliveries')
                .withIndex('by_user_program_date', (q) =>
                  q
                    .eq('userId', user._id)
                    .eq('programId', progDocId)
                    .eq('date', incoming.date)
                )
                .first();
            }
          }

          const progCode = programClientToCode.get(incoming.programClientId) || 'PRG';
          if (!existing) {
            await ctx.db.insert('deliveries', {
              userId: user._id,
              clientId: incoming.clientId || naturalKey,
              programId: progDocId,
              programClientId: incoming.programClientId,
              date: incoming.date,
              status: incoming.status,
              note: incoming.note || '',
              deletedAt: incoming.deletedAt,
              lastDeviceId: deviceId,
              updatedAt: incoming.updatedAt || now,
            });
            appliedDeliveries += 1;
            if (detailEvents.length < MAX_DETAILED_EVENTS) {
              detailEvents.push({
                action: incoming.deletedAt ? 'delivery_deleted' : 'delivery_created',
                details: incoming.deletedAt
                  ? `Eliminó entrega ${incoming.date} (${progCode}).`
                  : `Registró entrega ${incoming.date} (${progCode}): ${formatStatusEs(incoming.status)}.`,
              });
            }
          } else {
            const remoteUpdated = existing.updatedAt || '';
            const incomingUpdated = incoming.updatedAt || '';
            if (incomingUpdated > remoteUpdated) {
              await ctx.db.patch(existing._id, {
                clientId: existing.clientId || naturalKey,
                programId: progDocId,
                programClientId: incoming.programClientId,
                status: incoming.status,
                note: incoming.note ?? existing.note ?? '',
                deletedAt: incoming.deletedAt,
                lastDeviceId: deviceId,
                updatedAt: incomingUpdated,
              });
              appliedDeliveries += 1;
              if (detailEvents.length < MAX_DETAILED_EVENTS) {
                if (incoming.deletedAt && !existing.deletedAt) {
                  detailEvents.push({
                    action: 'delivery_deleted',
                    details: `Eliminó entrega ${incoming.date} (${progCode}).`,
                  });
                } else {
                  const statusChange =
                    existing.status !== incoming.status
                      ? `${formatStatusEs(existing.status)} → ${formatStatusEs(incoming.status)}`
                      : `estado ${formatStatusEs(incoming.status)}`;
                  const noteChanged =
                    (incoming.note ?? existing.note ?? '') !== (existing.note ?? '')
                      ? ' (observación actualizada)'
                      : '';
                  detailEvents.push({
                    action: 'delivery_updated',
                    details: `Editó entrega ${incoming.date} (${progCode}): ${statusChange}${noteChanged}.`,
                  });
                }
              }
            } else {
              skippedByNewerRemote += 1;
            }
          }
        }
      }

      // 3. Push settings (LWW)
      const existingSettings = await ctx.db
        .query('userSettings')
        .withIndex('by_userId', (q) => q.eq('userId', user._id))
        .first();

      if (args.settings) {
        const incomingUpdated = args.settings.updatedAt || now;
        if (!existingSettings) {
          await ctx.db.insert('userSettings', {
            userId: user._id,
            stationName: (args.settings.stationName || user.stationName || 'SRG Música').trim(),
            theme: 'light',
            onboardingCompleted: Boolean(args.settings.onboardingCompleted),
            mondayAckWeek: args.settings.mondayAckWeek,
            lastBackupAt: args.settings.lastBackupAt,
            lastDeviceId: deviceId,
            updatedAt: incomingUpdated,
          });
          settingsUpdated = true;
        } else if (incomingUpdated > (existingSettings.updatedAt || '')) {
          await ctx.db.patch(existingSettings._id, {
            stationName:
              args.settings.stationName !== undefined
                ? args.settings.stationName.trim() || 'SRG Música'
                : existingSettings.stationName,
            theme: 'light',
            onboardingCompleted:
              args.settings.onboardingCompleted ?? existingSettings.onboardingCompleted,
            mondayAckWeek: args.settings.mondayAckWeek ?? existingSettings.mondayAckWeek,
            lastBackupAt: args.settings.lastBackupAt ?? existingSettings.lastBackupAt,
            lastDeviceId: deviceId,
            updatedAt: incomingUpdated,
          });
          if (
            args.settings.stationName !== undefined &&
            args.settings.stationName.trim() !== existingSettings.stationName
          ) {
            settingsUpdated = true;
            detailEvents.push({
              action: 'settings_updated',
              details: `Cambió nombre de emisora: "${existingSettings.stationName}" → "${args.settings.stationName.trim()}".`,
            });
          }
        }
      }

      // 4. Incremental pull using by_user_updatedAt when since is provided
      const [pullProgramsRaw, pullDeliveriesRaw, freshSettings] = await Promise.all([
        since
          ? ctx.db
              .query('programs')
              .withIndex('by_user_updatedAt', (q) =>
                q.eq('userId', user._id).gt('updatedAt', since)
              )
              .collect()
          : ensureAllProgramsLoaded(),
        since
          ? ctx.db
              .query('deliveries')
              .withIndex('by_user_updatedAt', (q) =>
                q.eq('userId', user._id).gt('updatedAt', since)
              )
              .collect()
          : ctx.db
              .query('deliveries')
              .withIndex('by_userId', (q) => q.eq('userId', user._id))
              .collect(),
        ctx.db
          .query('userSettings')
          .withIndex('by_userId', (q) => q.eq('userId', user._id))
          .first(),
      ]);

      const progIdToClientId = new Map<string, string>();
      if (allProgramsLoaded) {
        for (const p of allProgramsCache) {
          progIdToClientId.set(p._id, p.clientId || `legacy-${p._id}`);
        }
      }
      for (const p of pullProgramsRaw) {
        progIdToClientId.set(p._id, p.clientId || `legacy-${p._id}`);
      }

      const pulledPrograms = pullProgramsRaw.map((p) => {
        const cid = p.clientId || `legacy-${p._id}`;
        return {
          id: cid,
          clientId: cid,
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
          deletedAt: p.deletedAt,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        };
      });

      const pulledDeliveries = [];
      for (const d of pullDeliveriesRaw) {
        let progCid = d.programClientId || progIdToClientId.get(d.programId) || '';
        if (!progCid) {
          const fallbackProg = await ctx.db.get(d.programId);
          if (fallbackProg) {
            progCid = fallbackProg.clientId || `legacy-${fallbackProg._id}`;
            progIdToClientId.set(fallbackProg._id, progCid);
          }
        }
        if (!progCid) continue;
        const cid = d.clientId || `${progCid}__${d.date}`;
        pulledDeliveries.push({
          id: cid,
          clientId: cid,
          programId: progCid,
          programClientId: progCid,
          date: d.date,
          status: d.status,
          note: d.note || '',
          deletedAt: d.deletedAt,
          updatedAt: d.updatedAt,
        });
      }

      // 5. Update device telemetry only when something synced OR >= 10 min since lastSeenAt
      const hasAnySyncTraffic =
        appliedPrograms > 0 ||
        appliedDeliveries > 0 ||
        settingsUpdated ||
        pulledPrograms.length > 0 ||
        pulledDeliveries.length > 0;
      const lastSeenMs = device?.lastSeenAt ? Date.parse(device.lastSeenAt) : 0;
      const TEN_MINUTES_MS = 10 * 60 * 1000;
      const shouldPatchDevice =
        Boolean(device) &&
        (hasAnySyncTraffic ||
          device!.lastSyncStatus !== 'ok' ||
          (device!.pendingChangesCount ?? 0) > 0 ||
          !Number.isFinite(lastSeenMs) ||
          Date.now() - lastSeenMs >= TEN_MINUTES_MS);

      if (device && shouldPatchDevice) {
        await ctx.db.patch(device._id, {
          lastSeenAt: now,
          lastSyncAt: now,
          lastSyncStatus: 'ok',
          pendingChangesCount: 0,
          lastSyncError: undefined,
        });
      }

      const origin = device
        ? ` [${device.deviceType === 'mobile' ? 'Móvil' : 'PC'}: ${device.label}]`
        : '';

      if (detailEvents.length > 0) {
        for (const ev of detailEvents) {
          await appendAuditLog(ctx, user._id, ev.action, `${ev.details}${origin}`);
        }
        const totalChanged = appliedPrograms + appliedDeliveries;
        if (totalChanged > detailEvents.length) {
          await appendAuditLog(
            ctx,
            user._id,
            'sync_push',
            `Y ${totalChanged - detailEvents.length} cambio(s) adicional(es) sincronizados${origin}.`
          );
        }
      } else if (appliedPrograms > 0 || appliedDeliveries > 0 || settingsUpdated) {
        const parts: string[] = [];
        if (appliedPrograms > 0) parts.push(`${appliedPrograms} programa(s)`);
        if (appliedDeliveries > 0) parts.push(`${appliedDeliveries} entrega(s)`);
        if (settingsUpdated) parts.push('ajustes de emisora');
        await appendAuditLog(
          ctx,
          user._id,
          'sync_push',
          `Sincronizó ${parts.join(' y ')}${origin}.`
        );
      }

      return {
        ok: true,
        serverTime: now,
        appliedPrograms,
        appliedDeliveries,
        skippedByNewerRemote,
        permissions,
        delta: {
          programs: pulledPrograms,
          deliveries: pulledDeliveries,
          settings: freshSettings
            ? {
                stationName: freshSettings.stationName,
                theme: freshSettings.theme,
                onboardingCompleted: freshSettings.onboardingCompleted,
                mondayAckWeek: freshSettings.mondayAckWeek || '',
                lastBackupAt: freshSettings.lastBackupAt || '',
                updatedAt: freshSettings.updatedAt,
              }
            : null,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message.slice(0, 220) : 'Error de sincronización';
      if (device) {
        await ctx.db.patch(device._id, {
          lastSeenAt: now,
          lastSyncStatus: 'error',
          lastSyncError: message,
        });
      }
      await appendAuditLog(
        ctx,
        user._id,
        'sync_error',
        `Error de sincronización${device ? ` en ${device.label}` : ''}: ${message}`
      );
      throw new ConvexError(message);
    }
  },
});

export const reportDeviceSyncTelemetry = mutation({
  args: {
    sessionToken: v.string(),
    pendingChangesCount: v.number(),
    status: v.union(v.literal('ok'), v.literal('pending'), v.literal('error')),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { device } = await requireProductionUser(ctx, args.sessionToken);
    if (!device) return { ok: false };
    const now = new Date().toISOString();
    await ctx.db.patch(device._id, {
      lastSeenAt: now,
      lastSyncStatus: args.status,
      pendingChangesCount: Math.max(0, Math.min(99999, Math.floor(args.pendingChangesCount))),
      lastSyncError: args.errorMessage ? args.errorMessage.slice(0, 220) : undefined,
    });
    return { ok: true };
  },
});

// Idempotent backfill for existing records created before shared UUIDs & rolePermissions
export const backfillSharedIds = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = new Date().toISOString();
    let updatedPrograms = 0;
    let updatedDeliveries = 0;

    const programs = await ctx.db.query('programs').collect();
    const progMap = new Map<string, string>();
    for (const p of programs) {
      let cid = p.clientId;
      if (!cid) {
        cid = generateSharedClientId();
        await ctx.db.patch(p._id, { clientId: cid });
        updatedPrograms += 1;
      }
      progMap.set(p._id, cid);
    }

    const deliveries = await ctx.db.query('deliveries').collect();
    for (const d of deliveries) {
      const progCid = d.programClientId || progMap.get(d.programId);
      if (!progCid) continue;
      if (!d.programClientId || !d.clientId) {
        await ctx.db.patch(d._id, {
          programClientId: progCid,
          clientId: d.clientId || `${progCid}__${d.date}`,
        });
        updatedDeliveries += 1;
      }
    }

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

    return { ok: true, updatedPrograms, updatedDeliveries };
  },
});
