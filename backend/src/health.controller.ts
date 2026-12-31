import { Controller, Get, HttpStatus, Inject, Optional, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { DatabaseService } from './common/infra/database.service.js';
import { OutboxService } from './common/infra/outbox.service.js';
import { RedisService } from './common/infra/redis.service.js';
import { LifecycleService } from './common/observability/lifecycle.service.js';
import { BullMqService } from './common/queue/bullmq.service.js';
import { Public } from './common/security/decorators.js';

@SkipThrottle()
@Controller()
export class HealthController {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Optional() @Inject(LifecycleService) private readonly lifecycle?: LifecycleService,
    @Optional() @Inject(OutboxService) private readonly outbox?: OutboxService,
    @Optional() @Inject(BullMqService) private readonly bullmq?: BullMqService,
  ) {}

  @Public()
  @Get()
  root() {
    return {
      status: 'ok',
      service: 'erp-backend',
      health: '/health',
      live: '/health/live',
      ready: '/health/ready',
      docs: '/api/docs',
      apiBase: '/api/v1',
    };
  }

  @Public()
  @Get('health/live')
  live() {
    return {
      status: 'alive',
      service: 'erp-backend',
      uptimeSec: this.lifecycle ? this.lifecycle.getUptimeSec() : Math.floor(process.uptime()),
    };
  }

  @Public()
  @Get('health/ready')
  async ready(@Res({ passthrough: true }) res?: Response) {
    return this.buildReadinessResponse(res);
  }

  @Public()
  @Get('health')
  async health(@Res({ passthrough: true }) res?: Response) {
    return this.buildReadinessResponse(res);
  }

  protected async buildReadinessResponse(res?: Response) {
    const draining = this.lifecycle?.isDraining() ?? false;
    const state = this.lifecycle?.getState() ?? 'ready';
    const eventLoopLagMs = this.lifecycle?.getEventLoopLagMs() ?? 0;

    let postgres: 'up' | 'down' = 'up';
    if (!draining) {
      try {
        await this.db.adminQuery('SELECT 1');
      } catch {
        postgres = 'down';
      }
    } else {
      postgres = 'down';
    }

    const redis = draining ? 'down' : await this.redis.ping();
    const isReady = !draining && postgres === 'up';
    const status = draining
      ? 'draining'
      : postgres !== 'up'
        ? 'unhealthy'
        : redis === 'down'
          ? 'degraded'
          : 'ok';

    if (!isReady && res) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    const isProd = process.env.NODE_ENV === 'production';
    const [outboxStats, bullmqStats] =
      !isProd && isReady
        ? await Promise.all([
            this.outbox ? this.outbox.getQueueStats() : Promise.resolve(undefined),
            this.bullmq && redis === 'up'
              ? this.bullmq.getQueueHealth()
              : Promise.resolve(undefined),
          ])
        : [undefined, undefined];

    return {
      status,
      state,
      service: 'erp-backend',
      checks: {
        postgres,
        redis,
      },
      ...(!isProd && typeof this.db.getPoolStats === 'function'
        ? { pool: this.db.getPoolStats() }
        : {}),
      ...(outboxStats ? { outbox: outboxStats } : {}),
      ...(bullmqStats ? { bullmq: bullmqStats } : {}),
      ...(!isProd ? { eventLoopLagMs } : {}),
    };
  }
}
