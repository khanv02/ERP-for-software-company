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
  createProjectSchema,
  createProjectTaskSchema,
  createTimesheetSchema,
  cursorQuerySchema,
  generateProjectInvoiceSchema,
  idSchema,
  rejectSchema,
  taskQuerySchema,
  updateProjectSchema,
  updateProjectTaskSchema,
  updateTimesheetSchema,
  type CreateProjectInput,
  type CreateProjectTaskInput,
  type CreateTimesheetInput,
  type CursorQuery,
  type GenerateProjectInvoiceInput,
  type RejectInput,
  type TaskQuery,
  type UpdateProjectInput,
  type UpdateProjectTaskInput,
  type UpdateTimesheetInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { CurrentUser, RequirePermission } from '../../common/security/decorators.js';
import { IdempotencyInterceptor } from '../../common/http/idempotency.interceptor.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { ProjectsService } from './projects.service.js';
import { ProjectTasksService } from './project-tasks.service.js';
import { TimesheetsService } from './timesheets.service.js';

@Controller('projects')
export class ProjectsController {
  constructor(
    @Inject(ProjectsService) private readonly projectsService: ProjectsService,
    @Inject(TimesheetsService) private readonly timesheetsService: TimesheetsService,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.projectsService.listProjects(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('projects:manage_all', 'projects:manage_own')
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createProjectSchema)) body: CreateProjectInput,
  ) {
    return { data: await this.projectsService.createProject(user, body) };
  }

  @Patch(':id')
  @RequirePermission('projects:manage_all', 'projects:manage_own')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateProjectSchema)) body: UpdateProjectInput,
  ) {
    return { data: await this.projectsService.updateProject(user, id, body) };
  }

  @Post(':id/generate-invoice')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('projects:bill')
  @UseInterceptors(IdempotencyInterceptor)
  async generateInvoice(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(generateProjectInvoiceSchema))
    body: GenerateProjectInvoiceInput,
  ) {
    return { data: await this.timesheetsService.generateProjectInvoice(user, id, body) };
  }
}

@Controller('timesheets')
export class TimesheetsController {
  constructor(@Inject(TimesheetsService) private readonly timesheetsService: TimesheetsService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.timesheetsService.listTimesheets(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createTimesheetSchema)) body: CreateTimesheetInput,
  ) {
    return { data: await this.timesheetsService.createTimesheet(user, body) };
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateTimesheetSchema)) body: UpdateTimesheetInput,
  ) {
    return { data: await this.timesheetsService.updateTimesheet(user, id, body) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.timesheetsService.deleteTimesheet(user, id) };
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  async submit(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.timesheetsService.submitTimesheet(user, id) };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('projects:manage_all', 'projects:manage_own')
  async approve(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.timesheetsService.decideTimesheet(user, id, 'approved') };
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('projects:manage_all', 'projects:manage_own')
  async reject(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(rejectSchema)) body: RejectInput,
  ) {
    return { data: await this.timesheetsService.decideTimesheet(user, id, 'rejected', body) };
  }
}

@Controller('tasks')
export class TasksController {
  constructor(@Inject(ProjectTasksService) private readonly tasksService: ProjectTasksService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(taskQuerySchema)) query: TaskQuery,
  ) {
    return this.tasksService.listTasks(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('projects:manage_all', 'projects:manage_own')
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createProjectTaskSchema)) body: CreateProjectTaskInput,
  ) {
    return { data: await this.tasksService.createTask(user, body) };
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateProjectTaskSchema)) body: UpdateProjectTaskInput,
  ) {
    return { data: await this.tasksService.updateTask(user, id, body) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('projects:manage_all', 'projects:manage_own')
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.tasksService.deleteTask(user, id) };
  }
}
