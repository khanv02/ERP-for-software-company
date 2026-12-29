import { Injectable, OnModuleDestroy } from '@nestjs/common';
import pg, { type Pool as PgPool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { handlePgError } from '../http/errors.js';

const { Pool, types } = pg;

/**
 * Normalize PostgreSQL text-format `timestamptz` (e.g. `2026-12-26 18:03:43.123456+00`)
 * into RFC 3339 / ISO-8601 (`2026-12-26T18:03:43.123456Z`) while preserving full microsecond precision.
 */
export function normalizePgTimestamptz(raw: string): string {
  const iso = raw.replace(' ', 'T');
  if (/[+-]00(?::?00)?$/.test(iso)) {
    return iso.replace(/[+-]00(?::?00)?$/, 'Z');
  }
  if (/[+-]\d{2}$/.test(iso)) {
    return `${iso}:00`;
  }
  return iso;
}

// Keep `date` (OID 1082) as exact YYYY-MM-DD strings without local timezone shift
types.setTypeParser(1082, (val: string) => val);
// Keep `timestamptz` (OID 1184) as exact microsecond-precision ISO-8601 strings for keyset pagination
types.setTypeParser(1184, normalizePgTimestamptz);

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly appPool: PgPool;
  private readonly adminPool: PgPool;

  constructor() {
    const appUrl = process.env.DATABASE_URL;
    const adminUrl = process.env.DATABASE_ADMIN_URL;

    if (!appUrl) {
      throw new Error('Missing DATABASE_URL environment variable');
    }
    if (!adminUrl) {
      throw new Error('Missing DATABASE_ADMIN_URL environment variable');
    }

    this.appPool = new Pool({
      connectionString: appUrl,
      max: Number(process.env.PG_POOL_MAX ?? 20),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      options: '-c timezone=UTC',
    });

    this.adminPool = new Pool({
      connectionString: adminUrl,
      max: Number(process.env.PG_ADMIN_POOL_MAX ?? 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      options: '-c timezone=UTC',
    });
  }

  /**
   * Execute a transaction on the RLS-enforced `erp_app` pool with
   * transaction-local `app.current_user_id` set via `set_config(..., true)`.
   */
  async withUserTransaction<T>(
    userId: string,
    fn: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure when connection is already aborted
      }
      handlePgError(error);
    } finally {
      client.release();
    }
  }

  /**
   * Execute a transaction on the privileged `erp_admin` pool.
   * Reserved for authentication (`public.users`), admin user provisioning,
   * least-privilege directory projections, and SECURITY DEFINER SQL RPCs.
   */
  async withAdminTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.adminPool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      handlePgError(error);
    } finally {
      client.release();
    }
  }

  /** Run a single parameterized query on the privileged `erp_admin` pool. */
  async adminQuery<R extends QueryResultRow = QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<QueryResult<R>> {
    try {
      return await this.adminPool.query<R>(text, params);
    } catch (error) {
      handlePgError(error);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.appPool.end(), this.adminPool.end()]);
  }
}
