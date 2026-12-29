import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';
import { DatabaseService } from './database.service.js';
import { NotificationService } from './notification.service.js';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [DatabaseService, RedisService, AuditService, NotificationService],
  exports: [DatabaseService, RedisService, AuditService, NotificationService],
})
export class DatabaseModule {}
