import { Module } from '@nestjs/common';
import { ProjectsController, TimesheetsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';

@Module({
  controllers: [ProjectsController, TimesheetsController],
  providers: [ProjectsService],
})
export class ProjectsModule {}
