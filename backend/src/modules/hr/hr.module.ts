import { Module } from '@nestjs/common';
import { LeaveRequestsController, PayrollPeriodsController } from './hr.controller.js';
import { HrService } from './hr.service.js';

@Module({
  controllers: [LeaveRequestsController, PayrollPeriodsController],
  providers: [HrService],
})
export class HrModule {}
