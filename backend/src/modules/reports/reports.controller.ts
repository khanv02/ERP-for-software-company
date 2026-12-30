import { Controller, Get, Inject, Query } from '@nestjs/common';
import { reportQuerySchema, type ReportQuery } from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { CurrentUser, RequirePermission } from '../../common/security/decorators.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { ReportsService } from './reports.service.js';

@Controller()
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reportsService: ReportsService) {}

  @Get('dashboard')
  @RequirePermission('reports:dashboard')
  async dashboard(@CurrentUser() user: AuthUser) {
    return { data: await this.reportsService.getDashboard(user) };
  }

  @Get('reports')
  @RequirePermission('reports:finance', 'reports:hr', 'reports:projects')
  async reports(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery,
  ) {
    return { data: await this.reportsService.getReports(user, query.kind) };
  }

  @Get('reports/aging')
  @RequirePermission('reports:finance')
  async aging(@CurrentUser() user: AuthUser) {
    return { data: await this.reportsService.getAgingReport(user) };
  }

  @Get('reports/utilization')
  @RequirePermission('reports:hr', 'reports:projects')
  async utilization(@CurrentUser() user: AuthUser) {
    return { data: await this.reportsService.getUtilizationReport(user) };
  }

  @Get('reports/project-profitability')
  @RequirePermission('reports:projects', 'reports:finance')
  async projectProfitability(@CurrentUser() user: AuthUser) {
    return { data: await this.reportsService.getProjectProfitability(user) };
  }

  @Get('notifications/summary')
  async notificationSummary(@CurrentUser() user: AuthUser) {
    return { data: await this.reportsService.getNotificationSummary(user) };
  }
}
