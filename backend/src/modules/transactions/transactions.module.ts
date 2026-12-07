import { Module } from '@nestjs/common';
import { InvoicesController, JournalEntriesController } from './transactions.controller.js';
import { TransactionsService } from './transactions.service.js';

@Module({
  controllers: [InvoicesController, JournalEntriesController],
  providers: [TransactionsService],
})
export class TransactionsModule {}
