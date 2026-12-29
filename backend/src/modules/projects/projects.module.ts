import { Module } from '@nestjs/common';
import {
  ProjectsController,
  TasksController,
  TimesheetsController,
} from './projects.controller.js';
import { ProjectsService } from './projects.service.js';

@Module({
  controllers: [ProjectsController, TimesheetsController, TasksController],
  providers: [ProjectsService],
})
export class ProjectsModule {}
