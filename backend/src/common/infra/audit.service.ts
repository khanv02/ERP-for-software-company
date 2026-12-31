import { Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { logError } from '../observability/logger.js';
import { getRequestId } from '../observability/request-context.js';
import { DatabaseService } from './database.service.js';

export interface AuditActor {
  id?: string | null;
  email?: string | null;
  role?: string | null;
}

export interface AuditRecordInput {
  actor?: AuditActor | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}

@Injectable()
export class AuditService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  /**
   * Append an immutable entry to `public.audit_logs`.
   * When `client` is passed, executes `public.rpc_record_audit` inside the caller's
   * ACID transaction (works on both `erp_app` and `erp_admin` pools; errors propagate
   * so the enclosing transaction rolls back atomically).
   * When `client` is omitted, appends via `adminPool` as best-effort.
   */
  async record(entry: AuditRecordInput, client?: PoolClient): Promise<void> {
    const requestId = getRequestId();
    const mergedMetadata =
      entry.metadata || requestId
        ? {
            ...(entry.metadata ?? {}),
            ...(requestId ? { requestId } : {}),
          }
        : null;

    const params = [
      entry.actor?.id ?? null,
      entry.actor?.email ?? null,
      entry.actor?.role ?? null,
      entry.action,
      entry.entityType,
      entry.entityId ?? null,
      entry.beforeData ? JSON.stringify(entry.beforeData) : null,
      entry.afterData ? JSON.stringify(entry.afterData) : null,
      mergedMetadata ? JSON.stringify(mergedMetadata) : null,
    ];

    if (client) {
      await client.query(
        'SELECT public.rpc_record_audit($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb)',
        params,
      );
      return;
    }

    try {
      await this.db.adminQuery(
        `INSERT INTO public.audit_logs (
           actor_id, actor_email, actor_role, action, entity_type, entity_id,
           before_data, after_data, metadata
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb)`,
        params,
      );
    } catch (error) {
      // Never fail a committed mutation if best-effort audit persistence encounters a transient error
      logError('audit.record_failed', {
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        err: error,
      });
    }
  }
}
