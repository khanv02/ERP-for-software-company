import { Module } from '@nestjs/common';
import {
  ProjectsController,
  TasksController,
  TimesheetsController,
} from './projects.controller.js';
import { ProjectsService } from './projects.service.js';
import { ProjectTasksService } from './project-tasks.service.js';
import { TimesheetsService } from './timesheets.service.js';

@Module({
  controllers: [ProjectsController, TimesheetsController, TasksController],
  providers: [ProjectsService, TimesheetsService, ProjectTasksService],
})
export class ProjectsModule {}
