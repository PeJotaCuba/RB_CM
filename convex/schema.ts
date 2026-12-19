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
});
