import { Module } from '@nestjs/common';
import { MeController, UsersController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

@Module({
  controllers: [MeController, UsersController],
  providers: [AdminService],
})
export class AdminModule {}
