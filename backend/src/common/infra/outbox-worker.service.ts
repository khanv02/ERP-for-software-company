import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import { logError, logInfo, logWarn } from '../observability/logger.js';
import { BullMqService } from '../queue/bullmq.service.js';
import { parsePositiveIntEnv } from './database.service.js';
import { type DeliveryResult, NotificationService } from './notification.service.js';
import { dispatchOutboxEvent } from './outbox-dispatch.js';
import { type OutboxEventRow, OutboxService } from './outbox.service.js';

const PRUNE_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
const NUDGE_DEBOUNCE_MS = 25;

@Injectable()
export class OutboxWorkerService
  implements OnModuleInit, BeforeApplicationShutdown, OnModuleDestroy
{
  private timer: NodeJS.Timeout | null = null;
  private nudgeTimer: NodeJS.Timeout | null = null;
  private stopping = false;
  private activeBatch: Promise<number> | null = null;
  private lastPruneMs = 0;

  constructor(
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Optional() @Inject(BullMqService) private readonly bullmq?: BullMqService,
  ) {}

  onModuleInit(): void {
    if (process.env.OUTBOX_WORKER_ENABLED === 'false') {
      logInfo('outbox.worker_disabled');
      return;
    }

    if (typeof this.outbox.registerNudgeListener === 'function') {
      this.outbox.registerNudgeListener(() => this.nudge());
    }

    const intervalMs = parsePositiveIntEnv(process.env.OUTBOX_POLL_INTERVAL_MS, 3_000, 500);
    this.timer = setInterval(() => {
      this.scheduleTick();
    }, intervalMs);
    this.timer.unref();
    logInfo('outbox.worker_started', {
      intervalMs,
      mode: this.bullmq?.isAvailable() ? 'bullmq_hybrid' : 'pg_direct',
    });
  }

  /**
   * Coalesce post-commit outbox notifications into a single near-instant relay batch (<25ms).
   */
  nudge(): void {
    if (this.stopping || this.nudgeTimer || process.env.OUTBOX_WORKER_ENABLED === 'false') {
      return;
    }
    this.nudgeTimer = setTimeout(() => {
      this.nudgeTimer = null;
      this.scheduleTick();
    }, NUDGE_DEBOUNCE_MS);
    this.nudgeTimer.unref();
  }

  private scheduleTick(): void {
    if (this.stopping || this.activeBatch) return;
    this.activeBatch = this.tick()
      .catch((err) => {
        logError('outbox.poll_failed', { err });
        return 0;
      })
      .finally(() => {
        this.activeBatch = null;
      });
  }

  private async stop(): Promise<void> {
    this.stopping = true;
    this.clearTimers();
    if (this.activeBatch) {
      await this.activeBatch;
    }
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.stop();
  }

  async onModuleDestroy(): Promise<void> {
    // NestJS 12 runs onModuleDestroy before beforeApplicationShutdown; await activeBatch here
    // so DatabaseService.onModuleDestroy() never closes adminPool mid-dispatch.
    await this.stop();
  }

  private clearTimers(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.nudgeTimer) {
      clearTimeout(this.nudgeTimer);
      this.nudgeTimer = null;
    }
  }

  private async tick(): Promise<number> {
    const processed = await this.processOnce();
    const now = Date.now();
    // Only skip PG hourly pruning when BullMQ actually registered the prune-outbox scheduler
    const bullmqHandlesPruning =
      typeof this.bullmq?.hasPruneScheduler === 'function'
        ? this.bullmq.hasPruneScheduler()
        : Boolean(
            this.bullmq?.isAvailable() && process.env.BULLMQ_SCHEDULERS_ENABLED !== 'false',
          );
    if (!this.stopping && !bullmqHandlesPruning && now - this.lastPruneMs >= PRUNE_INTERVAL_MS) {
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
    for (let i = 0; i < events.length; i += 1) {
      if (this.stopping) {
        if (typeof this.outbox.releaseClaimed === 'function') {
          await this.outbox
            .releaseClaimed(events.slice(i).map((e) => e.id))
            .catch((err) => logWarn('outbox.release_claimed_failed', { err }));
        }
        break;
      }
      const event = events[i];
      const queuedInBullMq =
        this.bullmq && (await this.bullmq.enqueueOutboxEvent(event));
      if (queuedInBullMq) {
        continue;
      }
      // V15 graceful degradation: deliver inline via PostgreSQL when Redis/BullMQ is unavailable
      await this.dispatchEvent(event);
    }
    return events.length;
  }

  async dispatchEvent(event: OutboxEventRow): Promise<DeliveryResult> {
    return dispatchOutboxEvent(event, this.outbox, this.notifications);
  }
}
