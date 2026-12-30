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
  UseInterceptors,
} from '@nestjs/common';
import {
  createInvoiceSchema,
  createJournalEntrySchema,
  creditNoteSchema,
  cursorQuerySchema,
  idSchema,
  updateInvoiceSchema,
  type CreateInvoiceInput,
  type CreateJournalEntryInput,
  type CreditNoteInput,
  type CursorQuery,
  type UpdateInvoiceInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { CurrentUser, RequirePermission } from '../../common/security/decorators.js';
import { IdempotencyInterceptor } from '../../common/http/idempotency.interceptor.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { TransactionsService } from './transactions.service.js';

@Controller('invoices')
export class InvoicesController {
  constructor(
    @Inject(TransactionsService) private readonly transactions: TransactionsService,
  ) {}

  @Get()
  @RequirePermission('finance:invoices:read')
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.transactions.listInvoices(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('finance:invoices:write')
  @UseInterceptors(IdempotencyInterceptor)
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createInvoiceSchema)) body: CreateInvoiceInput,
  ) {
    return { data: await this.transactions.createInvoice(user, body) };
  }

  @Patch(':id')
  @RequirePermission('finance:invoices:write')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateInvoiceSchema)) body: UpdateInvoiceInput,
  ) {
    return { data: await this.transactions.updateInvoice(user, id, body) };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('finance:invoices:approve')
  @UseInterceptors(IdempotencyInterceptor)
  async approve(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.transactions.approveInvoice(user, id) };
  }

  @Post(':id/pay')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('finance:invoices:approve')
  @UseInterceptors(IdempotencyInterceptor)
  async pay(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return { data: await this.transactions.payInvoice(user, id) };
  }

  @Post(':id/credit-note')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('finance:invoices:approve')
  @UseInterceptors(IdempotencyInterceptor)
  async creditNote(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(creditNoteSchema)) body: CreditNoteInput,
  ) {
    return { data: await this.transactions.reverseInvoice(user, id, body) };
  }
}

@Controller('journal-entries')
export class JournalEntriesController {
  constructor(
    @Inject(TransactionsService) private readonly transactions: TransactionsService,
  ) {}

  @Get()
  @RequirePermission('finance:journals:read')
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ) {
    return this.transactions.listJournalEntries(user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('finance:journals:write')
  @UseInterceptors(IdempotencyInterceptor)
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createJournalEntrySchema)) body: CreateJournalEntryInput,
  ) {
    return { data: await this.transactions.createJournalEntry(user, body) };
  }
}
