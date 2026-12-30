import { z } from 'zod';
import { cursorQuerySchema, idSchema, timestampSchema, usdAmountSchema } from './common.js';
import { CONTRACT_TYPES, permissionCodeSchema, PROFILE_STATUSES, roleSchema } from './auth.js';

/** Dynamic RBAC role definition (GET /api/v1/roles). */
export const roleDefinitionSchema = z.object({
  slug: roleSchema,
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(240).nullable(),
  isSystem: z.boolean(),
  permissions: z.array(permissionCodeSchema),
  userCount: z.number().int().nonnegative(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type RoleDefinition = z.infer<typeof roleDefinitionSchema>;

/** POST /api/v1/roles */
export const createRoleSchema = z.object({
  slug: roleSchema,
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(240).nullable().optional(),
  permissions: z.array(permissionCodeSchema).default([]),
});
export type CreateRoleInput = z.infer<typeof createRoleSchema>;

/** PATCH /api/v1/roles/:slug */
export const updateRoleSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(240).nullable().optional(),
  permissions: z.array(permissionCodeSchema).optional(),
});
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

/** POST /api/v1/users — admin provisions a user (no public signup). */
export const inviteUserSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(1),
  role: roleSchema,
  departmentId: idSchema.nullable(),
  position: z.string().trim().min(1).nullable(),
  contractType: z.enum(CONTRACT_TYPES).default('full_time'),
  hourlyRateUsd: usdAmountSchema.optional(),
  annualLeaveBalance: z.number().min(0).max(365).optional(),
  password: z.string().min(8).max(72).optional(),
  temporaryPassword: z.string().min(8).max(72).optional(),
});
export type InviteUserInput = z.infer<typeof inviteUserSchema>;

/** PATCH /api/v1/users/:id */
export const updateUserSchema = inviteUserSchema
  .omit({ email: true, password: true, temporaryPassword: true })
  .partial()
  .extend({
    hourlyRateUsd: usdAmountSchema.optional(),
    annualLeaveBalance: z.number().min(0).max(365).optional(),
    status: z.enum(PROFILE_STATUSES).optional(),
  });
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

/** GET/PUT /api/v1/company-settings — singleton company configuration. */
export const companySettingsSchema = z.object({
  companyName: z.string().trim().max(120),
  emailDomain: z.string().trim().min(1).max(120),
  cardBrand: z.string().trim().min(1).max(120),
});
export type CompanySettings = z.infer<typeof companySettingsSchema>;

/** Immutable audit log entry (GET /api/v1/audit-logs, admin only). */
export const auditLogSchema = z.object({
  id: idSchema,
  actorId: idSchema.nullable(),
  actorEmail: z.string().nullable(),
  actorRole: z.string().nullable(),
  action: z.string().min(1),
  entityType: z.string().min(1),
  entityId: idSchema.nullable(),
  beforeData: z.record(z.unknown()).nullable(),
  afterData: z.record(z.unknown()).nullable(),
  metadata: z.record(z.unknown()).nullable(),
  createdAt: timestampSchema,
});
export type AuditLog = z.infer<typeof auditLogSchema>;

export const auditLogQuerySchema = cursorQuerySchema.extend({
  entityType: z.string().trim().min(1).max(64).optional(),
  action: z.string().trim().min(1).max(100).optional(),
});
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;
