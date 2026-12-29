import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  auditLogQuerySchema,
  companySettingsSchema,
  cursorQuerySchema,
  idSchema,
  inviteUserSchema,
  updateUserSchema,
  type AuditLogQuery,
  type CompanySettings,
  type CursorQuery,
  type InviteUserInput,
  type UpdateUserInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { AllowInvited, CurrentUser, Roles } from '../../common/security/decorators.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { AdminService } from './admin.service.js';

@Controller('me')
export class MeController {
  constructor(@Inject(AdminService) private readonly adminService: AdminService) {}

  @AllowInvited()
  @Get()
  async getMe(@CurrentUser() user: AuthUser) {
    return { data: await this.adminService.getMe(user) };
  }
}

@Controller('users')
export class UsersController {
  constructor(@Inject(AdminService) private readonly adminService: AdminService) {}

  @Get()
  @Roles('admin', 'hr', 'pm')
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.adminService.listUsers(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles('admin')
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(inviteUserSchema)) body: InviteUserInput,
  ) {
    return { data: await this.adminService.inviteUser(user, body) };
  }

  @Patch(':id')
  @Roles('admin')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUserInput,
  ) {
    return { data: await this.adminService.updateUser(user, id, body) };
  }
}

@Controller('company-settings')
export class CompanySettingsController {
  constructor(@Inject(AdminService) private readonly adminService: AdminService) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    return { data: await this.adminService.getCompanySettings(user) };
  }

  @Put()
  @Roles('admin')
  async replace(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(companySettingsSchema)) body: CompanySettings,
  ) {
    return { data: await this.adminService.replaceCompanySettings(user, body) };
  }
}

@Controller('audit-logs')
@Roles('admin')
export class AuditLogsController {
  constructor(@Inject(AdminService) private readonly adminService: AdminService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(auditLogQuerySchema)) query: AuditLogQuery,
  ) {
    return this.adminService.listAuditLogs(user, query);
  }
}
