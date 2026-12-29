import { Module } from '@nestjs/common';
import {
  AuditLogsController,
  CompanySettingsController,
  MeController,
  UsersController,
} from './admin.controller.js';
import { AdminService } from './admin.service.js';

@Module({
  controllers: [MeController, UsersController, CompanySettingsController, AuditLogsController],
  providers: [AdminService],
})
export class AdminModule {}
