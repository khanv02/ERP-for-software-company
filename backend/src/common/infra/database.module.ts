import { Global, Module } from '@nestjs/common';
import { LifecycleService } from '../observability/lifecycle.service.js';
import { AuditService } from './audit.service.js';
import { DatabaseService } from './database.service.js';
import { NotificationService } from './notification.service.js';
import { OutboxWorkerService } from './outbox-worker.service.js';
import { OutboxService } from './outbox.service.js';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [
    DatabaseService,
    RedisService,
    AuditService,
    NotificationService,
    LifecycleService,
    OutboxService,
    OutboxWorkerService,
  ],
  exports: [
    DatabaseService,
    RedisService,
    AuditService,
    NotificationService,
    LifecycleService,
    OutboxService,
    OutboxWorkerService,
  ],
})
export class DatabaseModule {}
