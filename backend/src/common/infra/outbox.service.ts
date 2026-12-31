import { Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { getRequestId } from '../observability/request-context.js';
import { DatabaseService } from './database.service.js';

export type OutboxEventType = 'email.invite' | 'slack.alert';

export interface OutboxEventRow {
  id: string;
  event_type: OutboxEventType;
  payload: Record<string, unknown>;
  status: 'pending' | 'processing' | 'delivered' | 'dead_letter';
  attempt_count: number;
  max_attempts: number;
  request_id: string | null;
}

export interface OutboxQueueStats {
  pending: number;
  processing: number;
  deadLetter: number;
}

export const OUTBOX_BACKOFF_SECONDS = [5, 30, 120, 600, 1800] as const;

export function computeNextBackoffSec(attemptCount: number): number {
  const idx = Math.max(0, Math.min(OUTBOX_BACKOFF_SECONDS.length - 1, attemptCount - 1));
  return OUTBOX_BACKOFF_SECONDS[idx];
}

@Injectable()
export class OutboxService {
  private onNudge: (() => void) | null = null;

  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  registerNudgeListener(cb: () => void): void {
    this.onNudge = cb;
  }

  nudge(): void {
    this.onNudge?.();
  }

  /**
   * Enqueue a reliable async event via `public.rpc_enqueue_outbox`.
   * Pass `client` to commit atomically inside the business SQL transaction.
   */
  async enqueue(
    eventType: OutboxEventType,
    payload: Record<string, unknown>,
    client?: PoolClient,
  ): Promise<string> {
    const requestId = getRequestId() ?? null;
    const params = [eventType, JSON.stringify(payload), requestId];

    if (client) {
      const res = await client.query<{ id: string }>(
        'SELECT public.rpc_enqueue_outbox($1, $2::jsonb, $3) AS id',
        params,
      );
      return res.rows[0].id;
    }

    const res = await this.db.adminQuery<{ id: string }>(
      'SELECT public.rpc_enqueue_outbox($1, $2::jsonb, $3) AS id',
      params,
    );
    return res.rows[0].id;
  }

  /**
   * Claim due pending events (plus stale processing leases > 60s) safely across replicas.
   */
  async claimBatch(limit = 10): Promise<OutboxEventRow[]> {
    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
    return this.db.withAdminTransaction(async (client) => {
      // Quarantine stale processing leases that would exceed max_attempts on reclaim
      await client.query(
        `UPDATE public.outbox_events
         SET status = 'dead_letter',
             attempt_count = max_attempts,
             locked_at = NULL,
             last_error = coalesce(last_error, 'Worker lease expired after max attempts'),
             updated_at = now()
         WHERE status = 'processing'
           AND locked_at < now() - interval '60 seconds'
           AND attempt_count + 1 >= max_attempts`,
      );

      const res = await client.query<OutboxEventRow>(
        `WITH claimed AS (
           SELECT id
           FROM public.outbox_events
           WHERE (status = 'pending' AND next_attempt_at <= now())
              OR (status = 'processing'
                  AND locked_at < now() - interval '60 seconds'
                  AND attempt_count + 1 < max_attempts)
           ORDER BY next_attempt_at ASC, id ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         UPDATE public.outbox_events o
         SET status = 'processing',
             attempt_count = CASE WHEN o.status = 'processing' THEN o.attempt_count + 1 ELSE o.attempt_count END,
             locked_at = now(),
             updated_at = now()
         FROM claimed
         WHERE o.id = claimed.id
         RETURNING o.id, o.event_type, o.payload, o.status, o.attempt_count, o.max_attempts, o.request_id`,
        [safeLimit],
      );
      return res.rows;
    });
  }

  async pruneDelivered(retentionDays = 30): Promise<number> {
    const safeDays = Math.max(1, Math.floor(retentionDays));
    const res = await this.db.adminQuery(
      `DELETE FROM public.outbox_events
       WHERE status = 'delivered'
         AND delivered_at < now() - ($1 * interval '1 day')`,
      [safeDays],
    );
    return res.rowCount ?? 0;
  }

  async isStillClaimed(id: string, expectedAttemptCount: number): Promise<boolean> {
    const res = await this.db.adminQuery(
      `SELECT 1 FROM public.outbox_events
       WHERE id = $1 AND status = 'processing' AND attempt_count = $2`,
      [id, expectedAttemptCount],
    );
    return (res.rowCount ?? res.rows.length) > 0;
  }

  async releaseClaimed(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.db.adminQuery(
      `UPDATE public.outbox_events
       SET status = 'pending',
           locked_at = NULL,
           updated_at = now()
       WHERE id = ANY($1::uuid[])
         AND status = 'processing'`,
      [ids],
    );
  }

  async markDelivered(
    id: string,
    note?: string,
    expectedAttemptCount?: number,
  ): Promise<void> {
    if (expectedAttemptCount !== undefined) {
      await this.db.adminQuery(
        `UPDATE public.outbox_events
         SET status = 'delivered',
             delivered_at = now(),
             locked_at = NULL,
             last_error = $2,
             updated_at = now()
         WHERE id = $1 AND status = 'processing' AND attempt_count = $3`,
        [id, note ?? null, expectedAttemptCount],
      );
      return;
    }
    await this.db.adminQuery(
      `UPDATE public.outbox_events
       SET status = 'delivered',
           delivered_at = now(),
           locked_at = NULL,
           last_error = $2,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [id, note ?? null],
    );
  }

  async scheduleRetry(
    id: string,
    nextAttemptCount: number,
    errorMsg: string,
    expectedAttemptCount?: number,
  ): Promise<void> {
    const delaySec = computeNextBackoffSec(nextAttemptCount);
    if (expectedAttemptCount !== undefined) {
      await this.db.adminQuery(
        `UPDATE public.outbox_events
         SET status = 'pending',
             attempt_count = $2,
             next_attempt_at = now() + ($3 * interval '1 second'),
             locked_at = NULL,
             last_error = $4,
             updated_at = now()
         WHERE id = $1 AND status = 'processing' AND attempt_count = $5`,
        [id, nextAttemptCount, delaySec, errorMsg.slice(0, 500), expectedAttemptCount],
      );
      return;
    }
    await this.db.adminQuery(
      `UPDATE public.outbox_events
       SET status = 'pending',
           attempt_count = $2,
           next_attempt_at = now() + ($3 * interval '1 second'),
           locked_at = NULL,
           last_error = $4,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [id, nextAttemptCount, delaySec, errorMsg.slice(0, 500)],
    );
  }

  async markDeadLetter(
    id: string,
    attemptCount: number,
    errorMsg: string,
    expectedAttemptCount?: number,
  ): Promise<void> {
    if (expectedAttemptCount !== undefined) {
      await this.db.adminQuery(
        `UPDATE public.outbox_events
         SET status = 'dead_letter',
             attempt_count = $2,
             locked_at = NULL,
             last_error = $3,
             updated_at = now()
         WHERE id = $1 AND status = 'processing' AND attempt_count = $4`,
        [id, attemptCount, errorMsg.slice(0, 500), expectedAttemptCount],
      );
      return;
    }
    await this.db.adminQuery(
      `UPDATE public.outbox_events
       SET status = 'dead_letter',
           attempt_count = $2,
           locked_at = NULL,
           last_error = $3,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [id, attemptCount, errorMsg.slice(0, 500)],
    );
  }

  async getQueueStats(): Promise<OutboxQueueStats> {
    try {
      const res = await this.db.adminQuery<{
        pending: number;
        processing: number;
        dead_letter: number;
      }>(
        `SELECT
           count(*) FILTER (WHERE status = 'pending')::int AS pending,
           count(*) FILTER (WHERE status = 'processing')::int AS processing,
           count(*) FILTER (WHERE status = 'dead_letter')::int AS dead_letter
         FROM public.outbox_events`,
      );
      const row = res.rows[0];
      return {
        pending: Number(row?.pending ?? 0),
        processing: Number(row?.processing ?? 0),
        deadLetter: Number(row?.dead_letter ?? 0),
      };
    } catch {
      return { pending: 0, processing: 0, deadLetter: 0 };
    }
  }
}
