import { z } from 'zod';
import { idSchema, usdSchema } from './common.js';

export const departmentSchema = z.object({
  id: idSchema,
  code: z.string().min(2).max(10),
  name: z.string().min(1),
  managerId: idSchema.nullable(),
  isActive: z.boolean(),
});
export type Department = z.infer<typeof departmentSchema>;

export const createDepartmentSchema = departmentSchema.omit({ id: true });
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;

export const updateDepartmentSchema = createDepartmentSchema.partial();
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;

export const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'revenue', 'expense'] as const;
/** Control accounts used by invoice auto-posting (V7). */
export const ACCOUNT_SYSTEM_CODES = ['ar', 'ap', 'cash'] as const;

export const accountSchema = z.object({
  id: idSchema,
  code: z.string().regex(/^\d{3,6}$/, 'Numeric account code'),
  name: z.string().min(1),
  type: z.enum(ACCOUNT_TYPES),
  systemCode: z.enum(ACCOUNT_SYSTEM_CODES).nullable(),
  balanceUsd: z.number().finite(),
  isActive: z.boolean(),
});
export type Account = z.infer<typeof accountSchema>;

export const createAccountSchema = accountSchema
  .omit({ id: true, balanceUsd: true })
  .extend({ openingBalanceUsd: usdSchema.default(0) });
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = createAccountSchema
  .omit({ openingBalanceUsd: true })
  .partial();
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
