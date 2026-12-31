import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import {
  createInvoiceSchema,
  type Account,
  type CreateInvoiceInput,
  type CreateJournalEntryInput,
  type CreditNoteInput,
  type CursorQuery,
  type Invoice,
  type JournalEntry,
  type Paginated,
  type UpdateInvoiceInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { AuditService } from '../../common/infra/audit.service.js';
import { buildIlikePattern, paginateQuery, unaccentLike } from '../../common/http/cursor.js';
import { DatabaseService } from '../../common/infra/database.service.js';
import {
  AppException,
  assertNonEmptyPatch,
  throwStatusTransitionError,
} from '../../common/http/errors.js';
import { OutboxService } from '../../common/infra/outbox.service.js';
import { RedisService } from '../../common/infra/redis.service.js';

export interface InvoiceRow {
  id: string;
  invoice_no: string;
  direction: Invoice['direction'];
  project_id: string | null;
  offset_account_id: string;
  counterparty: string;
  issue_date: string;
  due_date: string;
  total_usd: string | number;
  status: Invoice['status'];
  journal_entry_id: string | null;
  paid_at: string | null;
  payment_journal_entry_id: string | null;
  reversal_journal_entry_id: string | null;
  reversal_reason: string | null;
  created_at: string;
}

interface JournalLineRow {
  entry_id: string;
  account_id: string;
  debit_usd: string | number;
  credit_usd: string | number;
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
}

export const INVOICE_COLUMNS =
  'id, invoice_no, direction, project_id, offset_account_id, counterparty, issue_date, due_date, total_usd, status, journal_entry_id, paid_at, payment_journal_entry_id, reversal_journal_entry_id, reversal_reason, created_at';

const JOURNAL_COLUMNS =
  'id, reference_no, entry_date, description, source_type, source_id, status, created_at';

export function toInvoice(row: InvoiceRow): Invoice {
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
    paidAt: row.paid_at ?? null,
    paymentJournalEntryId: row.payment_journal_entry_id ?? null,
    reversalJournalEntryId: row.reversal_journal_entry_id ?? null,
    reversalReason: row.reversal_reason ?? null,
    createdAt: row.created_at,
  };
}

function toJournalEntry(row: JournalEntryRow, lines: JournalLineRow[]): JournalEntry {
  return {
    id: row.id,
    referenceNo: row.reference_no,
    entryDate: row.entry_date,
    description: row.description,
    sourceType: row.source_type,
    sourceId: row.source_id,
    status: row.status,
    lines: lines.map((l) => ({
      accountId: l.account_id,
      debitUsd: Number(l.debit_usd),
      creditUsd: Number(l.credit_usd),
    })),
    createdAt: row.created_at,
  };
}

@Injectable()
export class TransactionsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  /**
   * Validate offset account exists, is active, is not the control account,
   * and has a direction-appropriate account type (Audit #5):
   * - AR -> revenue | liability
   * - AP -> expense | asset
   */
  private async validateOffsetAccount(
    client: PoolClient,
    direction: Invoice['direction'],
    offsetAccountId: string,
  ): Promise<void> {
    const res = await client.query<{
      id: string;
      type: Account['type'];
      system_code: Account['systemCode'];
      is_active: boolean;
    }>(
      'SELECT id, type, system_code, is_active FROM public.accounts WHERE id = $1',
      [offsetAccountId],
    );

    const account = res.rows[0];
    if (!account || !account.is_active) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_OFFSET_ACCOUNT',
        'Offset account must exist and be active',
      );
    }

    if (account.system_code === direction) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_OFFSET_ACCOUNT',
        'Offset account cannot be the same as the control account',
      );
    }

    const allowedTypes: readonly Account['type'][] =
      direction === 'ar' ? ['revenue', 'liability'] : ['expense', 'asset'];

    if (!allowedTypes.includes(account.type)) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_OFFSET_ACCOUNT',
        direction === 'ar'
          ? 'AR invoice offset account must be a revenue or liability account'
          : 'AP invoice offset account must be an expense or asset account',
      );
    }
  }

  private async fetchJournalLinesByEntries(
    client: PoolClient,
    entryIds: string[],
  ): Promise<Map<string, JournalLineRow[]>> {
    const map = new Map<string, JournalLineRow[]>();
    if (entryIds.length === 0) return map;

    const res = await client.query<JournalLineRow>(
      `SELECT entry_id, account_id, debit_usd, credit_usd
       FROM public.journal_lines
       WHERE entry_id = ANY($1::uuid[])
       ORDER BY id ASC`,
      [entryIds],
    );
    for (const line of res.rows) {
      const list = map.get(line.entry_id) ?? [];
      list.push(line);
      map.set(line.entry_id, list);
    }
    return map;
  }

  async listInvoices(user: AuthUser, query: CursorQuery): Promise<Paginated<Invoice>> {
    return this.db.withUserTransaction(user.id, async (client) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (query.q) {
        params.push(buildIlikePattern(query.q));
        where.push(unaccentLike("invoice_no || ' ' || counterparty || ' ' || status", params.length));
      }
      const { items, meta } = await paginateQuery<InvoiceRow>(client, {
        baseSql: `SELECT ${INVOICE_COLUMNS} FROM public.invoices`,
        where,
        params,
        query,
      });
      return { data: items.map(toInvoice), meta };
    });
  }

  async createInvoice(user: AuthUser, input: CreateInvoiceInput): Promise<Invoice> {
    const created = await this.db.withUserTransaction(user.id, async (client) => {
      await this.validateOffsetAccount(client, input.direction, input.offsetAccountId);

      const res = await client.query<InvoiceRow>(
        `INSERT INTO public.invoices (
           invoice_no, direction, project_id, offset_account_id, counterparty,
           issue_date, due_date, total_usd, status, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, 'submitted', $9)
         RETURNING ${INVOICE_COLUMNS}`,
        [
          input.invoiceNo,
          input.direction,
          input.projectId,
          input.offsetAccountId,
          input.counterparty,
          input.issueDate,
          input.dueDate,
          input.totalUsd,
          user.id,
        ],
      );
      return toInvoice(res.rows[0]);
    });

    await this.redis.bumpReportsVersion('finance', 'projects', 'search');
    return created;
  }

  async updateInvoice(
    user: AuthUser,
    id: string,
    input: UpdateInvoiceInput,
  ): Promise<Invoice> {
    assertNonEmptyPatch(input as Record<string, unknown>);

    const updated = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<InvoiceRow>(
        `SELECT ${INVOICE_COLUMNS} FROM public.invoices WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const row = existingRes.rows[0];
      if (!row) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Invoice not found');
      }
      if (row.status === 'locked' || row.status === 'paid' || row.status === 'reversed') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'LOCKED_RECORD',
          'Paid, reversed, or locked invoice cannot be modified',
        );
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

      const billedRes = await client.query<{ exists: number }>(
        'SELECT 1 AS exists FROM public.timesheets WHERE billed_invoice_id = $1 LIMIT 1',
        [id],
      );
      if (
        billedRes.rows.length > 0 &&
        (merged.data.direction !== row.direction ||
          merged.data.projectId !== row.project_id ||
          Math.abs(merged.data.totalUsd - Number(row.total_usd)) > 0.001)
      ) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'TIMESHEET_BILLED_INVOICE',
          'Cannot change direction, project, or total on a timesheet-billed invoice; reverse via credit note instead',
        );
      }

      await this.validateOffsetAccount(
        client,
        merged.data.direction,
        merged.data.offsetAccountId,
      );

      const res = await client.query<InvoiceRow>(
        `UPDATE public.invoices
         SET invoice_no = $1,
             direction = $2,
             project_id = $3,
             offset_account_id = $4,
             counterparty = $5,
             issue_date = $6::date,
             due_date = $7::date,
             total_usd = $8
         WHERE id = $9 AND status IN ('draft', 'submitted')
         RETURNING ${INVOICE_COLUMNS}`,
        [
          merged.data.invoiceNo,
          merged.data.direction,
          merged.data.projectId,
          merged.data.offsetAccountId,
          merged.data.counterparty,
          merged.data.issueDate,
          merged.data.dueDate,
          merged.data.totalUsd,
          id,
        ],
      );

      if (res.rows.length === 0) {
        await throwStatusTransitionError(client, 'invoices', 'Invoice', id, 'draft or submitted');
      }
      return toInvoice(res.rows[0]);
    });

    await this.redis.bumpReportsVersion('finance', 'projects', 'search');
    return updated;
  }

  async approveInvoice(user: AuthUser, id: string): Promise<Invoice> {
    // rpc_approve_invoice is admin-only per DB least-privilege grants (#7)
    const { before, after } = await this.db.withAdminTransaction(async (client) => {
      const prevRes = await client.query<InvoiceRow>(
        `SELECT ${INVOICE_COLUMNS} FROM public.invoices WHERE id = $1`,
        [id],
      );
      const beforeInv = prevRes.rows[0] ? toInvoice(prevRes.rows[0]) : null;

      const res = await client.query<InvoiceRow>(
        'SELECT * FROM public.rpc_approve_invoice($1, $2)',
        [id, user.id],
      );
      const afterInv = toInvoice(res.rows[0]);
      if (beforeInv?.status !== afterInv.status) {
        await this.audit.record(
          {
            actor: user,
            action: 'invoice.approve',
            entityType: 'invoice',
            entityId: id,
            beforeData: beforeInv as unknown as Record<string, unknown> | null,
            afterData: afterInv as unknown as Record<string, unknown>,
          },
          client,
        );
        await this.outbox.enqueue(
          'slack.alert',
          {
            text: `[ERP] Invoice \`${afterInv.invoiceNo}\` (${afterInv.direction.toUpperCase()} $${afterInv.totalUsd.toFixed(2)}) approved by ${user.email}.`,
          },
          client,
        );
      }
      return { before: beforeInv, after: afterInv };
    });

    this.outbox.nudge();
    await this.redis.bumpReportsVersion('finance', 'projects', 'search');

    return after;
  }

  async payInvoice(user: AuthUser, id: string): Promise<Invoice> {
    // rpc_pay_invoice is admin-only per DB least-privilege grants (#15)
    const { after } = await this.db.withAdminTransaction(async (client) => {
      const prevRes = await client.query<InvoiceRow>(
        `SELECT ${INVOICE_COLUMNS} FROM public.invoices WHERE id = $1`,
        [id],
      );
      const beforeInv = prevRes.rows[0] ? toInvoice(prevRes.rows[0]) : null;

      const res = await client.query<InvoiceRow>(
        'SELECT * FROM public.rpc_pay_invoice($1, $2)',
        [id, user.id],
      );
      const afterInv = toInvoice(res.rows[0]);
      if (beforeInv?.status !== afterInv.status) {
        await this.audit.record(
          {
            actor: user,
            action: 'invoice.pay',
            entityType: 'invoice',
            entityId: id,
            beforeData: beforeInv as unknown as Record<string, unknown> | null,
            afterData: afterInv as unknown as Record<string, unknown>,
          },
          client,
        );
        await this.outbox.enqueue(
          'slack.alert',
          {
            text: `[ERP] Invoice \`${afterInv.invoiceNo}\` ($${afterInv.totalUsd.toFixed(2)}) marked paid by ${user.email}.`,
          },
          client,
        );
      }
      return { before: beforeInv, after: afterInv };
    });

    this.outbox.nudge();
    await this.redis.bumpReportsVersion('finance', 'projects', 'search');

    return after;
  }

  async reverseInvoice(
    user: AuthUser,
    id: string,
    body: CreditNoteInput,
  ): Promise<Invoice> {
    // rpc_reverse_invoice is admin-only per DB least-privilege grants (#15)
    const { after } = await this.db.withAdminTransaction(async (client) => {
      const prevRes = await client.query<InvoiceRow>(
        `SELECT ${INVOICE_COLUMNS} FROM public.invoices WHERE id = $1`,
        [id],
      );
      const beforeInv = prevRes.rows[0] ? toInvoice(prevRes.rows[0]) : null;

      const res = await client.query<InvoiceRow>(
        'SELECT * FROM public.rpc_reverse_invoice($1, $2, $3)',
        [id, user.id, body.reason],
      );
      const afterInv = toInvoice(res.rows[0]);
      if (beforeInv?.status !== afterInv.status) {
        await this.audit.record(
          {
            actor: user,
            action: 'invoice.credit_note',
            entityType: 'invoice',
            entityId: id,
            beforeData: beforeInv as unknown as Record<string, unknown> | null,
            afterData: afterInv as unknown as Record<string, unknown>,
            metadata: { reason: body.reason },
          },
          client,
        );
      }
      return { before: beforeInv, after: afterInv };
    });

    await this.redis.bumpReportsVersion('finance', 'projects', 'search');

    return after;
  }

  async listJournalEntries(user: AuthUser, query: CursorQuery): Promise<Paginated<JournalEntry>> {
    return this.db.withUserTransaction(user.id, async (client) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (query.q) {
        params.push(buildIlikePattern(query.q));
        where.push(unaccentLike("reference_no || ' ' || description || ' ' || status", params.length));
      }
      const { items, meta } = await paginateQuery<JournalEntryRow>(client, {
        baseSql: `SELECT ${JOURNAL_COLUMNS} FROM public.journal_entries`,
        where,
        params,
        query,
      });

      const linesByEntry = await this.fetchJournalLinesByEntries(
        client,
        items.map((e) => e.id),
      );

      return {
        data: items.map((row) => toJournalEntry(row, linesByEntry.get(row.id) ?? [])),
        meta,
      };
    });
  }

  async createJournalEntry(user: AuthUser, input: CreateJournalEntryInput): Promise<JournalEntry> {
    const referenceNo = `JE-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;

    // rpc_create_journal_entry is admin-only per DB least-privilege grants (#7)
    const created = await this.db.withAdminTransaction(async (client) => {
      const rpcRes = await client.query<{ id: string }>(
        'SELECT public.rpc_create_journal_entry($1, $2::date, $3, $4, $5::jsonb) AS id',
        [referenceNo, input.entryDate, input.description, user.id, JSON.stringify(input.lines)],
      );
      const entryId = rpcRes.rows[0].id;

      const entryRes = await client.query<JournalEntryRow>(
        `SELECT ${JOURNAL_COLUMNS} FROM public.journal_entries WHERE id = $1`,
        [entryId],
      );
      const linesByEntry = await this.fetchJournalLinesByEntries(client, [entryId]);
      const entry = toJournalEntry(entryRes.rows[0], linesByEntry.get(entryId) ?? []);
      await this.audit.record(
        {
          actor: user,
          action: 'journal_entry.create',
          entityType: 'journal_entry',
          entityId: entry.id,
          afterData: entry as unknown as Record<string, unknown>,
        },
        client,
      );
      return entry;
    });

    await this.redis.bumpReportsVersion('finance', 'projects', 'search');

    return created;
  }
}
