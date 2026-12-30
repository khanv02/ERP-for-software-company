import { Module } from '@nestjs/common';
import {
  AuditLogsController,
  CompanySettingsController,
  MeController,
  RolesController,
  UsersController,
} from './admin.controller.js';
import { AdminService } from './admin.service.js';

@Module({
  controllers: [
    MeController,
    UsersController,
    RolesController,
    CompanySettingsController,
    AuditLogsController,
  ],
  providers: [AdminService],
})
export class AdminModule {}
