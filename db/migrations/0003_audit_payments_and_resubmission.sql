-- 0003_audit_payments_and_resubmission.sql
-- Phase 2 schema upgrades:
--   1. Immutable public.audit_logs table with admin-only SELECT RLS
--   2. Invoice payment settlement (approved -> paid) & credit-note reversal (approved -> reversed)
--      with atomic rpc_pay_invoice and rpc_reverse_invoice RPCs
--   3. Rejected timesheet & leave request owner resubmission RLS

-- ============================================================================
-- 1. Immutable Audit Logs
-- ============================================================================
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_email text,
  actor_role text,
  action text not null check (char_length(trim(action)) > 0),
  entity_type text not null check (char_length(trim(entity_type)) > 0),
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_cursor
  on public.audit_logs (created_at desc, id desc);

create index if not exists idx_audit_logs_entity
  on public.audit_logs (entity_type, entity_id);

create index if not exists idx_audit_logs_actor
  on public.audit_logs (actor_id, created_at desc);

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Audit logs are immutable and cannot be modified or deleted'
    using errcode = 'P0001', hint = 'AUDIT_LOG_IMMUTABLE';
end;
$$;

drop trigger if exists trg_audit_logs_immutable on public.audit_logs;
create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_log_mutation();

alter table public.audit_logs enable row level security;

revoke all on table public.audit_logs from public, erp_app;
grant select on table public.audit_logs to erp_app;

drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin on public.audit_logs
  for select to erp_app
  using ((select private.current_user_role()) = 'admin');

-- ============================================================================
-- 2. Invoice Payment Settlement (approved -> paid) & Credit Notes (approved -> reversed)
-- ============================================================================
alter table public.invoices
  drop constraint if exists invoices_status_check;

alter table public.invoices
  add constraint invoices_status_check
  check (status in ('draft', 'submitted', 'approved', 'rejected', 'locked', 'paid', 'reversed'));

alter table public.invoices
  add column if not exists paid_at timestamptz,
  add column if not exists payment_journal_entry_id uuid unique references public.journal_entries(id),
  add column if not exists reversal_journal_entry_id uuid unique references public.journal_entries(id),
  add column if not exists reversal_reason text;

alter table public.journal_entries
  drop constraint if exists journal_entries_source_type_check;

alter table public.journal_entries
  add constraint journal_entries_source_type_check
  check (source_type in ('manual', 'invoice', 'payroll', 'payment', 'credit_note'));

-- Update invoice immutability trigger:
--   - Allow approved -> paid (setting paid_at & payment_journal_entry_id) when core fields unchanged
--   - Allow approved -> reversed (setting reversal_journal_entry_id & reversal_reason) when core fields unchanged
--   - Block any other UPDATE/DELETE on approved, locked, paid, or reversed invoices
create or replace function public.prevent_approved_invoice_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_core_unchanged boolean;
begin
  if old.status in ('locked', 'paid', 'reversed') then
    raise exception 'Paid, reversed, or locked invoice cannot be modified or deleted'
      using errcode = 'P0001', hint = 'LOCKED_RECORD';
  end if;

  if old.status = 'approved' then
    if tg_op = 'UPDATE' then
      v_core_unchanged :=
        new.invoice_no is not distinct from old.invoice_no
        and new.direction is not distinct from old.direction
        and new.project_id is not distinct from old.project_id
        and new.offset_account_id is not distinct from old.offset_account_id
        and new.counterparty is not distinct from old.counterparty
        and new.issue_date is not distinct from old.issue_date
        and new.due_date is not distinct from old.due_date
        and new.total_usd is not distinct from old.total_usd
        and new.journal_entry_id is not distinct from old.journal_entry_id
        and new.created_by is not distinct from old.created_by;

      if v_core_unchanged
        and new.status = 'paid'
        and new.paid_at is not null
        and new.payment_journal_entry_id is not null
        and new.reversal_journal_entry_id is not distinct from old.reversal_journal_entry_id
        and new.reversal_reason is not distinct from old.reversal_reason
      then
        return new;
      end if;

      if v_core_unchanged
        and new.status = 'reversed'
        and new.reversal_journal_entry_id is not null
        and new.paid_at is not distinct from old.paid_at
        and new.payment_journal_entry_id is not distinct from old.payment_journal_entry_id
      then
        return new;
      end if;
    end if;

    raise exception 'Approved or locked invoice cannot be modified or deleted'
      using errcode = 'P0001', hint = 'LOCKED_RECORD';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- Atomically settle an approved invoice (AR: Dr Cash / Cr AR; AP: Dr AP / Cr Cash)
create or replace function public.rpc_pay_invoice(
  p_invoice_id uuid,
  p_actor_id uuid
)
returns public.invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.invoices%rowtype;
  v_cash_account_id uuid;
  v_control_account_id uuid;
  v_je_id uuid;
  v_ref_no text;
begin
  select * into v_inv
  from public.invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'Invoice not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;

  -- Idempotent return if already settled
  if v_inv.status = 'paid' and v_inv.payment_journal_entry_id is not null then
    return v_inv;
  end if;

  if v_inv.status <> 'approved' then
    raise exception 'Invoice must be approved to settle payment'
      using errcode = 'P0001', hint = 'INVALID_STATUS';
  end if;

  select id into v_cash_account_id
  from public.accounts
  where system_code = 'cash'
    and is_active = true
  limit 1;

  select id into v_control_account_id
  from public.accounts
  where system_code = v_inv.direction
    and is_active = true
  limit 1;

  if v_cash_account_id is null or v_control_account_id is null then
    raise exception 'Active cash or % control account not configured', v_inv.direction
      using errcode = 'P0001', hint = 'MISSING_CONTROL_ACCOUNT';
  end if;

  -- Lock both accounts in deterministic ID order to avoid deadlocks
  perform 1 from public.accounts
  where id in (v_cash_account_id, v_control_account_id)
  order by id
  for update;

  v_ref_no := 'PAY-' || v_inv.invoice_no;

  insert into public.journal_entries (
    reference_no, entry_date, description, source_type, source_id, status, created_by
  )
  values (
    v_ref_no,
    (now() at time zone 'UTC')::date,
    'Payment settlement for invoice ' || v_inv.invoice_no || ' (' || v_inv.counterparty || ')',
    'payment',
    v_inv.id,
    'posted',
    p_actor_id
  )
  returning id into v_je_id;

  if v_inv.direction = 'ar' then
    -- AR settlement: Debit Cash, Credit Accounts Receivable
    insert into public.journal_lines (entry_id, account_id, debit_usd, credit_usd) values
      (v_je_id, v_cash_account_id, v_inv.total_usd, 0),
      (v_je_id, v_control_account_id, 0, v_inv.total_usd);

    perform public.apply_journal_line_to_account(v_cash_account_id, v_inv.total_usd, 0);
    perform public.apply_journal_line_to_account(v_control_account_id, 0, v_inv.total_usd);
  else
    -- AP settlement: Debit Accounts Payable, Credit Cash
    insert into public.journal_lines (entry_id, account_id, debit_usd, credit_usd) values
      (v_je_id, v_control_account_id, v_inv.total_usd, 0),
      (v_je_id, v_cash_account_id, 0, v_inv.total_usd);

    perform public.apply_journal_line_to_account(v_control_account_id, v_inv.total_usd, 0);
    perform public.apply_journal_line_to_account(v_cash_account_id, 0, v_inv.total_usd);
  end if;

  update public.invoices
  set status = 'paid',
      paid_at = now(),
      payment_journal_entry_id = v_je_id
  where id = p_invoice_id
  returning * into v_inv;

  return v_inv;
end;
$$;

-- Atomically reverse an approved invoice via a balanced credit-note journal entry
create or replace function public.rpc_reverse_invoice(
  p_invoice_id uuid,
  p_actor_id uuid,
  p_reason text default null
)
returns public.invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.invoices%rowtype;
  v_je_id uuid;
  v_ref_no text;
  v_clean_reason text;
  v_line record;
  v_line_count int := 0;
begin
  select * into v_inv
  from public.invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'Invoice not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;

  -- Idempotent return if already reversed
  if v_inv.status = 'reversed' and v_inv.reversal_journal_entry_id is not null then
    return v_inv;
  end if;

  if v_inv.status <> 'approved' or v_inv.journal_entry_id is null then
    raise exception 'Invoice must be approved with a posted journal entry to reverse'
      using errcode = 'P0001', hint = 'INVALID_STATUS';
  end if;

  -- Lock all accounts referenced by the original journal entry in deterministic ID order
  perform 1 from public.accounts
  where id in (
    select distinct account_id
    from public.journal_lines
    where entry_id = v_inv.journal_entry_id
  )
  order by id
  for update;

  -- Require every referenced account to exist and remain active
  if exists (
    select 1
    from public.journal_lines jl
    left join public.accounts a on a.id = jl.account_id
    where jl.entry_id = v_inv.journal_entry_id
      and (a.id is null or a.is_active = false)
  ) then
    raise exception 'Cannot reverse invoice because a referenced account is inactive'
      using errcode = 'P0001', hint = 'INACTIVE_ACCOUNT';
  end if;

  v_clean_reason := nullif(trim(p_reason), '');
  v_ref_no := 'CN-' || v_inv.invoice_no;

  insert into public.journal_entries (
    reference_no, entry_date, description, source_type, source_id, status, created_by
  )
  values (
    v_ref_no,
    (now() at time zone 'UTC')::date,
    'Credit note for ' || v_inv.invoice_no || ': ' || coalesce(v_clean_reason, 'Reversal'),
    'credit_note',
    v_inv.id,
    'posted',
    p_actor_id
  )
  returning id into v_je_id;

  -- Copy original lines with debit_usd and credit_usd swapped
  for v_line in
    select account_id, debit_usd, credit_usd
    from public.journal_lines
    where entry_id = v_inv.journal_entry_id
    order by id
  loop
    insert into public.journal_lines (entry_id, account_id, debit_usd, credit_usd)
    values (v_je_id, v_line.account_id, v_line.credit_usd, v_line.debit_usd);

    perform public.apply_journal_line_to_account(v_line.account_id, v_line.credit_usd, v_line.debit_usd);
    v_line_count := v_line_count + 1;
  end loop;

  if v_line_count < 2 then
    raise exception 'Original journal entry has insufficient lines to reverse'
      using errcode = 'P0001', hint = 'UNBALANCED_JOURNAL';
  end if;

  update public.invoices
  set status = 'reversed',
      reversal_journal_entry_id = v_je_id,
      reversal_reason = v_clean_reason
  where id = p_invoice_id
  returning * into v_inv;

  return v_inv;
end;
$$;

revoke all on function public.rpc_pay_invoice(uuid, uuid) from public, erp_app;
revoke all on function public.rpc_reverse_invoice(uuid, uuid, text) from public, erp_app;

-- ============================================================================
-- 3. Rejected Resubmission RLS (allow owners to revise & resubmit rejected rows)
-- ============================================================================
drop policy if exists timesheets_update_owner on public.timesheets;
create policy timesheets_update_owner on public.timesheets
  for update to erp_app
  using (
    employee_id = (select private.current_user_id())
    and status in ('draft', 'rejected')
  )
  with check (
    employee_id = (select private.current_user_id())
    and status in ('draft', 'submitted')
    and approved_by is null
    and payroll_period_id is null
  );

drop policy if exists leave_requests_update_owner on public.leave_requests;
create policy leave_requests_update_owner on public.leave_requests
  for update to erp_app
  using (
    employee_id = (select private.current_user_id())
    and status in ('draft', 'rejected')
  )
  with check (
    employee_id = (select private.current_user_id())
    and status in ('draft', 'submitted')
    and approved_by is null
    and payroll_period_id is null
  );
