import { HttpStatus } from '@nestjs/common';
import type { CursorQuery, PageMeta } from '@erp/shared';
import type { PoolClient, QueryResultRow } from 'pg';
import { AppException } from './errors.js';

export interface DecodedCursor {
  createdAt: string;
  id: string;
}

/** Escape SQL ILIKE wildcards so user search terms match literally. */
export function buildIlikePattern(query: string): string {
  return `%${query.trim().replace(/[\\%_]/g, '\\$&')}%`;
}

/** Accent- and case-insensitive LIKE predicate backed by 0004_search_indexes.sql GIN indexes. */
export function unaccentLike(expr: string, paramIndex: number): string {
  return `public.immutable_unaccent(lower(${expr})) LIKE public.immutable_unaccent(lower($${paramIndex})) ESCAPE '\\'`;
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
    const parsed = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as Partial<DecodedCursor>;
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

/**
 * Build a parameterized PostgreSQL tuple comparison clause for keyset pagination
 * ordered by `(created_at DESC, id DESC)` with full microsecond precision.
 */
export function buildKeysetClause(
  cursor: DecodedCursor | null,
  startParamIndex: number,
  tableAlias?: string,
): { sql: string | null; params: unknown[] } {
  if (!cursor) {
    return { sql: null, params: [] };
  }
  const prefix = tableAlias ? `${tableAlias}.` : '';
  return {
    sql: `(${prefix}created_at, ${prefix}id) < ($${startParamIndex}::timestamptz, $${startParamIndex + 1}::uuid)`,
    params: [cursor.createdAt, cursor.id],
  };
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

export interface PaginateQueryOptions {
  /** Base `SELECT ... FROM ...` SQL without `WHERE`, `ORDER BY`, or `LIMIT`. */
  baseSql: string;
  /** Optional array of `WHERE` predicates (combined with `AND`). */
  where?: string[];
  /** Positional parameters referenced by `where` (starting at `$1`). */
  params?: unknown[];
  /** Optional table alias for `created_at` and `id` (e.g. `t`). */
  alias?: string;
  query: CursorQuery;
}

/**
 * Shared keyset pagination helper for PostgreSQL queries ordered by `(created_at DESC, id DESC)`.
 */
export async function paginateQuery<
  T extends QueryResultRow & { created_at: string; id: string },
>(
  client: Pick<PoolClient, 'query'>,
  options: PaginateQueryOptions,
): Promise<{ items: T[]; meta: PageMeta }> {
  const decoded = decodeCursor(options.query.cursor);
  const whereClauses = [...(options.where ?? [])];
  const params = [...(options.params ?? [])];

  const keyset = buildKeysetClause(decoded, params.length + 1, options.alias);
  if (keyset.sql) {
    whereClauses.push(keyset.sql);
    params.push(...keyset.params);
  }

  const limitParamIdx = params.length + 1;
  params.push(options.query.limit + 1);

  const prefix = options.alias ? `${options.alias}.` : '';
  const whereSql = whereClauses.length > 0 ? ` WHERE ${whereClauses.join(' AND ')}` : '';
  const sql = `${options.baseSql}${whereSql} ORDER BY ${prefix}created_at DESC, ${prefix}id DESC LIMIT $${limitParamIdx}`;

  const result = await client.query<T>(sql, params);
  return buildPage(result.rows, options.query.limit);
}
