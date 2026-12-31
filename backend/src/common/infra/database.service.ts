import { Injectable, OnModuleDestroy } from '@nestjs/common';
import pg, { type Pool as PgPool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { handlePgError } from '../http/errors.js';
import { logError } from '../observability/logger.js';
import { recordDbQueryTiming } from '../observability/request-context.js';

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

export function parsePositiveIntEnv(
  raw: string | undefined,
  fallback: number,
  min: number,
): number {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.floor(parsed));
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

    const lockTimeoutMs = parsePositiveIntEnv(process.env.PG_LOCK_TIMEOUT_MS, 3_000, 500);
    const statementTimeoutMs = parsePositiveIntEnv(process.env.PG_STATEMENT_TIMEOUT_MS, 10_000, 1_000);
    const idleInTxTimeoutMs = parsePositiveIntEnv(process.env.PG_IDLE_IN_TX_TIMEOUT_MS, 15_000, 1_000);
    const pgOptions = `-c timezone=UTC -c lock_timeout=${lockTimeoutMs} -c statement_timeout=${statementTimeoutMs} -c idle_in_transaction_session_timeout=${idleInTxTimeoutMs}`;

    this.appPool = new Pool({
      connectionString: appUrl,
      max: parsePositiveIntEnv(process.env.PG_POOL_MAX, 20, 1),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      options: pgOptions,
    });

    this.adminPool = new Pool({
      connectionString: adminUrl,
      max: parsePositiveIntEnv(process.env.PG_ADMIN_POOL_MAX, 10, 1),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      options: pgOptions,
    });

    this.appPool.on('error', (err) => {
      logError('db.pool_error', { pool: 'app', err });
    });
    this.adminPool.on('error', (err) => {
      logError('db.pool_error', { pool: 'admin', err });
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
    const startNs = process.hrtime.bigint();
    const client = await this.appPool.connect();
    let releaseErr: Error | undefined;
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rbErr) {
        releaseErr = rbErr instanceof Error ? rbErr : new Error(String(rbErr));
      }
      handlePgError(error);
    } finally {
      recordDbQueryTiming(Number(process.hrtime.bigint() - startNs) / 1_000_000);
      client.release(releaseErr);
    }
  }

  /**
   * Execute a transaction on the privileged `erp_admin` pool.
   * Reserved for authentication (`public.users`), admin user provisioning,
   * least-privilege directory projections, and SECURITY DEFINER SQL RPCs.
   */
  async withAdminTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const startNs = process.hrtime.bigint();
    const client = await this.adminPool.connect();
    let releaseErr: Error | undefined;
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rbErr) {
        releaseErr = rbErr instanceof Error ? rbErr : new Error(String(rbErr));
      }
      handlePgError(error);
    } finally {
      recordDbQueryTiming(Number(process.hrtime.bigint() - startNs) / 1_000_000);
      client.release(releaseErr);
    }
  }

  /** Run a single parameterized query on the privileged `erp_admin` pool. */
  async adminQuery<R extends QueryResultRow = QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<QueryResult<R>> {
    const startNs = process.hrtime.bigint();
    try {
      return await this.adminPool.query<R>(text, params);
    } catch (error) {
      handlePgError(error);
    } finally {
      recordDbQueryTiming(Number(process.hrtime.bigint() - startNs) / 1_000_000);
    }
  }

  getPoolStats() {
    return {
      app: {
        total: this.appPool.totalCount,
        idle: this.appPool.idleCount,
        waiting: this.appPool.waitingCount,
      },
      admin: {
        total: this.adminPool.totalCount,
        idle: this.adminPool.idleCount,
        waiting: this.adminPool.waitingCount,
      },
    };
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.appPool.end(), this.adminPool.end()]);
  }
}
