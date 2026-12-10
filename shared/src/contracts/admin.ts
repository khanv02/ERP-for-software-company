import { z } from 'zod';
import { idSchema } from './common.js';
import { CONTRACT_TYPES, PROFILE_STATUSES, roleSchema } from './auth.js';

/** POST /api/v1/users — admin invites user via Supabase auth.admin (no public signup). */
export const inviteUserSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(1),
  role: roleSchema,
  departmentId: idSchema.nullable(),
  position: z.string().trim().min(1).nullable(),
  contractType: z.enum(CONTRACT_TYPES).default('full_time'),
  password: z.string().min(8).max(72).optional(),
});
export type InviteUserInput = z.infer<typeof inviteUserSchema>;

/** PATCH /api/v1/users/:id */
export const updateUserSchema = inviteUserSchema
  .omit({ email: true })
  .partial()
  .extend({ status: z.enum(PROFILE_STATUSES).optional() });
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

/** GET/PUT /api/v1/company-settings — singleton company configuration. */
export const companySettingsSchema = z.object({
  companyName: z.string().trim().max(120),
  emailDomain: z.string().trim().min(1).max(120),
  cardBrand: z.string().trim().min(1).max(120),
});
export type CompanySettings = z.infer<typeof companySettingsSchema>;
