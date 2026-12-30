'use client';

import { useCallback, useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { CreateInvoiceInput, CreateJournalEntryInput } from '@erp/shared';
import {
  useDevMockStore,
  type StoreInvoice,
  type StoreJournalEntry,
  type StoreJournalLine,
} from '@/lib/dev-mock-store';
import {
  toActionError,
  useErpInvalidation,
  useErpResourceList,
  useLiveQueryGate,
  type StoreActionResult,
} from '@/lib/query-keys';
import { useSyncError } from '@/lib/sync-error-context';
import { useAccountsQuery } from '@/features/master-data/queries';
import {
  approveInvoiceApi,
  createInvoiceApi,
  createJournalEntryApi,
  creditNoteInvoiceApi,
  fetchInvoices,
  fetchJournalEntries,
  payInvoiceApi,
  type InvoiceWithSettlement,
  type JournalEntryWithSource,
} from './api';
import { applyLineToAccount, buildAutoInvoiceJournal } from './ledger-helpers';

export type { StoreInvoice, StoreJournalEntry, StoreJournalLine };

export function mapApiJournalEntries(
  rows: readonly JournalEntryWithSource[],
  accById: ReadonlyMap<string, { code: string; name: string }>,
): StoreJournalEntry[] {
  return rows.map((je) => ({
    id: je.id,
    date: je.entryDate,
    referenceNo: je.referenceNo,
    descriptionEn: je.description,
    descriptionVi: je.description,
    amount: je.lines.reduce((sum, line) => sum + line.debitUsd, 0),
    status: je.status,
    sourceType: je.sourceType,
    lines: je.lines.map((line) => {
      const acc = accById.get(line.accountId);
      const label = acc ? `${acc.code} ${acc.name}` : line.accountId;
      return {
        accountId: line.accountId,
        accountEn: label,
        accountVi: label,
        debit: line.debitUsd,
        credit: line.creditUsd,
      };
    }),
  }));
}

export function mapApiInvoices(rows: readonly InvoiceWithSettlement[]): StoreInvoice[] {
  return rows.map((inv) => ({
    id: inv.id,
    apiId: inv.id,
    recipient: `${inv.counterparty} (${inv.invoiceNo})`,
    category: inv.direction === 'ar' ? 'electronics' : 'shopping',
    date: inv.issueDate,
    dueDate: inv.dueDate,
    totalUsd: inv.totalUsd,
    direction: inv.direction,
    offsetAccountId: inv.offsetAccountId,
    status: inv.status,
    paidAt: inv.paidAt ?? null,
    paymentJournalEntryId: inv.paymentJournalEntryId ?? null,
    reversalJournalEntryId: inv.reversalJournalEntryId ?? null,
    reversalReason: inv.reversalReason ?? null,
  }));
}

export function useJournalEntriesQuery(enabled = true) {
  const { canFinance } = useLiveQueryGate();
  const { journalEntries } = useDevMockStore();
  const { data: accounts } = useAccountsQuery(enabled && canFinance);

  const accById = useMemo(
    () => new Map(accounts.map((a) => [a.id, { code: a.code, name: a.nameEn }])),
    [accounts],
  );

  const mapLive = useCallback(
    (rows: readonly JournalEntryWithSource[]) => mapApiJournalEntries(rows, accById),
    [accById],
  );

  return useErpResourceList({
    resource: 'journalEntries',
    allowed: enabled && canFinance,
    fetcher: fetchJournalEntries,
    devData: journalEntries,
    mapLive,
  });
}

export function useInvoicesQuery(enabled = true) {
  const { canFinance } = useLiveQueryGate();
  const { invoices } = useDevMockStore();
  return useErpResourceList({
    resource: 'invoices',
    allowed: enabled && canFinance,
    fetcher: fetchInvoices,
    devData: invoices,
    mapLive: mapApiInvoices,
  });
}

export function useCreateJournalEntryMutation() {
  const { liveMode } = useLiveQueryGate();
  const {
    accounts: devAccounts,
    journalEntries: devJournalEntries,
    setAccounts,
    setJournalEntries,
  } = useDevMockStore();
  const { invalidateResources, invalidateDashboard, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (input: CreateJournalEntryInput) => {
      if (liveMode) {
        const { data } = await createJournalEntryApi(input);
        await invalidateResources('journalEntries', 'accounts');
        invalidateDashboard();
        invalidateAuditLogs();
        return { ok: true, data: data.id } as StoreActionResult<string | number>;
      }

      const nextId =
        Math.max(0, ...devJournalEntries.map((item) => (typeof item.id === 'number' ? item.id : 0))) +
        1;
      const accMap = new Map(devAccounts.map((a) => [a.id, a]));
      const amount = input.lines.reduce((sum, l) => sum + l.debitUsd, 0);
      setJournalEntries((prev) => [
        {
          id: nextId,
          date: input.entryDate,
          referenceNo: `JE-${new Date().getUTCFullYear()}-${String(nextId).padStart(4, '0')}`,
          descriptionEn: input.description,
          descriptionVi: input.description,
          amount,
          status: 'posted',
          lines: input.lines.map((line) => {
            const acc = accMap.get(line.accountId);
            return {
              accountEn: acc ? `${acc.code} ${acc.nameEn}` : line.accountId,
              accountVi: acc ? `${acc.code} ${acc.nameVi}` : line.accountId,
              debit: line.debitUsd,
              credit: line.creditUsd,
            };
          }),
        },
        ...prev,
      ]);
      setAccounts((prev) =>
        prev.map((acc) =>
          input.lines
            .filter((l) => l.accountId === acc.id)
            .reduce((cur, l) => applyLineToAccount(cur, l.debitUsd, l.creditUsd), acc),
        ),
      );
      return { ok: true, data: nextId } as StoreActionResult<string | number>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (input: CreateJournalEntryInput): Promise<StoreActionResult<string | number>> => {
      try {
        return await mutateAsync(input);
      } catch (err) {
        return toActionError(err);
      }
    },
    [mutateAsync],
  );
}

export function useCreateInvoiceMutation() {
  const { liveMode } = useLiveQueryGate();
  const { invoices: devInvoices, setInvoices } = useDevMockStore();
  const { invalidateResources, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (input: CreateInvoiceInput) => {
      if (liveMode) {
        await createInvoiceApi(input);
        await invalidateResources('invoices');
        invalidateAuditLogs();
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const nextId =
        Math.max(0, ...devInvoices.map((item) => (typeof item.id === 'number' ? item.id : 0))) + 1;
      setInvoices((prev) => [
        {
          id: nextId,
          recipient: `${input.counterparty} (${input.invoiceNo})`,
          category: input.direction === 'ar' ? 'electronics' : 'shopping',
          date: input.issueDate,
          dueDate: input.dueDate,
          totalUsd: input.totalUsd,
          direction: input.direction,
          offsetAccountId: input.offsetAccountId,
          status: 'submitted',
        },
        ...prev,
      ]);
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (input: CreateInvoiceInput): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync(input);
      } catch (err) {
        return toActionError(err);
      }
    },
    [mutateAsync],
  );
}

export function useApproveInvoiceMutation() {
  const { liveMode } = useLiveQueryGate();
  const {
    accounts: devAccounts,
    invoices: devInvoices,
    journalEntries: devJournalEntries,
    setAccounts,
    setInvoices,
    setJournalEntries,
  } = useDevMockStore();
  const { invalidateResources, invalidateDashboard, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (invoiceId: string | number) => {
      if (liveMode) {
        const targetId = typeof invoiceId === 'string' ? invoiceId : null;
        if (!targetId) {
          throw new Error('Invoice is missing server ID');
        }
        await approveInvoiceApi(targetId);
        await invalidateResources('invoices', 'journalEntries', 'accounts');
        invalidateDashboard();
        invalidateAuditLogs();
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const inv = devInvoices.find((item) => item.id === invoiceId);
      if (!inv || inv.status !== 'submitted') {
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      setInvoices((prev) =>
        prev.map((item) => (item.id === invoiceId ? { ...item, status: 'approved' } : item)),
      );
      const nextJeId =
        Math.max(0, ...devJournalEntries.map((item) => (typeof item.id === 'number' ? item.id : 0))) +
        1;
      const numericId = typeof inv.id === 'number' ? inv.id : nextJeId;
      const { entry, controlAccount, offsetAccount, isAr } = buildAutoInvoiceJournal(
        nextJeId,
        { ...inv, id: numericId, status: 'submitted' },
        devAccounts,
      );
      setJournalEntries((prev) => [{ ...entry, sourceType: 'invoice' }, ...prev]);
      setAccounts((prev) =>
        prev.map((acc) => {
          if (controlAccount && acc.id === controlAccount.id) {
            return applyLineToAccount(acc, isAr ? inv.totalUsd : 0, isAr ? 0 : inv.totalUsd);
          }
          if (offsetAccount && acc.id === offsetAccount.id) {
            return applyLineToAccount(acc, isAr ? 0 : inv.totalUsd, isAr ? inv.totalUsd : 0);
          }
          return acc;
        }),
      );
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (invoiceId: string | number): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync(invoiceId);
      } catch (err) {
        return toActionError(
          err,
          err instanceof Error && err.message === 'Invoice is missing server ID'
            ? 'NOT_FOUND'
            : undefined,
        );
      }
    },
    [mutateAsync],
  );
}

export function usePayInvoiceMutation() {
  const { liveMode } = useLiveQueryGate();
  const {
    accounts: devAccounts,
    invoices: devInvoices,
    journalEntries: devJournalEntries,
    setAccounts,
    setInvoices,
    setJournalEntries,
  } = useDevMockStore();
  const { invalidateResources, invalidateDashboard, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (invoiceId: string | number) => {
      if (liveMode) {
        const targetId = typeof invoiceId === 'string' ? invoiceId : null;
        if (!targetId) {
          throw new Error('Invoice is missing server ID');
        }
        await payInvoiceApi(targetId);
        await invalidateResources('invoices', 'journalEntries', 'accounts');
        invalidateDashboard();
        invalidateAuditLogs();
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const inv = devInvoices.find((item) => item.id === invoiceId);
      if (!inv || inv.status !== 'approved') {
        return {
          ok: false,
          code: 'INVALID_STATUS',
          message: 'Invoice must be approved before payment',
        } as StoreActionResult<void>;
      }
      const paidAt = new Date().toISOString();
      setInvoices((prev) =>
        prev.map((item) => (item.id === invoiceId ? { ...item, status: 'paid', paidAt } : item)),
      );
      const isAr = (inv.direction ?? 'ar') === 'ar';
      const cashAcc = devAccounts.find((a) => a.systemCode === 'cash');
      const ctrlAcc = devAccounts.find((a) => a.systemCode === (isAr ? 'ar' : 'ap'));
      const nextJeId =
        Math.max(0, ...devJournalEntries.map((item) => (typeof item.id === 'number' ? item.id : 0))) +
        1;
      const cashLabelEn = cashAcc ? `${cashAcc.code} ${cashAcc.nameEn}` : '1000 Cash & Bank';
      const cashLabelVi = cashAcc ? `${cashAcc.code} ${cashAcc.nameVi}` : '1000 Tiền mặt & Ngân hàng';
      const ctrlLabelEn = ctrlAcc
        ? `${ctrlAcc.code} ${ctrlAcc.nameEn}`
        : isAr
          ? '1200 Accounts Receivable'
          : '2100 Accounts Payable';
      const ctrlLabelVi = ctrlAcc
        ? `${ctrlAcc.code} ${ctrlAcc.nameVi}`
        : isAr
          ? '1200 Phải thu khách hàng'
          : '2100 Phải trả nhà cung cấp';

      setJournalEntries((prev) => [
        {
          id: nextJeId,
          date: paidAt.slice(0, 10),
          referenceNo: `PAY-INV-${inv.id}`,
          descriptionEn: `Payment settlement for ${inv.recipient}`,
          descriptionVi: `Thanh toán hóa đơn ${inv.recipient}`,
          amount: inv.totalUsd,
          status: 'posted',
          sourceType: 'payment',
          lines: isAr
            ? [
                { accountId: cashAcc?.id, accountEn: cashLabelEn, accountVi: cashLabelVi, debit: inv.totalUsd, credit: 0 },
                { accountId: ctrlAcc?.id, accountEn: ctrlLabelEn, accountVi: ctrlLabelVi, debit: 0, credit: inv.totalUsd },
              ]
            : [
                { accountId: ctrlAcc?.id, accountEn: ctrlLabelEn, accountVi: ctrlLabelVi, debit: inv.totalUsd, credit: 0 },
                { accountId: cashAcc?.id, accountEn: cashLabelEn, accountVi: cashLabelVi, debit: 0, credit: inv.totalUsd },
              ],
        },
        ...prev,
      ]);
      setAccounts((prev) =>
        prev.map((acc) => {
          if (cashAcc && acc.id === cashAcc.id) {
            return applyLineToAccount(acc, isAr ? inv.totalUsd : 0, isAr ? 0 : inv.totalUsd);
          }
          if (ctrlAcc && acc.id === ctrlAcc.id) {
            return applyLineToAccount(acc, isAr ? 0 : inv.totalUsd, isAr ? inv.totalUsd : 0);
          }
          return acc;
        }),
      );
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (invoiceId: string | number): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync(invoiceId);
      } catch (err) {
        return toActionError(
          err,
          err instanceof Error && err.message === 'Invoice is missing server ID'
            ? 'NOT_FOUND'
            : undefined,
        );
      }
    },
    [mutateAsync],
  );
}

export function useReverseInvoiceMutation() {
  const { liveMode } = useLiveQueryGate();
  const {
    accounts: devAccounts,
    invoices: devInvoices,
    journalEntries: devJournalEntries,
    setAccounts,
    setInvoices,
    setJournalEntries,
  } = useDevMockStore();
  const { invalidateResources, invalidateDashboard, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async ({ invoiceId, reason }: { invoiceId: string | number; reason: string }) => {
      if (liveMode) {
        const targetId = typeof invoiceId === 'string' ? invoiceId : null;
        if (!targetId) {
          throw new Error('Invoice is missing server ID');
        }
        await creditNoteInvoiceApi(targetId, reason);
        await invalidateResources('invoices', 'journalEntries', 'accounts');
        invalidateDashboard();
        invalidateAuditLogs();
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const inv = devInvoices.find((item) => item.id === invoiceId);
      if (!inv || inv.status !== 'approved') {
        return {
          ok: false,
          code: 'INVALID_STATUS',
          message: 'Only approved invoices can be reversed',
        } as StoreActionResult<void>;
      }
      setInvoices((prev) =>
        prev.map((item) =>
          item.id === invoiceId ? { ...item, status: 'reversed', reversalReason: reason } : item,
        ),
      );
      const nextJeId =
        Math.max(0, ...devJournalEntries.map((item) => (typeof item.id === 'number' ? item.id : 0))) +
        1;
      const numericId = typeof inv.id === 'number' ? inv.id : nextJeId;
      const { entry, controlAccount, offsetAccount, isAr } = buildAutoInvoiceJournal(
        nextJeId,
        { ...inv, id: numericId, status: 'approved' },
        devAccounts,
      );
      setJournalEntries((prev) => [
        {
          ...entry,
          referenceNo: `CN-INV-${inv.id}`,
          descriptionEn: `Credit note for ${inv.recipient}: ${reason}`,
          descriptionVi: `Phiếu ghi có hoàn hủy ${inv.recipient}: ${reason}`,
          sourceType: 'credit_note',
          lines: entry.lines.map((l) => ({
            ...l,
            debit: l.credit,
            credit: l.debit,
          })),
        },
        ...prev,
      ]);
      setAccounts((prev) =>
        prev.map((acc) => {
          if (controlAccount && acc.id === controlAccount.id) {
            return applyLineToAccount(acc, isAr ? 0 : inv.totalUsd, isAr ? inv.totalUsd : 0);
          }
          if (offsetAccount && acc.id === offsetAccount.id) {
            return applyLineToAccount(acc, isAr ? inv.totalUsd : 0, isAr ? 0 : inv.totalUsd);
          }
          return acc;
        }),
      );
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (invoiceId: string | number, reason: string): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync({ invoiceId, reason });
      } catch (err) {
        return toActionError(
          err,
          err instanceof Error && err.message === 'Invoice is missing server ID'
            ? 'NOT_FOUND'
            : undefined,
        );
      }
    },
    [mutateAsync],
  );
}
