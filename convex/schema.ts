import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  users: defineTable({
    username: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    displayName: v.string(),
    stationName: v.optional(v.string()),
    role: v.union(v.literal('admin'), v.literal('user')),
    isSpecialist: v.optional(v.boolean()),
    passwordHash: v.string(),
    passwordSalt: v.string(),
    passwordIterations: v.number(),
    active: v.boolean(),
    mustChangePassword: v.optional(v.boolean()),
    maxMobileDevices: v.optional(v.number()),
    maxDesktopDevices: v.optional(v.number()),
    createdAt: v.string(),
    updatedAt: v.string(),
    lastLoginAt: v.optional(v.string()),
  })
    .index('by_username', ['username'])
    .index('by_email', ['email']),

  sessions: defineTable({
    userId: v.id('users'),
    tokenHash: v.string(),
    deviceId: v.optional(v.string()),
    purpose: v.optional(v.union(v.literal('session'), v.literal('device_unlink'))),
    createdAt: v.string(),
    expiresAt: v.number(),
  })
    .index('by_tokenHash', ['tokenHash'])
    .index('by_userId', ['userId']),

  devices: defineTable({
    userId: v.id('users'),
    deviceId: v.string(),
    deviceType: v.union(v.literal('mobile'), v.literal('desktop')),
    label: v.string(),
    platformHint: v.optional(v.string()),
    status: v.union(v.literal('active'), v.literal('revoked')),
    registeredAt: v.string(),
    lastSeenAt: v.string(),
    lastSyncAt: v.optional(v.string()),
    lastSyncStatus: v.optional(
      v.union(v.literal('ok'), v.literal('pending'), v.literal('error'), v.literal('never'))
    ),
    pendingChangesCount: v.optional(v.number()),
    lastSyncError: v.optional(v.string()),
    revokedAt: v.optional(v.string()),
    revokedByUserId: v.optional(v.id('users')),
    revokedByUsername: v.optional(v.string()),
  })
    .index('by_userId', ['userId'])
    .index('by_user_device', ['userId', 'deviceId'])
    .index('by_status', ['status']),

  rolePermissions: defineTable({
    role: v.union(v.literal('user'), v.literal('specialist'), v.literal('admin')),
    registerDeliveries: v.boolean(),
    manageCatalog: v.boolean(),
    exportReports: v.boolean(),
    manageBackups: v.boolean(),
    viewAnalytics: v.boolean(),
    manageOwnPin: v.boolean(),
    viewAllStations: v.optional(v.boolean()),
    viewGeneralStats: v.optional(v.boolean()),
    viewIncidentalStats: v.optional(v.boolean()),
    viewInstrumentalStats: v.optional(v.boolean()),
    exportStatsReports: v.optional(v.boolean()),
    switchWorkspaceMode: v.optional(v.boolean()),
    updatedAt: v.string(),
    updatedByUserId: v.optional(v.id('users')),
    updatedByUsername: v.optional(v.string()),
  }).index('by_role', ['role']),

  adminAuditLogs: defineTable({
    actorUserId: v.id('users'),
    actorUsername: v.string(),
    action: v.string(),
    targetType: v.union(v.literal('user'), v.literal('device'), v.literal('permissions')),
    targetId: v.optional(v.string()),
    targetLabel: v.string(),
    details: v.string(),
    timestamp: v.string(),
  }).index('by_timestamp', ['timestamp']),

  programs: defineTable({
    userId: v.id('users'),
    clientId: v.optional(v.string()),
    code: v.string(),
    name: v.string(),
    frequencyType: v.union(
      v.literal('L-V'),
      v.literal('L-S'),
      v.literal('D-V'),
      v.literal('L-D'),
      v.literal('S'),
      v.literal('D'),
      v.literal('CUSTOM'),
      v.literal('ESP')
    ),
    daysOfWeek: v.array(v.number()),
    isSpecial: v.boolean(),
    scheduleTime: v.optional(v.string()),
    responsible: v.optional(v.string()),
    notes: v.optional(v.string()),
    active: v.boolean(),
    orderIndex: v.number(),
    deletedAt: v.optional(v.string()),
    lastDeviceId: v.optional(v.string()),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index('by_userId', ['userId'])
    .index('by_user_order', ['userId', 'orderIndex'])
    .index('by_user_clientId', ['userId', 'clientId'])
    .index('by_user_updatedAt', ['userId', 'updatedAt']),

  deliveries: defineTable({
    userId: v.id('users'),
    clientId: v.optional(v.string()),
    programId: v.id('programs'),
    programClientId: v.optional(v.string()),
    date: v.string(), // YYYY-MM-DD
    status: v.union(v.literal('delivered'), v.literal('pending'), v.literal('no_emission')),
    note: v.optional(v.string()),
    deletedAt: v.optional(v.string()),
    lastDeviceId: v.optional(v.string()),
    updatedAt: v.string(),
  })
    .index('by_userId', ['userId'])
    .index('by_user_date', ['userId', 'date'])
    .index('by_user_program', ['userId', 'programId'])
    .index('by_user_program_date', ['userId', 'programId', 'date'])
    .index('by_user_progClient_date', ['userId', 'programClientId', 'date'])
    .index('by_user_updatedAt', ['userId', 'updatedAt']),

  userSettings: defineTable({
    userId: v.id('users'),
    stationName: v.string(),
    theme: v.union(v.literal('light'), v.literal('dark'), v.literal('system')),
    onboardingCompleted: v.boolean(),
    mondayAckWeek: v.optional(v.string()),
    lastBackupAt: v.optional(v.string()),
    lastDeviceId: v.optional(v.string()),
    updatedAt: v.string(),
  }).index('by_userId', ['userId']),

  auditLogs: defineTable({
    userId: v.id('users'),
    action: v.string(),
    details: v.string(),
    timestamp: v.string(),
  })
    .index('by_userId', ['userId'])
    .index('by_timestamp', ['timestamp']),

  generalStatsReports: defineTable({
    stationKey: v.string(),
    stationName: v.string(),
    month: v.number(), // 1..12
    year: v.number(),
    sourceFileName: v.string(),
    zones: v.array(
      v.object({
        no: v.string(),
        zona: v.string(),
        cantidadObras: v.union(v.number(), v.null()),
        porcientoObras: v.union(v.number(), v.null()),
        cantidadAutores: v.union(v.number(), v.null()),
        porcientoAutores: v.union(v.number(), v.null()),
        cantidadInterpretes: v.union(v.number(), v.null()),
        porcientoInterpretes: v.union(v.number(), v.null()),
      })
    ),
    topWorks: v.array(
      v.object({
        no: v.string(),
        titulo: v.string(),
        interprete: v.string(),
        nacInterprete: v.string(),
        autor: v.string(),
        nacAutor: v.string(),
        frecuencia: v.union(v.number(), v.null()),
      })
    ),
    topAuthors: v.array(
      v.object({
        no: v.string(),
        autor: v.string(),
        nac: v.string(),
        cantidad: v.union(v.number(), v.null()),
        frecuencia: v.union(v.number(), v.null()),
      })
    ),
    topInterpreters: v.array(
      v.object({
        no: v.string(),
        interprete: v.string(),
        nac: v.string(),
        cantidad: v.union(v.number(), v.null()),
        frecuencia: v.union(v.number(), v.null()),
      })
    ),
    topGenres: v.array(
      v.object({
        no: v.string(),
        genero: v.string(),
        nac: v.string(),
        cantidad: v.union(v.number(), v.null()),
        frecuencia: v.union(v.number(), v.null()),
      })
    ),
    importedByUserId: v.id('users'),
    importedByUsername: v.string(),
    importedByMode: v.union(v.literal('user'), v.literal('specialist')),
    lastDeviceId: v.optional(v.string()),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index('by_station_year_month', ['stationKey', 'year', 'month'])
    .index('by_station', ['stationKey'])
    .index('by_updatedAt', ['updatedAt']),

  statsValidationConfigs: defineTable({
    scopeKey: v.string(), // 'provincial_granma' OR stationId from toStationId(officialStation)
    scopeLabel: v.string(), // 'Sistema de la Radio en Granma' OR official 6-station name
    specialistName: v.string(),
    specialistRole: v.string(),
    programmingChiefName: v.string(),
    programmingChiefRole: v.string(),
    updatedByUserId: v.id('users'),
    updatedByUsername: v.string(),
    updatedAt: v.string(),
  }).index('by_scopeKey', ['scopeKey']),

  bayamoRevisions: defineTable({
    entityType: v.union(v.literal('general_report'), v.literal('validation_config')),
    entityKey: v.string(),
    versionUpdatedAt: v.string(),
    snapshotJson: v.string(),
    actorUsername: v.string(),
    actorMode: v.union(v.literal('user'), v.literal('specialist'), v.literal('resolution')),
    recordedAt: v.string(),
  })
    .index('by_entity_version', ['entityKey', 'versionUpdatedAt'])
    .index('by_entity_recorded', ['entityKey', 'recordedAt']),

  bayamoSyncConflicts: defineTable({
    conflictKey: v.string(),
    stationKey: v.string(),
    entityType: v.union(v.literal('general_report'), v.literal('validation_config')),
    entityKey: v.string(),
    entityLabel: v.string(),
    fieldPath: v.string(),
    fieldLabel: v.string(),
    baseValueJson: v.optional(v.string()),
    officialValueJson: v.string(),
    officialDisplay: v.string(),
    officialByUsername: v.string(),
    officialUpdatedAt: v.string(),
    proposedValueJson: v.string(),
    proposedDisplay: v.string(),
    proposedByUsername: v.string(),
    proposedUpdatedAt: v.string(),
    reviewRequested: v.boolean(),
    requestedAt: v.optional(v.string()),
    requestedByUsername: v.optional(v.string()),
    status: v.union(v.literal('pending'), v.literal('resolved')),
    resolution: v.optional(
      v.union(v.literal('keep_specialist'), v.literal('apply_production'))
    ),
    resolvedByUsername: v.optional(v.string()),
    resolvedAt: v.optional(v.string()),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index('by_conflictKey', ['conflictKey'])
    .index('by_status', ['status'])
    .index('by_entity_status', ['entityKey', 'status'])
    .index('by_station_status', ['stationKey', 'status']),

  systemSettings: defineTable({
    key: v.string(),
    maxMobileDevices: v.optional(v.number()),
    maxDesktopDevices: v.optional(v.number()),
    updatedAt: v.string(),
    updatedByUserId: v.optional(v.id('users')),
    updatedByUsername: v.optional(v.string()),
  }).index('by_key', ['key']),
});

