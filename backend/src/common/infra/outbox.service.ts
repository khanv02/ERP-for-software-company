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
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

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
      const res = await client.query<OutboxEventRow>(
        `WITH claimed AS (
           SELECT id
           FROM public.outbox_events
           WHERE (status = 'pending' AND next_attempt_at <= now())
              OR (status = 'processing' AND locked_at < now() - interval '60 seconds')
           ORDER BY next_attempt_at ASC, id ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         UPDATE public.outbox_events o
         SET status = 'processing',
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

  async markDelivered(id: string, note?: string): Promise<void> {
    await this.db.adminQuery(
      `UPDATE public.outbox_events
       SET status = 'delivered',
           delivered_at = now(),
           locked_at = NULL,
           last_error = $2,
           updated_at = now()
       WHERE id = $1`,
      [id, note ?? null],
    );
  }

  async scheduleRetry(id: string, nextAttemptCount: number, errorMsg: string): Promise<void> {
    const delaySec = computeNextBackoffSec(nextAttemptCount);
    await this.db.adminQuery(
      `UPDATE public.outbox_events
       SET status = 'pending',
           attempt_count = $2,
           next_attempt_at = now() + ($3 * interval '1 second'),
           locked_at = NULL,
           last_error = $4,
           updated_at = now()
       WHERE id = $1`,
      [id, nextAttemptCount, delaySec, errorMsg.slice(0, 500)],
    );
  }

  async markDeadLetter(id: string, attemptCount: number, errorMsg: string): Promise<void> {
    await this.db.adminQuery(
      `UPDATE public.outbox_events
       SET status = 'dead_letter',
           attempt_count = $2,
           locked_at = NULL,
           last_error = $3,
           updated_at = now()
       WHERE id = $1`,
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
