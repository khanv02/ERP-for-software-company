import { z } from 'zod';
import { idSchema, isoDateSchema, timestampSchema, usdSchema } from './common.js';
import { approvalStatusSchema } from './hr.js';

export const INVOICE_DIRECTIONS = ['ar', 'ap'] as const;

export const invoiceSchema = z.object({
  id: idSchema,
  invoiceNo: z.string().min(1),
  direction: z.enum(INVOICE_DIRECTIONS),
  projectId: idSchema.nullable(),
  offsetAccountId: idSchema,
  counterparty: z.string().min(1),
  issueDate: isoDateSchema,
  dueDate: isoDateSchema,
  totalUsd: usdSchema,
  status: approvalStatusSchema,
  journalEntryId: idSchema.nullable(),
  createdAt: timestampSchema,
});
export type Invoice = z.infer<typeof invoiceSchema>;

export const createInvoiceSchema = invoiceSchema
  .omit({ id: true, status: true, journalEntryId: true, createdAt: true })
  .refine((v) => v.totalUsd > 0, { message: 'totalUsd must be > 0', path: ['totalUsd'] })
  .refine((v) => v.dueDate >= v.issueDate, {
    message: 'dueDate must be on or after issueDate',
    path: ['dueDate'],
  });
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;

export const updateInvoiceSchema = invoiceSchema
  .omit({ id: true, status: true, journalEntryId: true, createdAt: true })
  .partial();
export type UpdateInvoiceInput = z.infer<typeof updateInvoiceSchema>;

/** Exactly one side positive per line (V6 row CHECK). */
export const journalLineSchema = z
  .object({
    accountId: idSchema,
    debitUsd: usdSchema,
    creditUsd: usdSchema,
  })
  .refine(
    (l) => (l.debitUsd > 0 && l.creditUsd === 0) || (l.creditUsd > 0 && l.debitUsd === 0),
    'Each line needs exactly one positive side',
  );
export type JournalLine = z.infer<typeof journalLineSchema>;

/** Sum in integer cents to avoid float drift. */
export function isBalanced(lines: Pick<JournalLine, 'debitUsd' | 'creditUsd'>[]): boolean {
  const cents = (n: number) => Math.round(n * 100);
  const debit = lines.reduce((s, l) => s + cents(l.debitUsd), 0);
  const credit = lines.reduce((s, l) => s + cents(l.creditUsd), 0);
  return lines.length >= 2 && debit === credit;
}

export const JOURNAL_SOURCE_TYPES = ['manual', 'invoice', 'payroll'] as const;
export const JOURNAL_STATUSES = ['draft', 'posted', 'locked'] as const;

export const journalEntrySchema = z.object({
  id: idSchema,
  referenceNo: z.string(),
  entryDate: isoDateSchema,
  description: z.string(),
  sourceType: z.enum(JOURNAL_SOURCE_TYPES),
  sourceId: idSchema.nullable(),
  status: z.enum(JOURNAL_STATUSES),
  lines: z.array(journalLineSchema),
  createdAt: timestampSchema,
});
export type JournalEntry = z.infer<typeof journalEntrySchema>;

/** POST /api/v1/journal-entries — manual entry must balance (V6). */
export const createJournalEntrySchema = z
  .object({
    entryDate: isoDateSchema,
    description: z.string().trim().min(1).max(500),
    lines: z.array(journalLineSchema).min(2),
  })
  .refine((v) => isBalanced(v.lines), {
    message: 'Total debit must equal total credit',
    path: ['lines'],
  });
export type CreateJournalEntryInput = z.infer<typeof createJournalEntrySchema>;
