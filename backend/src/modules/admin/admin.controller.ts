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
  Put,
  Query,
} from '@nestjs/common';
import {
  auditLogQuerySchema,
  companySettingsSchema,
  createRoleSchema,
  cursorQuerySchema,
  idSchema,
  inviteUserSchema,
  roleSchema,
  updateRoleSchema,
  updateUserSchema,
  type AuditLogQuery,
  type CompanySettings,
  type CreateRoleInput,
  type CursorQuery,
  type InviteUserInput,
  type UpdateRoleInput,
  type UpdateUserInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { AllowInvited, CurrentUser, RequirePermission } from '../../common/security/decorators.js';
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
  @RequirePermission('hr:directory:read', 'hr:profiles:read', 'admin:users')
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.adminService.listUsers(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('admin:users')
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(inviteUserSchema)) body: InviteUserInput,
  ) {
    const { user: created, temporaryPassword } = await this.adminService.inviteUserWithMeta(
      user,
      body,
    );
    return {
      data: created,
      ...(temporaryPassword ? { meta: { temporaryPassword } } : {}),
    };
  }

  @Patch(':id')
  @RequirePermission('admin:users')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUserInput,
  ) {
    return { data: await this.adminService.updateUser(user, id, body) };
  }
}

@Controller('roles')
export class RolesController {
  constructor(@Inject(AdminService) private readonly adminService: AdminService) {}

  @Get()
  @RequirePermission('admin:roles', 'admin:users')
  async list() {
    return { data: await this.adminService.listRoles() };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('admin:roles')
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createRoleSchema)) body: CreateRoleInput,
  ) {
    return { data: await this.adminService.createRole(user, body) };
  }

  @Patch(':slug')
  @RequirePermission('admin:roles')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('slug', new ZodValidationPipe(roleSchema)) slug: string,
    @Body(new ZodValidationPipe(updateRoleSchema)) body: UpdateRoleInput,
  ) {
    return { data: await this.adminService.updateRole(user, slug, body) };
  }

  @Delete(':slug')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('admin:roles')
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('slug', new ZodValidationPipe(roleSchema)) slug: string,
  ) {
    return { data: await this.adminService.deleteRole(user, slug) };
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
  @RequirePermission('admin:settings')
  async replace(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(companySettingsSchema)) body: CompanySettings,
  ) {
    return { data: await this.adminService.replaceCompanySettings(user, body) };
  }
}

@Controller('audit-logs')
@RequirePermission('admin:audit_logs')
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
