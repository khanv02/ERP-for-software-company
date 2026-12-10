import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  createInvoiceSchema,
  type CreateInvoiceInput,
  type CreateJournalEntryInput,
  type CursorQuery,
  type Invoice,
  type JournalEntry,
  type Paginated,
  type UpdateInvoiceInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/auth.types.js';
import { paginateTable } from '../../common/cursor.js';
import {
  AppException,
  assertNonEmptyPatch,
  throwIfSupabaseError,
  throwStatusTransitionError,
} from '../../common/errors.js';
import { SupabaseService } from '../../common/supabase.service.js';

interface InvoiceRow {
  id: string;
  invoice_no: string;
  direction: Invoice['direction'];
  project_id: string | null;
  offset_account_id: string;
  counterparty: string;
  issue_date: string;
  due_date: string;
  total_usd: number;
  status: Invoice['status'];
  journal_entry_id: string | null;
  created_at: string;
}

interface JournalLineRow {
  account_id: string;
  debit_usd: number;
  credit_usd: number;
}

interface JournalEntryRow {
  id: string;
  reference_no: string;
  entry_date: string;
  description: string;
  source_type: JournalEntry['sourceType'];
  source_id: string | null;
  status: JournalEntry['status'];
  created_at: string;
  journal_lines?: JournalLineRow[] | null;
}

const INVOICE_SELECT =
  'id, invoice_no, direction, project_id, offset_account_id, counterparty, issue_date, due_date, total_usd, status, journal_entry_id, created_at';

const JOURNAL_SELECT =
  'id, reference_no, entry_date, description, source_type, source_id, status, created_at, journal_lines(account_id, debit_usd, credit_usd)';

function toInvoice(row: InvoiceRow): Invoice {
  return {
    id: row.id,
    invoiceNo: row.invoice_no,
    direction: row.direction,
    projectId: row.project_id,
    offsetAccountId: row.offset_account_id,
    counterparty: row.counterparty,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    totalUsd: Number(row.total_usd),
    status: row.status,
    journalEntryId: row.journal_entry_id,
    createdAt: row.created_at,
  };
}

function toJournalEntry(row: JournalEntryRow): JournalEntry {
  return {
    id: row.id,
    referenceNo: row.reference_no,
    entryDate: row.entry_date,
    description: row.description,
    sourceType: row.source_type,
    sourceId: row.source_id,
    status: row.status,
    lines: (row.journal_lines ?? []).map((l) => ({
      accountId: l.account_id,
      debitUsd: Number(l.debit_usd),
      creditUsd: Number(l.credit_usd),
    })),
    createdAt: row.created_at,
  };
}

@Injectable()
export class TransactionsService {
  constructor(@Inject(SupabaseService) private readonly supabase: SupabaseService) {}

  async listInvoices(user: AuthUser, query: CursorQuery): Promise<Paginated<Invoice>> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { items, meta } = await paginateTable<InvoiceRow>(client, 'invoices', INVOICE_SELECT, query);
    return { data: items.map(toInvoice), meta };
  }

  async createInvoice(user: AuthUser, input: CreateInvoiceInput): Promise<Invoice> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('invoices')
      .insert({
        invoice_no: input.invoiceNo,
        direction: input.direction,
        project_id: input.projectId,
        offset_account_id: input.offsetAccountId,
        counterparty: input.counterparty,
        issue_date: input.issueDate,
        due_date: input.dueDate,
        total_usd: input.totalUsd,
        status: 'submitted',
        created_by: user.id,
      })
      .select(INVOICE_SELECT)
      .single();

    throwIfSupabaseError(error);
    return toInvoice(data as InvoiceRow);
  }

  async updateInvoice(
    user: AuthUser,
    id: string,
    input: UpdateInvoiceInput,
  ): Promise<Invoice> {
    assertNonEmptyPatch(input as Record<string, unknown>);

    const client = this.supabase.createUserClient(user.accessToken);
    const { data: existing, error: fetchError } = await client
      .from('invoices')
      .select(INVOICE_SELECT)
      .eq('id', id)
      .maybeSingle();

    throwIfSupabaseError(fetchError);
    if (!existing) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Invoice not found');
    }

    const row = existing as InvoiceRow;
    if (row.status === 'locked') {
      throw new AppException(HttpStatus.CONFLICT, 'LOCKED_RECORD', 'Locked invoice cannot be modified');
    }
    if (row.status !== 'draft' && row.status !== 'submitted') {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INVALID_STATUS',
        'Only draft or submitted invoices can be edited',
      );
    }

    const merged = createInvoiceSchema.safeParse({
      invoiceNo: input.invoiceNo ?? row.invoice_no,
      direction: input.direction ?? row.direction,
      projectId: input.projectId !== undefined ? input.projectId : row.project_id,
      offsetAccountId: input.offsetAccountId ?? row.offset_account_id,
      counterparty: input.counterparty ?? row.counterparty,
      issueDate: input.issueDate ?? row.issue_date,
      dueDate: input.dueDate ?? row.due_date,
      totalUsd: input.totalUsd ?? Number(row.total_usd),
    });

    if (!merged.success) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Validation failed',
        merged.error.flatten(),
      );
    }

    const { data, error } = await client
      .from('invoices')
      .update({
        invoice_no: merged.data.invoiceNo,
        direction: merged.data.direction,
        project_id: merged.data.projectId,
        offset_account_id: merged.data.offsetAccountId,
        counterparty: merged.data.counterparty,
        issue_date: merged.data.issueDate,
        due_date: merged.data.dueDate,
        total_usd: merged.data.totalUsd,
      })
      .eq('id', id)
      .in('status', ['draft', 'submitted'])
      .select(INVOICE_SELECT)
      .maybeSingle();

    throwIfSupabaseError(error);
    if (!data) {
      await throwStatusTransitionError(client, 'invoices', 'Invoice', id, 'draft or submitted');
    }
    return toInvoice(data as InvoiceRow);
  }

  async approveInvoice(user: AuthUser, id: string): Promise<Invoice> {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin.rpc('rpc_approve_invoice', {
      p_invoice_id: id,
      p_actor_id: user.id,
    });
    throwIfSupabaseError(error);
    return toInvoice(data as InvoiceRow);
  }

  async listJournalEntries(user: AuthUser, query: CursorQuery): Promise<Paginated<JournalEntry>> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { items, meta } = await paginateTable<JournalEntryRow>(
      client,
      'journal_entries',
      JOURNAL_SELECT,
      query,
    );
    return { data: items.map(toJournalEntry), meta };
  }

  async createJournalEntry(user: AuthUser, input: CreateJournalEntryInput): Promise<JournalEntry> {
    const referenceNo = `JE-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;
    const admin = this.supabase.getAdminClient();

    const { data: entryId, error: rpcError } = await admin.rpc('rpc_create_journal_entry', {
      p_reference_no: referenceNo,
      p_entry_date: input.entryDate,
      p_description: input.description,
      p_created_by: user.id,
      p_lines: input.lines,
    });
    throwIfSupabaseError(rpcError);

    const { data, error } = await admin
      .from('journal_entries')
      .select(JOURNAL_SELECT)
      .eq('id', entryId)
      .single();
    throwIfSupabaseError(error);

    return toJournalEntry(data as JournalEntryRow);
  }
}
