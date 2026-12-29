import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { AppThrottlerGuard } from './common/app-throttler.guard.js';
import { DatabaseModule } from './common/database.module.js';
import { JwtAuthGuard } from './common/jwt-auth.guard.js';
import { RedisThrottlerStorage } from './common/redis-throttler.storage.js';
import { RedisService } from './common/redis.service.js';
import { RolesGuard } from './common/roles.guard.js';
import { FxController } from './fx.controller.js';
import { HealthController } from './health.controller.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { HrModule } from './modules/hr/hr.module.js';
import { MasterDataModule } from './modules/master-data/master-data.module.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SearchModule } from './modules/search/search.module.js';
import { TransactionsModule } from './modules/transactions/transactions.module.js';

@Module({
  imports: [
    DatabaseModule,
    ThrottlerModule.forRootAsync({
      inject: [RedisService],
      useFactory: (redis: RedisService) => ({
        throttlers: [{ ttl: 60_000, limit: 120 }],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
    AuthModule,
    AdminModule,
    MasterDataModule,
    ProjectsModule,
    HrModule,
    TransactionsModule,
    ReportsModule,
    SearchModule,
  ],
  controllers: [HealthController, FxController],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
