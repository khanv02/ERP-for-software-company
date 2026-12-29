import { Controller, Get, Inject } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { DatabaseService } from './common/infra/database.service.js';
import { Public } from './common/security/decorators.js';
import { RedisService } from './common/infra/redis.service.js';

@SkipThrottle()
@Controller()
export class HealthController {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  root() {
    return {
      status: 'ok',
      service: 'erp-backend',
      health: '/health',
      docs: '/api/docs',
      apiBase: '/api/v1',
    };
  }

  @Public()
  @Get('health')
  async health() {
    let postgres: 'up' | 'down' = 'up';
    try {
      await this.db.adminQuery('SELECT 1');
    } catch {
      postgres = 'down';
    }

    const redis = await this.redis.ping();

    return {
      status: postgres === 'up' ? 'ok' : 'degraded',
      service: 'erp-backend',
      checks: {
        postgres,
        redis,
      },
    };
  }
}
