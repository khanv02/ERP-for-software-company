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
  createInvoiceSchema,
  createJournalEntrySchema,
  cursorQuerySchema,
  idSchema,
  updateInvoiceSchema,
  type CreateInvoiceInput,
  type CreateJournalEntryInput,
  type CursorQuery,
  type UpdateInvoiceInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/auth.types.js';
import { CurrentUser, Roles } from '../../common/decorators.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { TransactionsService } from './transactions.service.js';

@Controller('invoices')
@Roles('admin', 'finance')
export class InvoicesController {
  constructor(
    @Inject(TransactionsService) private readonly transactions: TransactionsService,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.transactions.listInvoices(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createInvoiceSchema)) body: CreateInvoiceInput,
  ) {
    return { data: await this.transactions.createInvoice(user, body) };
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateInvoiceSchema)) body: UpdateInvoiceInput,
  ) {
    return { data: await this.transactions.updateInvoice(user, id, body) };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  async approve(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.transactions.approveInvoice(user, id) };
  }
}

@Controller('journal-entries')
@Roles('admin', 'finance')
export class JournalEntriesController {
  constructor(
    @Inject(TransactionsService) private readonly transactions: TransactionsService,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.transactions.listJournalEntries(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createJournalEntrySchema)) body: CreateJournalEntryInput,
  ) {
    return { data: await this.transactions.createJournalEntry(user, body) };
  }
}
