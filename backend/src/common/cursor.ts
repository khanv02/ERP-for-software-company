import { HttpStatus } from '@nestjs/common';
import type { CursorQuery, PageMeta } from '@erp/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppException, throwIfSupabaseError } from './errors.js';

export interface DecodedCursor {
  createdAt: string;
  id: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt, id }), 'utf8').toString('base64url');
}

export function decodeCursor(cursor?: string): DecodedCursor | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Partial<DecodedCursor>;
    if (
      typeof parsed.createdAt !== 'string' ||
      !ISO_TIMESTAMP_RE.test(parsed.createdAt) ||
      Number.isNaN(Date.parse(parsed.createdAt)) ||
      typeof parsed.id !== 'string' ||
      !UUID_RE.test(parsed.id)
    ) {
      throw new Error('Malformed cursor fields');
    }
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    throw new AppException(HttpStatus.BAD_REQUEST, 'INVALID_CURSOR', 'Malformed pagination cursor');
  }
}

/** Build PostgREST `or(...)` filter for keyset `(created_at DESC, id DESC)` (V9). */
export function buildKeysetFilter(cursor: DecodedCursor): string {
  return `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`;
}

/** Slice `limit + 1` fetched rows into `{ items, meta }`. */
export function buildPage<T extends { created_at: string; id: string }>(
  rows: readonly T[],
  limit: number,
): { items: T[]; meta: PageMeta } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : [...rows];
  const last = items.at(-1);
  return {
    items,
    meta: {
      nextCursor: hasMore && last ? encodeCursor(last.created_at, last.id) : null,
      limit,
    },
  };
}

/** Shared keyset pagination query for Supabase tables ordered by `(created_at DESC, id DESC)`. */
export async function paginateTable<T extends { created_at: string; id: string }>(
  client: SupabaseClient,
  table: string,
  select: string,
  query: CursorQuery,
): Promise<{ items: T[]; meta: PageMeta }> {
  const decoded = decodeCursor(query.cursor);
  let req = client
    .from(table)
    .select(select)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(query.limit + 1);

  if (decoded) {
    req = req.or(buildKeysetFilter(decoded));
  }

  const { data, error } = await req;
  throwIfSupabaseError(error);
  return buildPage((data ?? []) as unknown as T[], query.limit);
}
