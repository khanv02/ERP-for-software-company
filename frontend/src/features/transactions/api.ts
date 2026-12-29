import type {
  CreateInvoiceInput,
  CreateJournalEntryInput,
  Invoice,
  JournalEntry,
  Paginated,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export type InvoiceApiStatus = Invoice['status'] | 'paid' | 'reversed';

export interface InvoiceWithSettlement extends Omit<Invoice, 'status'> {
  status: InvoiceApiStatus;
  paidAt?: string | null;
  paymentJournalEntryId?: string | null;
  reversalJournalEntryId?: string | null;
  reversalReason?: string | null;
}

export interface JournalEntryWithSource extends Omit<JournalEntry, 'sourceType'> {
  sourceType: JournalEntry['sourceType'] | 'payment' | 'credit_note';
}

export function fetchInvoices(cursor?: string, limit = 50, q?: string) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  if (q) qs.set('q', q);
  return apiFetch<Paginated<InvoiceWithSettlement>>(`/api/v1/invoices?${qs.toString()}`);
}

export function createInvoiceApi(input: CreateInvoiceInput) {
  return apiFetch<{ data: InvoiceWithSettlement }>('/api/v1/invoices', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function approveInvoiceApi(id: string) {
  return apiFetch<{ data: InvoiceWithSettlement }>(`/api/v1/invoices/${id}/approve`, {
    method: 'POST',
  });
}

export function payInvoiceApi(id: string) {
  return apiFetch<{ data: InvoiceWithSettlement }>(`/api/v1/invoices/${id}/pay`, {
    method: 'POST',
  });
}

export function creditNoteInvoiceApi(id: string, reason: string) {
  return apiFetch<{ data: InvoiceWithSettlement }>(`/api/v1/invoices/${id}/credit-note`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function fetchJournalEntries(cursor?: string, limit = 50, q?: string) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  if (q) qs.set('q', q);
  return apiFetch<Paginated<JournalEntryWithSource>>(`/api/v1/journal-entries?${qs.toString()}`);
}

export function createJournalEntryApi(input: CreateJournalEntryInput) {
  return apiFetch<{ data: JournalEntryWithSource }>('/api/v1/journal-entries', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
