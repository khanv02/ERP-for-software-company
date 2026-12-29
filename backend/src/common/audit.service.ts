import { Inject, Injectable } from '@nestjs/common';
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
   * Append an immutable entry to `public.audit_logs` via `adminPool`
   * (`erp_app` intentionally has SELECT-only privileges on `public.audit_logs`).
   */
  async record(entry: AuditRecordInput): Promise<void> {
    try {
      await this.db.adminQuery(
        `INSERT INTO public.audit_logs (
           actor_id, actor_email, actor_role, action, entity_type, entity_id,
           before_data, after_data, metadata
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb)`,
        [
          entry.actor?.id ?? null,
          entry.actor?.email ?? null,
          entry.actor?.role ?? null,
          entry.action,
          entry.entityType,
          entry.entityId ?? null,
          entry.beforeData ? JSON.stringify(entry.beforeData) : null,
          entry.afterData ? JSON.stringify(entry.afterData) : null,
          entry.metadata ? JSON.stringify(entry.metadata) : null,
        ],
      );
    } catch (error) {
      // Never fail a committed mutation if audit log persistence encounters a transient error
      console.error('Failed to record audit log:', error);
    }
  }
}
