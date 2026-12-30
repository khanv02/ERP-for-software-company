import { z } from 'zod';
import { PERMISSIONS, ROLE_SLUG_RE } from '../constants.js';
import { idSchema, usdSchema } from './common.js';

export const permissionCodeSchema = z.enum(PERMISSIONS);

export const roleSchema = z
  .string()
  .trim()
  .min(2)
  .max(32)
  .regex(ROLE_SLUG_RE, 'Role slug must start with a letter and use lowercase letters, numbers, hyphens, or underscores');

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(6),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).optional(),
  newPassword: z.string().min(8).max(72),
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const CONTRACT_TYPES = ['full_time', 'probation', 'contractor'] as const;
export const PROFILE_STATUSES = ['active', 'invited', 'inactive'] as const;

export const profileSchema = z.object({
  id: idSchema,
  fullName: z.string().min(1),
  email: z.string().email(),
  role: roleSchema,
  roleName: z.string().optional(),
  permissions: z.array(permissionCodeSchema).optional(),
  departmentId: idSchema.nullable(),
  position: z.string().nullable(),
  contractType: z.enum(CONTRACT_TYPES),
  annualLeaveBalance: z.number().nonnegative(),
  hourlyRateUsd: usdSchema,
  status: z.enum(PROFILE_STATUSES),
});
export type Profile = z.infer<typeof profileSchema>;
