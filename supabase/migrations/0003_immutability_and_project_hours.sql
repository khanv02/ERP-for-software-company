-- 0003_immutability_and_project_hours.sql
-- Protect approved/locked invoices and posted/locked journal entries from mutation,
-- add rejection_reason columns for timesheets & leave_requests,
-- and provide v_project_logged_hours view for bounded project-hours aggregation.

-- ============================================================================
-- 1. Prevent mutation of approved or locked invoices
-- ============================================================================
create or replace function public.prevent_approved_invoice_mutation()
returns trigger
language plpgsql
as $$
begin
  if old.status in ('approved', 'locked') then
    raise exception 'Approved or locked invoice cannot be modified or deleted'
      using errcode = 'P0001', hint = 'LOCKED_RECORD';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger trg_invoices_prevent_approved
  before update or delete on public.invoices
  for each row execute function public.prevent_approved_invoice_mutation();

-- ============================================================================
-- 2. Prevent mutation of posted journal entries & lines (allow posted -> locked only)
-- ============================================================================
create or replace function public.prevent_posted_journal_mutation()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'posted' then
    if tg_op = 'UPDATE'
      and new.status = 'locked'
      and new.reference_no is not distinct from old.reference_no
      and new.entry_date is not distinct from old.entry_date
      and new.description is not distinct from old.description
      and new.source_type is not distinct from old.source_type
      and new.source_id is not distinct from old.source_id
      and new.created_by is not distinct from old.created_by
    then
      return new;
    end if;
    raise exception 'Posted journal entry cannot be modified or deleted'
      using errcode = 'P0001', hint = 'LOCKED_RECORD';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger trg_journal_entries_prevent_posted
  before update or delete on public.journal_entries
  for each row execute function public.prevent_posted_journal_mutation();

-- Note: only guard UPDATE/DELETE on journal_lines because rpc_create_journal_entry
-- and rpc_approve_invoice insert the 'posted' header row first, then its lines.
create or replace function public.prevent_posted_journal_line_mutation()
returns trigger
language plpgsql
as $$
declare
  v_status text;
begin
  select status into v_status from public.journal_entries where id = old.entry_id;
  if v_status in ('posted', 'locked') then
    raise exception 'Cannot mutate lines of a posted or locked journal entry'
      using errcode = 'P0001', hint = 'LOCKED_RECORD';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger trg_journal_lines_prevent_posted
  before update or delete on public.journal_lines
  for each row execute function public.prevent_posted_journal_line_mutation();

-- ============================================================================
-- 3. Persist rejection reason on timesheets & leave requests
-- ============================================================================
alter table public.timesheets
  add column if not exists rejection_reason text;

alter table public.leave_requests
  add column if not exists rejection_reason text;

-- ============================================================================
-- 4. Aggregated logged hours per project (respects caller RLS)
-- ============================================================================
create or replace view public.v_project_logged_hours
with (security_invoker = true) as
select
  project_id,
  round(sum(hours), 2)::numeric(10, 2) as logged_hours
from public.timesheets
where status in ('approved', 'locked')
group by project_id;
