import { z } from 'zod';

/** Entity id (UUID). */
export const idSchema = z.string().uuid();

/** Validate real calendar date `YYYY-MM-DD` (rejects rollovers like `2026-02-31`). */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    !Number.isNaN(dt.getTime()) &&
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/** Calendar date `YYYY-MM-DD` (no time zone, validated as real calendar date). */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')
  .refine(isValidIsoDate, 'Invalid calendar date');

/** Timestamp ISO-8601 string. */
export const timestampSchema = z.string().datetime({ offset: true });

/** Money in base currency USD, max 2 decimals (V8). */
export const usdSchema = z
  .number()
  .finite()
  .nonnegative()
  .refine(
    (n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6,
    'Max 2 decimal places',
  );

/** Alias for `usdSchema` for clarity in amount fields. */
export const usdAmountSchema = usdSchema;

/** Keyset pagination query (V9): cursor encodes `(created_at, id)` with optional server-side search `q`. */
export const cursorQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().min(1).max(100).optional(),
});
export type CursorQuery = z.infer<typeof cursorQuerySchema>;

export const pageMetaSchema = z.object({
  nextCursor: z.string().nullable(),
  limit: z.number().int(),
});
export type PageMeta = z.infer<typeof pageMetaSchema>;

/** Success envelope for list endpoints: `{ data: T[], meta }`. */
export function paginatedSchema<T extends z.ZodTypeAny>(item: T) {
  return z.object({ data: z.array(item), meta: pageMetaSchema });
}

export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}

/** Error envelope returned by backend error middleware. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

/** Display currencies & live FX snapshot (V8: DB stays USD). */
export const CURRENCY_CODES = ['USD', 'VND', 'EUR'] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export const fxRatesSchema = z.object({
  base: z.literal('USD'),
  rates: z.object({
    USD: z.literal(1),
    VND: z.number().positive(),
    EUR: z.number().positive(),
  }),
  updatedAt: z.string(),
  source: z.string(),
});
export type FxRates = z.infer<typeof fxRatesSchema>;

export const DEFAULT_FX_RATES: FxRates = {
  base: 'USD',
  rates: { USD: 1, VND: 25987.37, EUR: 0.9213 },
  updatedAt: '2026-12-10T13:00:00.000Z',
  source: 'fallback',
};
