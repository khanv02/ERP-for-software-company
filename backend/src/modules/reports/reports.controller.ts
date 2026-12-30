import { Controller, Get, Inject, Query } from '@nestjs/common';
import { reportQuerySchema, type ReportQuery } from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { CurrentUser, Roles } from '../../common/security/decorators.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { ReportsService } from './reports.service.js';

@Controller()
@Roles('admin', 'finance', 'hr', 'pm')
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reportsService: ReportsService) {}

  @Get('dashboard')
  async dashboard(@CurrentUser() user: AuthUser) {
    return { data: await this.reportsService.getDashboard(user) };
  }

  @Get('reports')
  async reports(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery,
  ) {
    return { data: await this.reportsService.getReports(user, query.kind) };
  }

  @Get('reports/aging')
  @Roles('admin', 'finance')
  async aging(@CurrentUser() user: AuthUser) {
    return { data: await this.reportsService.getAgingReport(user) };
  }

  @Get('reports/utilization')
  @Roles('admin', 'hr', 'pm')
  async utilization(@CurrentUser() user: AuthUser) {
    return { data: await this.reportsService.getUtilizationReport(user) };
  }

  @Get('reports/project-profitability')
  @Roles('admin', 'finance', 'pm')
  async projectProfitability(@CurrentUser() user: AuthUser) {
    return { data: await this.reportsService.getProjectProfitability(user) };
  }

  @Get('notifications/summary')
  @Roles('admin', 'hr', 'finance', 'pm', 'employee')
  async notificationSummary(@CurrentUser() user: AuthUser) {
    return { data: await this.reportsService.getNotificationSummary(user) };
  }
}
