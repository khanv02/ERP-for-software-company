import { z } from 'zod';
import { cursorQuerySchema, idSchema, isoDateSchema, timestampSchema } from './common.js';

export const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const projectTaskSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  projectCode: z.string(),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullable(),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(TASK_PRIORITIES),
  assigneeId: idSchema.nullable(),
  assigneeName: z.string(),
  dueDate: isoDateSchema.nullable(),
  position: z.number().int().nonnegative(),
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ProjectTask = z.infer<typeof projectTaskSchema>;

export const createProjectTaskSchema = z.object({
  projectId: idSchema,
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable().default(null),
  status: z.enum(TASK_STATUSES).default('todo'),
  priority: z.enum(TASK_PRIORITIES).default('medium'),
  assigneeId: idSchema.nullable().default(null),
  dueDate: isoDateSchema.nullable().default(null),
  position: z.number().int().nonnegative().default(0),
});
export type CreateProjectTaskInput = z.infer<typeof createProjectTaskSchema>;

export const updateProjectTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assigneeId: idSchema.nullable().optional(),
  dueDate: isoDateSchema.nullable().optional(),
  position: z.number().int().nonnegative().optional(),
});
export type UpdateProjectTaskInput = z.infer<typeof updateProjectTaskSchema>;

export const taskQuerySchema = cursorQuerySchema.extend({
  projectId: idSchema.optional(),
  status: z.enum(TASK_STATUSES).optional(),
  assigneeId: idSchema.optional(),
});
export type TaskQuery = z.infer<typeof taskQuerySchema>;
