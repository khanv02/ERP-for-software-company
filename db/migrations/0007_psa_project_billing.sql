-- 0007_psa_project_billing.sql
-- Phase 1 PSA Project Billing & Profitability:
--   1. projects.billing_rate_usd + timesheets.is_billable / billed_invoice_id
--   2. Domain CHECK constraint preventing illegal billing states
--   3. State-machine trigger updates (support payroll-lock-first, bill-first, and credit-note unbill)
--   4. Update rpc_reverse_invoice to atomically unbill AR timesheets on credit-note reversal
--   5. Tighten owner RLS policies so owners can never set billed_invoice_id directly
--   6. Atomic rpc_generate_project_invoice RPC (FOR UPDATE in deterministic order, admin-only)

-- ============================================================================
-- 1. Columns, Constraints & Partial Indexes
-- ============================================================================
alter table public.projects
  add column if not exists billing_rate_usd numeric(18, 2) not null default 0
    check (billing_rate_usd >= 0);

alter table public.timesheets
  add column if not exists is_billable boolean not null default true,
  add column if not exists billed_invoice_id uuid references public.invoices(id) on delete set null;

alter table public.timesheets
  drop constraint if exists chk_timesheets_billed_state;

alter table public.timesheets
  add constraint chk_timesheets_billed_state
  check (
    billed_invoice_id is null
    or (is_billable = true and status in ('approved', 'locked'))
  );

create index if not exists idx_timesheets_unbilled_billable
  on public.timesheets (project_id, week_start)
  where is_billable = true
    and billed_invoice_id is null
    and status in ('approved', 'locked');

create index if not exists idx_timesheets_billed_invoice
  on public.timesheets (billed_invoice_id)
  where billed_invoice_id is not null;

-- ============================================================================
-- 2. Timesheet Immutability & Locked-Period Trigger Guards
--    Supports all 3 legal state transitions without weakening core immutability:
--      Order A: approved|locked + unbilled -> set billed_invoice_id
--      Order B: approved + billed -> payroll close (status = 'locked')
--      Order C: credit-note reversal (invoice.status = 'reversed') -> clear billed_invoice_id
-- ============================================================================
create or replace function public.prevent_locked_timesheet_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_core_unchanged boolean;
begin
  if tg_op = 'DELETE' then
    if old.status = 'locked' or old.billed_invoice_id is not null then
      raise exception 'Locked or billed timesheet cannot be deleted'
        using errcode = 'P0001', hint = 'LOCKED_RECORD';
    end if;
    return old;
  end if;

  v_core_unchanged :=
    new.employee_id is not distinct from old.employee_id
    and new.project_id is not distinct from old.project_id
    and new.week_start is not distinct from old.week_start
    and new.hours is not distinct from old.hours
    and new.note is not distinct from old.note
    and new.rejection_reason is not distinct from old.rejection_reason
    and new.approved_by is not distinct from old.approved_by
    and new.is_billable is not distinct from old.is_billable;

  -- Order A: billing an approved or payroll-locked billable timesheet
  if v_core_unchanged
    and new.status is not distinct from old.status
    and new.payroll_period_id is not distinct from old.payroll_period_id
    and old.billed_invoice_id is null
    and new.billed_invoice_id is not null
    and old.is_billable = true
    and old.status in ('approved', 'locked')
  then
    return new;
  end if;

  -- Order C: unbilling after linked AR invoice is reversed via credit note
  if v_core_unchanged
    and new.status is not distinct from old.status
    and new.payroll_period_id is not distinct from old.payroll_period_id
    and old.billed_invoice_id is not null
    and new.billed_invoice_id is null
    and exists (
      select 1 from public.invoices i
      where i.id = old.billed_invoice_id
        and i.status = 'reversed'
    )
  then
    return new;
  end if;

  -- Order B: payroll close on an already-billed approved timesheet
  if v_core_unchanged
    and old.status = 'approved'
    and new.status = 'locked'
    and new.billed_invoice_id is not distinct from old.billed_invoice_id
  then
    return new;
  end if;

  if old.status = 'locked' or old.billed_invoice_id is not null then
    raise exception 'Locked or billed timesheet cannot be modified or deleted'
      using errcode = 'P0001', hint = 'LOCKED_RECORD';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_timesheets_prevent_locked on public.timesheets;
create trigger trg_timesheets_prevent_locked
  before update or delete on public.timesheets
  for each row execute function public.prevent_locked_timesheet_mutation();

create or replace function public.prevent_write_in_locked_period()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_new_anchor date;
  v_old_anchor date;
begin
  -- Allow atomic transition approved -> locked during payroll close
  if tg_op = 'UPDATE' and old.status = 'approved' and new.status = 'locked' then
    return new;
  end if;

  if tg_table_name = 'timesheets' then
    -- Allow pure billing/unbilling transitions; prevent_locked_timesheet_mutation enforces validity
    if tg_op = 'UPDATE'
      and new.employee_id is not distinct from old.employee_id
      and new.project_id is not distinct from old.project_id
      and new.week_start is not distinct from old.week_start
      and new.hours is not distinct from old.hours
      and new.status is not distinct from old.status
      and new.payroll_period_id is not distinct from old.payroll_period_id
      and new.is_billable is not distinct from old.is_billable
      and new.billed_invoice_id is distinct from old.billed_invoice_id
    then
      return new;
    end if;

    v_new_anchor := new.week_start + 2;
    v_old_anchor := case when tg_op = 'UPDATE' then old.week_start + 2 else null end;

    if exists (
      select 1 from public.payroll_periods pp
      where pp.status = 'locked'
        and (
          v_new_anchor between pp.start_date and pp.end_date
          or (v_old_anchor is not null and v_old_anchor between pp.start_date and pp.end_date)
        )
    ) then
      raise exception 'Target payroll period is locked'
        using errcode = 'P0001', hint = 'PERIOD_LOCKED';
    end if;
  else
    -- leave_requests: guard full date-range overlap with any locked payroll period
    if exists (
      select 1 from public.payroll_periods pp
      where pp.status = 'locked'
        and (
          (new.start_date <= pp.end_date and new.end_date >= pp.start_date)
          or (tg_op = 'UPDATE' and old.start_date <= pp.end_date and old.end_date >= pp.start_date)
        )
    ) then
      raise exception 'Target payroll period is locked'
        using errcode = 'P0001', hint = 'PERIOD_LOCKED';
    end if;
  end if;

  return new;
end;
$$;

-- ============================================================================
-- 3. Tighten owner RLS policies so owners can never forge billed_invoice_id
-- ============================================================================
drop policy if exists timesheets_insert on public.timesheets;
create policy timesheets_insert on public.timesheets
  for insert to erp_app
  with check (
    employee_id = (select private.current_user_id())
    and status = 'draft'
    and approved_by is null
    and payroll_period_id is null
    and billed_invoice_id is null
  );

drop policy if exists timesheets_update_owner on public.timesheets;
create policy timesheets_update_owner on public.timesheets
  for update to erp_app
  using (
    employee_id = (select private.current_user_id())
    and status in ('draft', 'rejected')
    and billed_invoice_id is null
  )
  with check (
    employee_id = (select private.current_user_id())
    and status in ('draft', 'submitted')
    and approved_by is null
    and payroll_period_id is null
    and billed_invoice_id is null
  );

-- ============================================================================
-- 4. Update rpc_reverse_invoice to release billed AR timesheets on credit note
-- ============================================================================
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

  if v_inv.direction = 'ar' then
    update public.timesheets
    set billed_invoice_id = null
    where billed_invoice_id = p_invoice_id;
  end if;

  return v_inv;
end;
$$;

revoke all on function public.rpc_reverse_invoice(uuid, uuid, text) from public, erp_app;

-- ============================================================================
-- 5. Atomic PSA Billing RPC: rpc_generate_project_invoice
--    Locks project & eligible unbilled billable timesheets in deterministic ID
--    order so concurrent requests can never double-bill the same hours.
--    When p_offset_account_id is NULL (e.g. PM caller without accounts SELECT),
--    defaults to the first active revenue account ordered by code ASC.
-- ============================================================================
create or replace function public.rpc_generate_project_invoice(
  p_project_id uuid,
  p_actor_id uuid,
  p_invoice_no text,
  p_offset_account_id uuid,
  p_issue_date date,
  p_due_date date,
  p_week_start_from date default null,
  p_week_start_to date default null,
  p_billing_rate_override numeric(18, 2) default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project public.projects%rowtype;
  v_rate numeric(18, 2);
  v_offset_account_id uuid;
  v_offset_account public.accounts%rowtype;
  v_ts_ids uuid[];
  v_total_hours numeric(12, 2);
  v_total_usd numeric(18, 2);
  v_inv public.invoices%rowtype;
begin
  if p_due_date < p_issue_date then
    raise exception 'due_date must be on or after issue_date'
      using errcode = 'P0001', hint = 'INVALID_DATE_RANGE';
  end if;

  if p_week_start_from is not null and p_week_start_to is not null and p_week_start_to < p_week_start_from then
    raise exception 'week_start_to must be on or after week_start_from'
      using errcode = 'P0001', hint = 'INVALID_DATE_RANGE';
  end if;

  select * into v_project
  from public.projects
  where id = p_project_id
  for update;

  if not found then
    raise exception 'Project not found'
      using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;

  v_rate := coalesce(p_billing_rate_override, v_project.billing_rate_usd);
  if v_rate is null or v_rate <= 0 then
    raise exception 'Project billing rate must be greater than zero'
      using errcode = 'P0001', hint = 'INVALID_BILLING_RATE';
  end if;

  if p_offset_account_id is null then
    select id into v_offset_account_id
    from public.accounts
    where type = 'revenue'
      and is_active = true
      and system_code is distinct from 'ar'
    order by code asc
    limit 1;
  else
    v_offset_account_id := p_offset_account_id;
  end if;

  if v_offset_account_id is null then
    raise exception 'No active revenue offset account is configured'
      using errcode = 'P0001', hint = 'INVALID_OFFSET_ACCOUNT';
  end if;

  select * into v_offset_account
  from public.accounts
  where id = v_offset_account_id;

  if not found
    or not v_offset_account.is_active
    or v_offset_account.type not in ('revenue', 'liability')
    or v_offset_account.system_code = 'ar'
  then
    raise exception 'Offset account must be an active revenue or liability account'
      using errcode = 'P0001', hint = 'INVALID_OFFSET_ACCOUNT';
  end if;

  -- Lock eligible unbilled billable timesheets in deterministic ID order
  select array_agg(id order by id), coalesce(round(sum(hours), 2), 0)
  into v_ts_ids, v_total_hours
  from (
    select id, hours
    from public.timesheets
    where project_id = p_project_id
      and status in ('approved', 'locked')
      and is_billable = true
      and billed_invoice_id is null
      and (p_week_start_from is null or week_start >= p_week_start_from)
      and (p_week_start_to is null or week_start <= p_week_start_to)
    order by id
    for update
  ) locked_ts;

  if v_ts_ids is null or array_length(v_ts_ids, 1) is null or v_total_hours <= 0 then
    raise exception 'No unbilled approved or locked billable timesheets found for this project'
      using errcode = 'P0001', hint = 'NO_BILLABLE_TIMESHEETS';
  end if;

  v_total_usd := round(v_total_hours * v_rate, 2);
  if v_total_usd <= 0 then
    raise exception 'Computed invoice total must be greater than zero'
      using errcode = 'P0001', hint = 'INVALID_BILLING_RATE';
  end if;

  insert into public.invoices (
    invoice_no, direction, project_id, offset_account_id, counterparty,
    issue_date, due_date, total_usd, status, created_by
  )
  values (
    p_invoice_no,
    'ar',
    p_project_id,
    v_offset_account_id,
    v_project.client_name,
    p_issue_date,
    p_due_date,
    v_total_usd,
    'submitted',
    p_actor_id
  )
  returning * into v_inv;

  update public.timesheets
  set billed_invoice_id = v_inv.id
  where id = any(v_ts_ids);

  return jsonb_build_object(
    'invoiceId', v_inv.id,
    'billedTimesheetCount', array_length(v_ts_ids, 1),
    'billedHours', v_total_hours,
    'billingRateUsd', v_rate,
    'totalUsd', v_total_usd
  );
end;
$$;

revoke all on function public.rpc_generate_project_invoice(uuid, uuid, text, uuid, date, date, date, date, numeric) from public, erp_app;
