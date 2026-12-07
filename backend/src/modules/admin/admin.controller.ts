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
  cursorQuerySchema,
  idSchema,
  inviteUserSchema,
  updateUserSchema,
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
}

@Controller('users')
@Roles('admin')
export class UsersController {
  constructor(@Inject(AdminService) private readonly adminService: AdminService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.adminService.listUsers(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async invite(
    @Body(new ZodValidationPipe(inviteUserSchema)) body: InviteUserInput,
  ) {
    return { data: await this.adminService.inviteUser(body) };
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUserInput,
  ) {
    return { data: await this.adminService.updateUser(user, id, body) };
  }
}
