import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { logError, logInfo, logWarn } from '../observability/logger.js';
import { parsePositiveIntEnv } from './database.service.js';
import { type DeliveryResult, NotificationService } from './notification.service.js';
import { type OutboxEventRow, OutboxService } from './outbox.service.js';

const PRUNE_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

@Injectable()
export class OutboxWorkerService
  implements OnModuleInit, BeforeApplicationShutdown, OnModuleDestroy
{
  private timer: NodeJS.Timeout | null = null;
  private stopping = false;
  private activeBatch: Promise<number> | null = null;
  private lastPruneMs = 0;

  constructor(
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
  ) {}

  onModuleInit(): void {
    if (process.env.OUTBOX_WORKER_ENABLED === 'false') {
      logInfo('outbox.worker_disabled');
      return;
    }

    const intervalMs = parsePositiveIntEnv(process.env.OUTBOX_POLL_INTERVAL_MS, 3_000, 500);
    this.timer = setInterval(() => {
      if (this.stopping || this.activeBatch) return;
      this.activeBatch = this.tick()
        .catch((err) => {
          logError('outbox.poll_failed', { err });
          return 0;
        })
        .finally(() => {
          this.activeBatch = null;
        });
    }, intervalMs);
    this.timer.unref();
    logInfo('outbox.worker_started', { intervalMs });
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stopping = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.activeBatch) {
      await this.activeBatch;
    }
  }

  onModuleDestroy(): void {
    this.stopping = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<number> {
    const processed = await this.processOnce();
    const now = Date.now();
    if (!this.stopping && now - this.lastPruneMs >= PRUNE_INTERVAL_MS) {
      this.lastPruneMs = now;
      if (typeof this.outbox.pruneDelivered === 'function') {
        try {
          const pruned = await this.outbox.pruneDelivered(30);
          if (pruned > 0) {
            logInfo('outbox.pruned_delivered', { pruned });
          }
        } catch (err) {
          logWarn('outbox.prune_failed', { err });
        }
      }
    }
    return processed;
  }

  async processOnce(limit = 10): Promise<number> {
    const events = await this.outbox.claimBatch(limit);
    for (const event of events) {
      if (this.stopping) break;
      await this.dispatchEvent(event);
    }
    return events.length;
  }

  async dispatchEvent(event: OutboxEventRow): Promise<DeliveryResult> {
    let result: DeliveryResult;
    try {
      if (event.event_type === 'email.invite') {
        result = await this.notifications.deliverInviteEmail({
          to: String(event.payload.to ?? ''),
          fullName: String(event.payload.fullName ?? ''),
          role: String(event.payload.role ?? ''),
        });
      } else if (event.event_type === 'slack.alert') {
        result = await this.notifications.deliverSlackAlert(String(event.payload.text ?? ''));
      } else {
        result = { outcome: 'permanent', error: `Unsupported event type: ${String(event.event_type)}` };
      }
    } catch (err) {
      result = {
        outcome: 'retryable',
        error: err instanceof Error ? err.message : String(err),
      };
    }

    if (result.outcome === 'delivered') {
      await this.outbox.markDelivered(event.id);
      return result;
    }

    if (result.outcome === 'unconfigured') {
      await this.outbox.markDelivered(event.id, 'skipped_unconfigured');
      return result;
    }

    const nextAttempts = Math.min(event.max_attempts, event.attempt_count + 1);
    const errorMsg = result.error ?? `Delivery ${result.outcome}`;

    if (result.outcome === 'permanent' || nextAttempts >= event.max_attempts) {
      await this.outbox.markDeadLetter(event.id, nextAttempts, errorMsg);
      logWarn('outbox.dead_letter', {
        eventId: event.id,
        eventType: event.event_type,
        attempts: nextAttempts,
        error: errorMsg,
        requestId: event.request_id,
      });
      return result;
    }

    await this.outbox.scheduleRetry(event.id, nextAttempts, errorMsg);
    return result;
  }
}
