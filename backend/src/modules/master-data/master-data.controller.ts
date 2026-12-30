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
  Query,
} from '@nestjs/common';
import {
  createAccountSchema,
  createDepartmentSchema,
  cursorQuerySchema,
  idSchema,
  updateAccountSchema,
  updateDepartmentSchema,
  type CreateAccountInput,
  type CreateDepartmentInput,
  type CursorQuery,
  type UpdateAccountInput,
  type UpdateDepartmentInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { CurrentUser, RequirePermission } from '../../common/security/decorators.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { MasterDataService } from './master-data.service.js';

@Controller('departments')
export class DepartmentsController {
  constructor(@Inject(MasterDataService) private readonly masterData: MasterDataService) {}

  @Get()
  @RequirePermission('master_data:departments:read')
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.masterData.listDepartments(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('master_data:departments:write')
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createDepartmentSchema)) body: CreateDepartmentInput,
  ) {
    return { data: await this.masterData.createDepartment(user, body) };
  }

  @Patch(':id')
  @RequirePermission('master_data:departments:write')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateDepartmentSchema)) body: UpdateDepartmentInput,
  ) {
    return { data: await this.masterData.updateDepartment(user, id, body) };
  }
}

@Controller('accounts')
export class AccountsController {
  constructor(@Inject(MasterDataService) private readonly masterData: MasterDataService) {}

  @Get()
  @RequirePermission('master_data:accounts:read')
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.masterData.listAccounts(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('master_data:accounts:write')
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createAccountSchema)) body: CreateAccountInput,
  ) {
    return { data: await this.masterData.createAccount(user, body) };
  }

  @Patch(':id')
  @RequirePermission('master_data:accounts:write')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateAccountSchema)) body: UpdateAccountInput,
  ) {
    return { data: await this.masterData.updateAccount(user, id, body) };
  }
}
