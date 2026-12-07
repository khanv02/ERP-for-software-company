-- 0002_rls_and_lock_triggers.sql
-- Row-Level Security (V3), immutability & locked-period triggers (V4, V12),
-- deferred double-entry balance trigger (V6), and atomic transactional RPCs (V5, V6, V7, V13).

-- ============================================================================
-- 1. RLS helper (SECURITY DEFINER avoids infinite recursion on profiles RLS)
-- ============================================================================
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

revoke all on function public.current_user_role() from public;
grant execute on function public.current_user_role() to authenticated;

-- ============================================================================
-- 2. Enable RLS on all 10 tables (V3)
-- ============================================================================
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.projects enable row level security;
alter table public.payroll_periods enable row level security;
alter table public.timesheets enable row level security;
alter table public.leave_requests enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;
alter table public.invoices enable row level security;

-- Profiles: own row for everyone; admin/hr/finance/pm can read directory; admin writes
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or public.current_user_role() in ('admin', 'hr', 'finance', 'pm')
  );

create policy profiles_admin_write on public.profiles
  for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- Departments: read admin|hr|finance|pm; write admin|hr
create policy departments_select on public.departments
  for select to authenticated
  using (public.current_user_role() in ('admin', 'hr', 'finance', 'pm'));

create policy departments_write on public.departments
  for all to authenticated
  using (public.current_user_role() in ('admin', 'hr'))
  with check (public.current_user_role() in ('admin', 'hr'));

-- Accounts: read admin|finance|hr; write admin|finance
create policy accounts_select on public.accounts
  for select to authenticated
  using (public.current_user_role() in ('admin', 'finance', 'hr'));

create policy accounts_write on public.accounts
  for all to authenticated
  using (public.current_user_role() in ('admin', 'finance'))
  with check (public.current_user_role() in ('admin', 'finance'));

-- Projects: all roles read; admin writes all, pm creates & updates own projects
create policy projects_select on public.projects
  for select to authenticated
  using (public.current_user_role() in ('admin', 'pm', 'finance', 'hr', 'employee'));

create policy projects_insert on public.projects
  for insert to authenticated
  with check (public.current_user_role() in ('admin', 'pm'));

create policy projects_update on public.projects
  for update to authenticated
  using (
    public.current_user_role() = 'admin'
    or (public.current_user_role() = 'pm' and pm_id = auth.uid())
  )
  with check (
    public.current_user_role() = 'admin'
    or (public.current_user_role() = 'pm' and pm_id = auth.uid())
  );

create policy projects_delete on public.projects
  for delete to authenticated
  using (public.current_user_role() = 'admin');

-- Payroll periods: all roles read lock status; admin|hr write
create policy payroll_periods_select on public.payroll_periods
  for select to authenticated
  using (public.current_user_role() in ('admin', 'hr', 'finance', 'pm', 'employee'));

create policy payroll_periods_write on public.payroll_periods
  for all to authenticated
  using (public.current_user_role() in ('admin', 'hr'))
  with check (public.current_user_role() in ('admin', 'hr'));

-- Timesheets: owner reads/writes draft; assigned PM or admin approves/rejects (V3)
create policy timesheets_select on public.timesheets
  for select to authenticated
  using (
    employee_id = auth.uid()
    or public.current_user_role() in ('admin', 'hr', 'finance')
    or (
      public.current_user_role() = 'pm'
      and exists (
        select 1 from public.projects p
        where p.id = timesheets.project_id and p.pm_id = auth.uid()
      )
    )
  );

create policy timesheets_insert on public.timesheets
  for insert to authenticated
  with check (
    employee_id = auth.uid()
    and status = 'draft'
    and approved_by is null
    and payroll_period_id is null
  );

create policy timesheets_update_owner on public.timesheets
  for update to authenticated
  using (employee_id = auth.uid() and status = 'draft')
  with check (
    employee_id = auth.uid()
    and status in ('draft', 'submitted')
    and approved_by is null
    and payroll_period_id is null
  );

create policy timesheets_update_approver on public.timesheets
  for update to authenticated
  using (
    public.current_user_role() = 'admin'
    or (
      public.current_user_role() = 'pm'
      and exists (
        select 1 from public.projects p
        where p.id = timesheets.project_id and p.pm_id = auth.uid()
      )
    )
  )
  with check (
    public.current_user_role() = 'admin'
    or (
      public.current_user_role() = 'pm'
      and exists (
        select 1 from public.projects p
        where p.id = timesheets.project_id and p.pm_id = auth.uid()
      )
    )
  );

create policy timesheets_delete on public.timesheets
  for delete to authenticated
  using (
    (employee_id = auth.uid() and status = 'draft')
    or public.current_user_role() = 'admin'
  );

-- Leave requests: owner reads/writes draft; hr|admin approve/reject
create policy leave_requests_select on public.leave_requests
  for select to authenticated
  using (
    employee_id = auth.uid()
    or public.current_user_role() in ('admin', 'hr')
  );

create policy leave_requests_insert on public.leave_requests
  for insert to authenticated
  with check (
    employee_id = auth.uid()
    and status = 'draft'
    and approved_by is null
    and payroll_period_id is null
  );

create policy leave_requests_update_owner on public.leave_requests
  for update to authenticated
  using (employee_id = auth.uid() and status = 'draft')
  with check (
    employee_id = auth.uid()
    and status in ('draft', 'submitted')
    and approved_by is null
    and payroll_period_id is null
  );

create policy leave_requests_update_approver on public.leave_requests
  for update to authenticated
  using (public.current_user_role() in ('admin', 'hr'))
  with check (public.current_user_role() in ('admin', 'hr'));

create policy leave_requests_delete on public.leave_requests
  for delete to authenticated
  using (
    (employee_id = auth.uid() and status = 'draft')
    or public.current_user_role() = 'admin'
  );

-- Invoices & Journal tables: finance|admin only
create policy invoices_all on public.invoices
  for all to authenticated
  using (public.current_user_role() in ('admin', 'finance'))
  with check (public.current_user_role() in ('admin', 'finance'));

create policy journal_entries_all on public.journal_entries
  for all to authenticated
  using (public.current_user_role() in ('admin', 'finance'))
  with check (public.current_user_role() in ('admin', 'finance'));

create policy journal_lines_all on public.journal_lines
  for all to authenticated
  using (public.current_user_role() in ('admin', 'finance'))
  with check (public.current_user_role() in ('admin', 'finance'));

-- ============================================================================
-- 3. Immutability triggers (V4)
-- ============================================================================
create or replace function public.prevent_locked_mutation()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'locked' then
    raise exception 'Locked record cannot be modified or deleted'
      using errcode = 'P0001', hint = 'LOCKED_RECORD';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger trg_timesheets_prevent_locked
  before update or delete on public.timesheets
  for each row execute function public.prevent_locked_mutation();

create trigger trg_leave_requests_prevent_locked
  before update or delete on public.leave_requests
  for each row execute function public.prevent_locked_mutation();

create trigger trg_payroll_periods_prevent_locked
  before update or delete on public.payroll_periods
  for each row execute function public.prevent_locked_mutation();

create trigger trg_journal_entries_prevent_locked
  before update or delete on public.journal_entries
  for each row execute function public.prevent_locked_mutation();

create or replace function public.prevent_locked_journal_line_mutation()
returns trigger
language plpgsql
as $$
declare
  v_entry_id uuid;
  v_status text;
begin
  v_entry_id := coalesce(new.entry_id, old.entry_id);
  select status into v_status from public.journal_entries where id = v_entry_id;
  if v_status = 'locked' then
    raise exception 'Cannot mutate lines of a locked journal entry'
      using errcode = 'P0001', hint = 'LOCKED_RECORD';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger trg_journal_lines_prevent_locked
  before insert or update or delete on public.journal_lines
  for each row execute function public.prevent_locked_journal_line_mutation();

-- ============================================================================
-- 4. Payroll period overlap & locked-period write guards (V12)
-- ============================================================================
create or replace function public.prevent_payroll_period_overlap()
returns trigger
language plpgsql
as $$
begin
  if exists (
    select 1 from public.payroll_periods pp
    where pp.id <> new.id
      and pp.start_date <= new.end_date
      and pp.end_date >= new.start_date
  ) then
    raise exception 'Payroll period overlaps with an existing period'
      using errcode = 'P0001', hint = 'PERIOD_OVERLAP';
  end if;
  return new;
end;
$$;

create trigger trg_payroll_periods_no_overlap
  before insert or update on public.payroll_periods
  for each row execute function public.prevent_payroll_period_overlap();

create or replace function public.prevent_write_in_locked_period()
returns trigger
language plpgsql
as $$
declare
  v_new_anchor date;
  v_old_anchor date;
begin
  -- Allow atomic transition approved -> locked during payroll close (V5)
  if tg_op = 'UPDATE' and old.status = 'approved' and new.status = 'locked' then
    return new;
  end if;

  if tg_table_name = 'timesheets' then
    v_new_anchor := new.week_start + 2;
    v_old_anchor := case when tg_op = 'UPDATE' then old.week_start + 2 else null end;
  else
    v_new_anchor := new.start_date;
    v_old_anchor := case when tg_op = 'UPDATE' then old.start_date else null end;
  end if;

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

  return new;
end;
$$;

create trigger trg_timesheets_locked_period
  before insert or update on public.timesheets
  for each row execute function public.prevent_write_in_locked_period();

create trigger trg_leave_requests_locked_period
  before insert or update on public.leave_requests
  for each row execute function public.prevent_write_in_locked_period();

-- ============================================================================
-- 5. Deferred double-entry balance trigger (V6)
-- ============================================================================
create or replace function public.check_journal_entry_balanced()
returns trigger
language plpgsql
as $$
declare
  v_entry_id uuid;
  v_status text;
  v_line_count int;
  v_debit numeric(18, 2);
  v_credit numeric(18, 2);
begin
  if tg_table_name = 'journal_entries' then
    v_entry_id := new.id;
  else
    v_entry_id := coalesce(new.entry_id, old.entry_id);
  end if;

  select status into v_status from public.journal_entries where id = v_entry_id;
  -- Entry deleted (e.g. cascade) or still draft
  if v_status is null or v_status = 'draft' then
    return null;
  end if;

  select count(*), coalesce(sum(debit_usd), 0), coalesce(sum(credit_usd), 0)
  into v_line_count, v_debit, v_credit
  from public.journal_lines
  where entry_id = v_entry_id;

  if v_line_count < 2 or v_debit <> v_credit then
    raise exception 'Journal entry % is unbalanced (lines=%, debit=%, credit=%)',
      v_entry_id, v_line_count, v_debit, v_credit
      using errcode = 'P0001', hint = 'UNBALANCED_JOURNAL';
  end if;

  return null;
end;
$$;

create constraint trigger trg_journal_lines_balanced
  after insert or update or delete on public.journal_lines
  deferrable initially deferred
  for each row execute function public.check_journal_entry_balanced();

create constraint trigger trg_journal_entries_balanced
  after insert or update on public.journal_entries
  deferrable initially deferred
  for each row execute function public.check_journal_entry_balanced();

-- ============================================================================
-- 6. Atomic transactional RPCs (V5, V6, V7, V13)
-- ============================================================================

-- Internal helper: adjust account balance following normal-balance sign convention
create or replace function public.apply_journal_line_to_account(
  p_account_id uuid,
  p_debit_usd numeric(18, 2),
  p_credit_usd numeric(18, 2)
)
returns void
language plpgsql
set search_path = public
as $$
begin
  update public.accounts
  set balance_usd = balance_usd + case
    when type in ('asset', 'expense') then p_debit_usd - p_credit_usd
    else p_credit_usd - p_debit_usd
  end
  where id = p_account_id;
end;
$$;

-- V5: Atomically lock payroll period + approved timesheets & leave requests
create or replace function public.rpc_lock_payroll_period(
  p_period_id uuid,
  p_locked_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period public.payroll_periods%rowtype;
  v_locked_timesheets int;
  v_locked_leaves int;
begin
  select * into v_period
  from public.payroll_periods
  where id = p_period_id
  for update;

  if not found then
    raise exception 'Payroll period not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_period.status = 'locked' then
    raise exception 'Payroll period already locked' using errcode = 'P0001', hint = 'ALREADY_LOCKED';
  end if;

  update public.payroll_periods
  set status = 'locked',
      locked_by = p_locked_by,
      locked_at = now()
  where id = p_period_id
  returning * into v_period;

  update public.timesheets
  set status = 'locked',
      payroll_period_id = p_period_id
  where status = 'approved'
    and (week_start + 2) between v_period.start_date and v_period.end_date;
  get diagnostics v_locked_timesheets = row_count;

  update public.leave_requests
  set status = 'locked',
      payroll_period_id = p_period_id
  where status = 'approved'
    and start_date between v_period.start_date and v_period.end_date;
  get diagnostics v_locked_leaves = row_count;

  return jsonb_build_object(
    'id', v_period.id,
    'periodKey', v_period.period_key,
    'startDate', v_period.start_date,
    'endDate', v_period.end_date,
    'status', v_period.status,
    'lockedBy', v_period.locked_by,
    'lockedAt', v_period.locked_at,
    'lockedTimesheets', v_locked_timesheets,
    'lockedLeaves', v_locked_leaves
  );
end;
$$;

-- V13: Atomically approve leave request & deduct annual_leave_balance
create or replace function public.rpc_approve_leave_request(
  p_leave_id uuid,
  p_approved_by uuid
)
returns public.leave_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_leave public.leave_requests%rowtype;
  v_balance numeric(5, 1);
begin
  select * into v_leave
  from public.leave_requests
  where id = p_leave_id
  for update;

  if not found then
    raise exception 'Leave request not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_leave.status <> 'submitted' then
    raise exception 'Leave request must be submitted to approve'
      using errcode = 'P0001', hint = 'INVALID_STATUS';
  end if;

  if v_leave.leave_type = 'annual' then
    select annual_leave_balance into v_balance
    from public.profiles
    where id = v_leave.employee_id
    for update;

    if v_balance is null or v_balance < v_leave.days then
      raise exception 'Insufficient annual leave balance'
        using errcode = 'P0001', hint = 'INSUFFICIENT_LEAVE';
    end if;

    update public.profiles
    set annual_leave_balance = annual_leave_balance - v_leave.days
    where id = v_leave.employee_id;
  end if;

  update public.leave_requests
  set status = 'approved',
      approved_by = p_approved_by
  where id = p_leave_id
  returning * into v_leave;

  return v_leave;
end;
$$;

-- V7: Idempotently approve invoice & auto-post balanced journal entry
create or replace function public.rpc_approve_invoice(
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
  v_control_account_id uuid;
  v_entry_id uuid;
  v_ref_no text;
begin
  select * into v_inv
  from public.invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'Invoice not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;

  -- Idempotent return if already approved & linked
  if v_inv.status = 'approved' and v_inv.journal_entry_id is not null then
    return v_inv;
  end if;

  if v_inv.status <> 'submitted' then
    raise exception 'Invoice must be submitted to approve'
      using errcode = 'P0001', hint = 'INVALID_STATUS';
  end if;

  select id into v_control_account_id
  from public.accounts
  where system_code = v_inv.direction
    and is_active = true
  limit 1;

  if v_control_account_id is null then
    raise exception 'Active control account for % not configured', v_inv.direction
      using errcode = 'P0001', hint = 'MISSING_CONTROL_ACCOUNT';
  end if;
  if v_inv.offset_account_id = v_control_account_id then
    raise exception 'Offset account cannot equal control account'
      using errcode = 'P0001', hint = 'INVALID_OFFSET_ACCOUNT';
  end if;

  -- Lock both accounts in deterministic ID order to avoid deadlocks under concurrent approvals
  perform 1 from public.accounts
  where id in (v_control_account_id, v_inv.offset_account_id)
  order by id
  for update;

  v_ref_no := 'INV-' || v_inv.invoice_no;

  insert into public.journal_entries (
    reference_no, entry_date, description, source_type, source_id, status, created_by
  )
  values (
    v_ref_no,
    v_inv.issue_date,
    'Auto-posted from invoice ' || v_inv.invoice_no || ' (' || v_inv.counterparty || ')',
    'invoice',
    v_inv.id,
    'posted',
    p_actor_id
  )
  returning id into v_entry_id;

  if v_inv.direction = 'ar' then
    -- AR: Debit Accounts Receivable, Credit Offset (Revenue)
    insert into public.journal_lines (entry_id, account_id, debit_usd, credit_usd) values
      (v_entry_id, v_control_account_id, v_inv.total_usd, 0),
      (v_entry_id, v_inv.offset_account_id, 0, v_inv.total_usd);

    perform public.apply_journal_line_to_account(v_control_account_id, v_inv.total_usd, 0);
    perform public.apply_journal_line_to_account(v_inv.offset_account_id, 0, v_inv.total_usd);
  else
    -- AP: Debit Offset (Expense/Asset), Credit Accounts Payable
    insert into public.journal_lines (entry_id, account_id, debit_usd, credit_usd) values
      (v_entry_id, v_inv.offset_account_id, v_inv.total_usd, 0),
      (v_entry_id, v_control_account_id, 0, v_inv.total_usd);

    perform public.apply_journal_line_to_account(v_inv.offset_account_id, v_inv.total_usd, 0);
    perform public.apply_journal_line_to_account(v_control_account_id, 0, v_inv.total_usd);
  end if;

  update public.invoices
  set status = 'approved',
      journal_entry_id = v_entry_id
  where id = p_invoice_id
  returning * into v_inv;

  return v_inv;
end;
$$;

-- V6: Atomically create manual balanced journal entry & update account balances
create or replace function public.rpc_create_journal_entry(
  p_reference_no text,
  p_entry_date date,
  p_description text,
  p_created_by uuid,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry_id uuid;
  v_line jsonb;
  v_account_id uuid;
  v_debit numeric(18, 2);
  v_credit numeric(18, 2);
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 2 then
    raise exception 'Journal entry requires at least 2 lines'
      using errcode = 'P0001', hint = 'UNBALANCED_JOURNAL';
  end if;

  -- Lock referenced accounts in deterministic ID order to prevent deadlocks
  perform 1 from public.accounts
  where id in (
    select distinct (elem->>'accountId')::uuid
    from jsonb_array_elements(p_lines) as elem
  )
  order by id
  for update;

  insert into public.journal_entries (
    reference_no, entry_date, description, source_type, status, created_by
  )
  values (
    p_reference_no, p_entry_date, p_description, 'manual', 'posted', p_created_by
  )
  returning id into v_entry_id;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_account_id := (v_line->>'accountId')::uuid;
    v_debit := coalesce((v_line->>'debitUsd')::numeric(18, 2), 0);
    v_credit := coalesce((v_line->>'creditUsd')::numeric(18, 2), 0);

    insert into public.journal_lines (entry_id, account_id, debit_usd, credit_usd)
    values (v_entry_id, v_account_id, v_debit, v_credit);

    perform public.apply_journal_line_to_account(v_account_id, v_debit, v_credit);
  end loop;

  return v_entry_id;
end;
$$;

-- Restrict atomic SECURITY DEFINER RPCs to service_role only (Hono enforces RBAC first)
revoke all on function public.apply_journal_line_to_account(uuid, numeric, numeric) from public;
revoke all on function public.rpc_lock_payroll_period(uuid, uuid) from public;
revoke all on function public.rpc_approve_leave_request(uuid, uuid) from public;
revoke all on function public.rpc_approve_invoice(uuid, uuid) from public;
revoke all on function public.rpc_create_journal_entry(text, date, text, uuid, jsonb) from public;

grant execute on function public.rpc_lock_payroll_period(uuid, uuid) to service_role;
grant execute on function public.rpc_approve_leave_request(uuid, uuid) to service_role;
grant execute on function public.rpc_approve_invoice(uuid, uuid) to service_role;
grant execute on function public.rpc_create_journal_entry(text, date, text, uuid, jsonb) to service_role;
