import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  createLeaveRequestSchema,
  createPayrollPeriodSchema,
  cursorQuerySchema,
  idSchema,
  rejectSchema,
  updateLeaveRequestSchema,
  type CreateLeaveRequestInput,
  type CreatePayrollPeriodInput,
  type CursorQuery,
  type RejectInput,
  type UpdateLeaveRequestInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { CurrentUser, RequirePermission } from '../../common/security/decorators.js';
import { IdempotencyInterceptor } from '../../common/http/idempotency.interceptor.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { HrService } from './hr.service.js';

@Controller('leave-requests')
export class LeaveRequestsController {
  constructor(@Inject(HrService) private readonly hrService: HrService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.hrService.listLeaveRequests(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createLeaveRequestSchema)) body: CreateLeaveRequestInput,
  ) {
    return { data: await this.hrService.createLeaveRequest(user, body) };
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateLeaveRequestSchema)) body: UpdateLeaveRequestInput,
  ) {
    return { data: await this.hrService.updateLeaveRequest(user, id, body) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.hrService.deleteLeaveRequest(user, id) };
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  async submit(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.hrService.submitLeaveRequest(user, id) };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('hr:leaves:approve')
  async approve(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.hrService.approveLeaveRequest(user, id) };
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('hr:leaves:approve')
  async reject(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(rejectSchema)) body: RejectInput,
  ) {
    return { data: await this.hrService.rejectLeaveRequest(user, id, body) };
  }
}

@Controller('payroll-periods')
export class PayrollPeriodsController {
  constructor(@Inject(HrService) private readonly hrService: HrService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.hrService.listPayrollPeriods(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('hr:payroll:manage')
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createPayrollPeriodSchema)) body: CreatePayrollPeriodInput,
  ) {
    return { data: await this.hrService.createPayrollPeriod(user, body) };
  }

  @Post(':id/lock')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('hr:payroll:manage')
  @UseInterceptors(IdempotencyInterceptor)
  async lock(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.hrService.lockPayrollPeriod(user, id) };
  }
}
