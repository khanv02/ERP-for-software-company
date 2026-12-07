import { Module } from '@nestjs/common';
import { AccountsController, DepartmentsController } from './master-data.controller.js';
import { MasterDataService } from './master-data.service.js';

@Module({
  controllers: [DepartmentsController, AccountsController],
  providers: [MasterDataService],
})
export class MasterDataModule {}
