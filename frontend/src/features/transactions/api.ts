import type {
  CreateInvoiceInput,
  CreateJournalEntryInput,
  Invoice,
  JournalEntry,
  Paginated,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export function fetchInvoices(cursor?: string, limit = 50) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  return apiFetch<Paginated<Invoice>>(`/api/v1/invoices?${qs.toString()}`);
}

export function createInvoiceApi(input: CreateInvoiceInput) {
  return apiFetch<{ data: Invoice }>('/api/v1/invoices', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function approveInvoiceApi(id: string) {
  return apiFetch<{ data: Invoice }>(`/api/v1/invoices/${id}/approve`, {
    method: 'POST',
  });
}

export function fetchJournalEntries(cursor?: string, limit = 50) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  return apiFetch<Paginated<JournalEntry>>(`/api/v1/journal-entries?${qs.toString()}`);
}

export function createJournalEntryApi(input: CreateJournalEntryInput) {
  return apiFetch<{ data: JournalEntry }>('/api/v1/journal-entries', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
