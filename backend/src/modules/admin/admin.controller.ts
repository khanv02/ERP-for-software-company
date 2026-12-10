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
  companySettingsSchema,
  cursorQuerySchema,
  idSchema,
  inviteUserSchema,
  updateUserSchema,
  type CompanySettings,
  type CursorQuery,
  type InviteUserInput,
  type UpdateUserInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/auth.types.js';
import { CurrentUser, Roles } from '../../common/decorators.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AdminService } from './admin.service.js';

@Controller('me')
export class MeController {
  constructor(@Inject(AdminService) private readonly adminService: AdminService) {}

  @Get()
  async getMe(@CurrentUser() user: AuthUser) {
    return { data: await this.adminService.getMe(user) };
  }

  @Post('activate')
  @HttpCode(HttpStatus.OK)
  async activate(@CurrentUser() user: AuthUser) {
    return { data: await this.adminService.activateMe(user) };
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
    @Body(new ZodValidationPipe(inviteUserSchema)) body: InviteUserInput,
  ) {
    return { data: await this.adminService.inviteUser(body) };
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
