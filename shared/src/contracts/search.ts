import { z } from 'zod';

export const SEARCH_ENTITY_TYPES = [
  'project',
  'task',
  'invoice',
  'journal_entry',
  'department',
  'account',
  'user',
  'timesheet',
  'leave_request',
] as const;
export type SearchEntityType = (typeof SEARCH_ENTITY_TYPES)[number];

export const globalSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(10).default(5),
});
export type GlobalSearchQuery = z.infer<typeof globalSearchQuerySchema>;

export const searchHitSchema = z.object({
  entityType: z.enum(SEARCH_ENTITY_TYPES),
  id: z.string().uuid(),
  title: z.string(),
  subtitle: z.string(),
  badge: z.string().optional(),
  href: z.string(),
});
export type SearchHit = z.infer<typeof searchHitSchema>;

export interface GlobalSearchResponse {
  data: SearchHit[];
}
