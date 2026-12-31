-- 0010_perf_indexes.sql
-- Wave 2 Performance Indexes & Sargable Dashboard View:
--   1. Composite keyset pagination indexes for audit_logs, timesheets, project_tasks, leave_requests
--   2. Partial status indexes for notifications/summary, aging, and monthly expense KPI
--   3. Rewrite non-sargable (t.week_start + 2) >= cm.month_start in v_dashboard_summary

-- Audit logs (filtered by action or entity_type + keyset sort)
create index if not exists idx_audit_logs_action_cursor
  on public.audit_logs (action, created_at desc, id desc);

create index if not exists idx_audit_logs_entity_cursor
  on public.audit_logs (entity_type, created_at desc, id desc);

-- Timesheets (employee pagination + pending badge count + approved monthly hours)
create index if not exists idx_timesheets_employee_cursor
  on public.timesheets (employee_id, created_at desc, id desc);

create index if not exists idx_timesheets_submitted_project
  on public.timesheets (project_id)
  where status = 'submitted';

create index if not exists idx_timesheets_approved_week
  on public.timesheets (week_start)
  where status in ('approved', 'locked');

-- Project tasks (filtered by project_id or assignee_id + keyset sort)
create index if not exists idx_project_tasks_project_cursor
  on public.project_tasks (project_id, created_at desc, id desc);

create index if not exists idx_project_tasks_assignee_cursor
  on public.project_tasks (assignee_id, created_at desc, id desc);

-- Leave requests (employee self-service pagination)
create index if not exists idx_leave_requests_employee_cursor
  on public.leave_requests (employee_id, created_at desc, id desc);

-- Invoices (aging & submitted notification badge)
create index if not exists idx_invoices_open_status_dir
  on public.invoices (status, direction)
  where status in ('submitted', 'approved');

-- Journal entries (monthly expense KPI)
create index if not exists idx_journal_entries_posted_date
  on public.journal_entries (entry_date)
  where status in ('posted', 'locked');

-- Sargable week_start bounds matching idx_timesheets_approved_week
create or replace view public.v_dashboard_summary
with (security_invoker = true) as
with current_month as (
  select date_trunc('month', now() at time zone 'UTC')::date as month_start,
         (date_trunc('month', now() at time zone 'UTC') + interval '1 month')::date as next_month_start,
         to_char(now() at time zone 'UTC', 'YYYY-MM') as period_key
),
project_logged as (
  select
    p.id,
    p.budget_hours,
    coalesce(sum(t.hours) filter (where t.status in ('approved', 'locked')), 0) as logged_hours
  from public.projects p
  left join public.timesheets t on t.project_id = p.id
  where p.status = 'active'
  group by p.id, p.budget_hours
)
select
  coalesce((select balance_usd from public.accounts where system_code = 'cash' limit 1), 0)::numeric(18, 2) as cash_usd,
  coalesce((select balance_usd from public.accounts where system_code = 'ar' limit 1), 0)::numeric(18, 2) as receivable_usd,
  coalesce((select balance_usd from public.accounts where system_code = 'ap' limit 1), 0)::numeric(18, 2) as payable_usd,
  coalesce((
    select round(sum(jl.debit_usd - jl.credit_usd), 2)
    from public.journal_entries je
    join public.journal_lines jl on jl.entry_id = je.id
    join public.accounts a on a.id = jl.account_id
    cross join current_month cm
    where je.status in ('posted', 'locked')
      and a.type = 'expense'
      and je.entry_date >= cm.month_start
      and je.entry_date < cm.next_month_start
  ), 0)::numeric(18, 2) as month_expenses_usd,
  (select count(*)::int from public.profiles where status = 'active') as headcount,
  (select count(*)::int from public.leave_requests where status = 'submitted') as pending_leaves,
  (select count(distinct employee_id)::int from public.leave_requests
    where status in ('approved', 'locked')
      and (now() at time zone 'UTC')::date between start_date and end_date) as on_leave_today,
  (select period_key from current_month) as current_period_key,
  coalesce((
    select pp.status = 'locked'
    from public.payroll_periods pp
    cross join current_month cm
    where pp.period_key = cm.period_key
    limit 1
  ), false) as current_period_locked,
  (select count(*)::int from public.projects where status = 'active') as active_projects,
  (select count(*)::int from public.timesheets where status = 'submitted') as pending_timesheets,
  coalesce((
    select round(sum(t.hours), 2)
    from public.timesheets t
    cross join current_month cm
    where t.status in ('approved', 'locked')
      and t.week_start >= (cm.month_start - 2)
      and t.week_start < (cm.next_month_start - 2)
  ), 0)::numeric(10, 2) as month_hours,
  (select count(*)::int from project_logged where budget_hours > 0 and logged_hours > budget_hours) as over_budget_projects;
