import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { type Job, type JobsOptions, Queue, Worker } from 'bullmq';
import { DatabaseService, parsePositiveIntEnv } from '../infra/database.service.js';
import { FxService } from '../infra/fx.service.js';
import { NotificationService } from '../infra/notification.service.js';
import { dispatchOutboxEvent } from '../infra/outbox-dispatch.js';
import { type OutboxEventRow, OutboxService } from '../infra/outbox.service.js';
import { RedisService } from '../infra/redis.service.js';
import { logError, logInfo, logWarn } from '../observability/logger.js';
import { parseBullMqConnection, toBullMqQueueConnection } from './bullmq-connection.js';

export const ERP_JOBS_QUEUE = 'erp-jobs';
export const JOB_OUTBOX_DISPATCH = 'outbox.dispatch';
export const JOB_FX_WARM = 'fx.warm-cache';
export const JOB_OVERDUE_AR_DIGEST = 'finance.overdue-ar-digest';
export const JOB_PRUNE_OUTBOX = 'maintenance.prune-outbox';

const FX_WARM_CRON = '*/8 * * * *'; // Refresh before 10m Redis TTL expires without firing at t=0
const RETENTION_DEFAULTS = {
  removeOnComplete: { age: 3_600, count: 200 },
  removeOnFail: { age: 86_400, count: 500 },
} as const;

export interface OverdueArDigestStats {
  count: number;
  totalUsd: number;
  maxDaysOverdue: number;
  topCounterparties: string[];
}

export interface BullMqQueueHealth {
  enabled: boolean;
  waiting?: number;
  active?: number;
  delayed?: number;
  failed?: number;
}

export function getOutboxJobOptions(
  event: Pick<OutboxEventRow, 'id' | 'event_type' | 'attempt_count'>,
): JobsOptions {
  return {
    jobId: `outbox-${event.id}-${event.attempt_count}`,
    priority: event.event_type === 'email.invite' ? 1 : 5,
    attempts: 1, // PostgreSQL outbox owns 5-attempt backoff & dead_letter state
    removeOnComplete: RETENTION_DEFAULTS.removeOnComplete,
    removeOnFail: RETENTION_DEFAULTS.removeOnFail,
  };
}

export function buildOverdueArDigestText(stats: OverdueArDigestStats): string {
  const top =
    stats.topCounterparties.length > 0
      ? ` Top overdue: ${stats.topCounterparties.join(', ')}.`
      : '';
  return `[ERP] Overdue AR Digest: ${stats.count} invoice(s) totaling $${stats.totalUsd.toFixed(2)} (oldest: ${stats.maxDaysOverdue} day(s) overdue).${top}`;
}

@Injectable()
export class BullMqService
  implements OnModuleInit, BeforeApplicationShutdown, OnModuleDestroy
{
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private schedulerInit: Promise<void> | null = null;
  private closing = false;

  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(FxService) private readonly fx: FxService,
  ) {}

  onModuleInit(): void {
    const connection = parseBullMqConnection(process.env.REDIS_URL, process.env.BULLMQ_ENABLED);
    if (!connection) {
      logInfo('bullmq.disabled');
      return;
    }

    const concurrency = parsePositiveIntEnv(process.env.BULLMQ_CONCURRENCY, 5, 1);

    try {
      this.queue = new Queue(ERP_JOBS_QUEUE, {
        connection: toBullMqQueueConnection(connection),
        defaultJobOptions: {
          removeOnComplete: RETENTION_DEFAULTS.removeOnComplete,
          removeOnFail: RETENTION_DEFAULTS.removeOnFail,
        },
      });
      this.queue.on('error', (err) => {
        if (!this.closing) {
          logWarn('bullmq.queue_error', { err });
        }
      });

      this.worker = new Worker(
        ERP_JOBS_QUEUE,
        async (job) => this.processJob(job),
        {
          connection,
          concurrency,
          limiter: { max: 10, duration: 1_000 },
        },
      );
      this.worker.on('error', (err) => {
        if (!this.closing) {
          logWarn('bullmq.worker_error', { err });
        }
      });
      this.worker.on('failed', (job, err) => {
        logWarn('bullmq.job_failed', {
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          err,
        });
      });

      logInfo('bullmq.started', { queue: ERP_JOBS_QUEUE, concurrency });

      if (process.env.BULLMQ_SCHEDULERS_ENABLED !== 'false') {
        this.schedulerInit = this.registerSchedulers().catch((err) => {
          logWarn('bullmq.scheduler_register_failed', { err });
        });
      }
    } catch (err) {
      logWarn('bullmq.init_failed', { err });
      this.queue = null;
      this.worker = null;
    }
  }

  private async registerSchedulers(): Promise<void> {
    if (!this.queue || this.closing) return;

    const overdueCron = process.env.OVERDUE_DIGEST_CRON?.trim() || '0 8 * * *';
    const scheduledOpts = {
      attempts: 3,
      backoff: { type: 'exponential' as const, delay: 5_000 },
      removeOnComplete: RETENTION_DEFAULTS.removeOnComplete,
      removeOnFail: RETENTION_DEFAULTS.removeOnFail,
    };

    await Promise.all([
      this.queue.upsertJobScheduler(
        'fx-warm-cache',
        { pattern: FX_WARM_CRON, tz: 'UTC' },
        { name: JOB_FX_WARM, opts: { ...scheduledOpts, priority: 10 } },
      ),
      this.queue.upsertJobScheduler(
        'overdue-ar-digest',
        { pattern: overdueCron, tz: 'UTC' },
        { name: JOB_OVERDUE_AR_DIGEST, opts: { ...scheduledOpts, priority: 5 } },
      ),
      this.queue.upsertJobScheduler(
        'prune-outbox',
        { pattern: '0 3 * * *', tz: 'UTC' },
        { name: JOB_PRUNE_OUTBOX, opts: { ...scheduledOpts, priority: 15 } },
      ),
    ]);

    logInfo('bullmq.schedulers_registered', { overdueCron, fxCron: FX_WARM_CRON });
  }

  isAvailable(): boolean {
    return Boolean(this.queue && this.worker && !this.closing);
  }

  async enqueueOutboxEvent(event: OutboxEventRow): Promise<boolean> {
    if (!this.queue || this.closing) return false;

    try {
      await this.queue.add(JOB_OUTBOX_DISPATCH, event, getOutboxJobOptions(event));
      return true;
    } catch (err) {
      logWarn('bullmq.enqueue_fallback', { eventId: event.id, err });
      return false;
    }
  }

  private async processJob(job: Job): Promise<unknown> {
    switch (job.name) {
      case JOB_OUTBOX_DISPATCH:
        return dispatchOutboxEvent(job.data as OutboxEventRow, this.outbox, this.notifications);
      case JOB_FX_WARM: {
        const rates = await this.fx.refreshRates();
        return { warmed: Boolean(rates), source: rates?.source ?? null };
      }
      case JOB_OVERDUE_AR_DIGEST:
        return this.runOverdueArDigest();
      case JOB_PRUNE_OUTBOX: {
        const pruned = await this.outbox.pruneDelivered(30);
        if (pruned > 0) {
          logInfo('outbox.pruned_delivered', { pruned });
        }
        return { pruned };
      }
      default:
        logWarn('bullmq.unknown_job', { jobId: job.id, jobName: job.name });
        return null;
    }
  }

  async runOverdueArDigest(
    todayIso = new Date().toISOString().slice(0, 10),
  ): Promise<{ count: number; enqueued: boolean }> {
    const summaryRes = await this.db.adminQuery<{
      cnt: number;
      total_usd: string | number;
      max_days_overdue: number;
      top_counterparties: string[];
    }>(
      `WITH overdue AS (
         SELECT counterparty, total_usd, (CURRENT_DATE - due_date)::int AS days_overdue
         FROM public.invoices
         WHERE direction = 'ar'
           AND status = 'approved'
           AND due_date < CURRENT_DATE
       ),
       top_cp AS (
         SELECT counterparty
         FROM overdue
         GROUP BY counterparty
         ORDER BY sum(total_usd) DESC, counterparty ASC
         LIMIT 3
       )
       SELECT
         (SELECT count(*)::int FROM overdue) AS cnt,
         (SELECT coalesce(sum(total_usd), 0)::numeric(18, 2) FROM overdue) AS total_usd,
         (SELECT coalesce(max(days_overdue), 0)::int FROM overdue) AS max_days_overdue,
         coalesce((SELECT array_agg(counterparty) FROM top_cp), '{}') AS top_counterparties`,
    );

    const row = summaryRes.rows[0];
    const count = Number(row?.cnt ?? 0);
    if (count === 0) {
      return { count: 0, enqueued: false };
    }

    const dedupKey = `idem:digest:ar:${todayIso}`;
    const dedup = await this.redis.setNx(dedupKey, '1', 86_400);
    if (dedup === 'exists') {
      return { count, enqueued: false };
    }

    const text = buildOverdueArDigestText({
      count,
      totalUsd: Number(row?.total_usd ?? 0),
      maxDaysOverdue: Number(row?.max_days_overdue ?? 0),
      topCounterparties: Array.isArray(row?.top_counterparties) ? row.top_counterparties : [],
    });

    try {
      await this.outbox.enqueue('slack.alert', { text });
    } catch (err) {
      if (dedup === 'acquired') {
        await this.redis.del(dedupKey);
      }
      throw err;
    }
    this.outbox.nudge();
    return { count, enqueued: true };
  }

  async getQueueHealth(): Promise<BullMqQueueHealth> {
    if (!this.queue || this.closing) {
      return { enabled: false };
    }
    try {
      const counts = await this.queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
      return {
        enabled: true,
        waiting: counts.waiting ?? 0,
        active: counts.active ?? 0,
        delayed: counts.delayed ?? 0,
        failed: counts.failed ?? 0,
      };
    } catch {
      return { enabled: true };
    }
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.closeResources();
  }

  async onModuleDestroy(): Promise<void> {
    await this.closeResources();
  }

  private async closeResources(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    const schedulerInit = this.schedulerInit;
    const worker = this.worker;
    const queue = this.queue;
    this.schedulerInit = null;
    this.worker = null;
    this.queue = null;

    if (schedulerInit) {
      try {
        await schedulerInit;
      } catch {
        // Already logged inside onModuleInit
      }
    }
    try {
      if (worker) await worker.close();
    } catch (err) {
      logError('bullmq.worker_close_failed', { err });
    }
    try {
      if (queue) await queue.close();
    } catch (err) {
      logError('bullmq.queue_close_failed', { err });
    }
  }
}
