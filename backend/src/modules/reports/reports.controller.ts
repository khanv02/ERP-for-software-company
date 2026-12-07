import { Controller, Get, Inject, Query } from '@nestjs/common';
import { reportQuerySchema, type ReportQuery } from '@erp/shared';
import type { AuthUser } from '../../common/auth.types.js';
import { CurrentUser, Roles } from '../../common/decorators.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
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
}
