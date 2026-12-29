-- 0001_schema.sql
-- Standalone PostgreSQL 16 schema for ERP.
-- Tables: users + 11 ERP tables (departments, profiles, accounts, projects,
--         payroll_periods, timesheets, leave_requests, journal_entries,
--         journal_lines, invoices, company_settings).
-- Views:  v_reports_pnl, v_reports_department_cost, v_dashboard_summary,
--         v_project_logged_hours (all security_invoker = true).

-- ============================================================================
-- 1. Authentication Users (owned by erp_admin; inaccessible to erp_app)
-- ============================================================================
create table public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (char_length(trim(email)) > 0),
  password_hash text not null check (char_length(password_hash) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index uq_users_email_lower on public.users (lower(email));

-- ============================================================================
-- 2. Departments (manager_id FK added after profiles exists)
-- ============================================================================
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 2 and 10),
  name text not null check (char_length(trim(name)) > 0),
  manager_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 3. Profiles (1:1 with public.users)
-- ============================================================================
create table public.profiles (
  id uuid primary key references public.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) > 0),
  email text not null unique,
  role text not null check (role in ('admin', 'hr', 'finance', 'pm', 'employee')),
  department_id uuid references public.departments(id) on delete set null,
  position text,
  contract_type text not null default 'full_time'
    check (contract_type in ('full_time', 'probation', 'contractor')),
  annual_leave_balance numeric(5, 1) not null default 12.0
    check (annual_leave_balance >= 0),
  hourly_rate_usd numeric(18, 2) not null default 0
    check (hourly_rate_usd >= 0),
  status text not null default 'invited'
    check (status in ('active', 'invited', 'inactive')),
  created_at timestamptz not null default now()
);

create unique index uq_profiles_email_lower on public.profiles (lower(email));

alter table public.departments
  add constraint fk_departments_manager
  foreign key (manager_id) references public.profiles(id) on delete set null;

-- ============================================================================
-- 4. Chart of Accounts (single base currency USD)
-- ============================================================================
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^\d{3,6}$'),
  name text not null check (char_length(trim(name)) > 0),
  type text not null check (type in ('asset', 'liability', 'equity', 'revenue', 'expense')),
  system_code text unique check (system_code in ('ar', 'ap', 'cash')),
  balance_usd numeric(18, 2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 5. Projects
-- ============================================================================
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 2 and 12),
  name text not null check (char_length(trim(name)) > 0),
  client_name text not null check (char_length(trim(client_name)) > 0),
  pm_id uuid not null references public.profiles(id),
  budget_hours numeric(10, 2) not null default 0 check (budget_hours >= 0),
  budget_usd numeric(18, 2) not null default 0 check (budget_usd >= 0),
  status text not null default 'active' check (status in ('active', 'on_hold', 'closed')),
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 6. Payroll Periods
-- ============================================================================
create table public.payroll_periods (
  id uuid primary key default gen_random_uuid(),
  period_key text not null unique check (period_key ~ '^\d{4}-\d{2}$'),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  status text not null default 'open' check (status in ('open', 'locked')),
  locked_by uuid references public.profiles(id),
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint chk_payroll_period_lock_state check (
    (status = 'open' and locked_at is null)
    or (status = 'locked' and locked_at is not null)
  )
);

-- ============================================================================
-- 7. Weekly Timesheets (week_start must be Monday: ISO day 1)
-- ============================================================================
create table public.timesheets (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles(id),
  project_id uuid not null references public.projects(id),
  week_start date not null check (extract(isodow from week_start) = 1),
  hours numeric(5, 2) not null check (hours > 0 and hours <= 80),
  note text,
  rejection_reason text,
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'approved', 'rejected', 'locked')),
  approved_by uuid references public.profiles(id),
  payroll_period_id uuid references public.payroll_periods(id),
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 8. Leave Requests (half-day increments)
-- ============================================================================
create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles(id),
  leave_type text not null check (leave_type in ('annual', 'sick', 'unpaid')),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  days numeric(5, 1) not null check (days > 0 and mod(days * 2, 1) = 0),
  reason text,
  rejection_reason text,
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'approved', 'rejected', 'locked')),
  approved_by uuid references public.profiles(id),
  payroll_period_id uuid references public.payroll_periods(id),
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 9. Journal Entries (double-entry header)
-- ============================================================================
create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  reference_no text not null unique,
  entry_date date not null,
  description text not null check (char_length(trim(description)) > 0),
  source_type text not null default 'manual'
    check (source_type in ('manual', 'invoice', 'payroll')),
  source_id uuid,
  status text not null default 'posted'
    check (status in ('draft', 'posted', 'locked')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

-- Prevents duplicate auto-posted entries per source record (idempotency)
create unique index uq_journal_entries_source
  on public.journal_entries (source_type, source_id)
  where source_id is not null;

-- ============================================================================
-- 10. Journal Lines (single-side positive check; entry balance trigger in 0002)
-- ============================================================================
create table public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.journal_entries(id) on delete cascade,
  account_id uuid not null references public.accounts(id),
  debit_usd numeric(18, 2) not null default 0 check (debit_usd >= 0),
  credit_usd numeric(18, 2) not null default 0 check (credit_usd >= 0),
  constraint chk_journal_line_single_side check (
    (debit_usd > 0 and credit_usd = 0)
    or (credit_usd > 0 and debit_usd = 0)
  )
);

-- ============================================================================
-- 11. Invoices (AR / AP)
-- ============================================================================
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null unique,
  direction text not null check (direction in ('ar', 'ap')),
  project_id uuid references public.projects(id) on delete set null,
  offset_account_id uuid not null references public.accounts(id),
  counterparty text not null check (char_length(trim(counterparty)) > 0),
  issue_date date not null,
  due_date date not null check (due_date >= issue_date),
  total_usd numeric(18, 2) not null check (total_usd > 0),
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'approved', 'rejected', 'locked')),
  journal_entry_id uuid unique references public.journal_entries(id),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 12. Company Settings (singleton row id = true)
-- ============================================================================
create table public.company_settings (
  id boolean primary key default true check (id = true),
  company_name text not null default '',
  email_domain text not null default 'software.com',
  card_brand text not null default 'Software Corp',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

insert into public.company_settings (id) values (true)
on conflict (id) do nothing;

-- ============================================================================
-- Indexes: Keyset pagination (created_at DESC, id DESC) & common lookups
-- ============================================================================
create index idx_users_cursor on public.users (created_at desc, id desc);
create index idx_departments_cursor on public.departments (created_at desc, id desc);
create index idx_profiles_cursor on public.profiles (created_at desc, id desc);
create index idx_accounts_cursor on public.accounts (created_at desc, id desc);
create index idx_projects_cursor on public.projects (created_at desc, id desc);
create index idx_payroll_periods_cursor on public.payroll_periods (created_at desc, id desc);
create index idx_timesheets_cursor on public.timesheets (created_at desc, id desc);
create index idx_leave_requests_cursor on public.leave_requests (created_at desc, id desc);
create index idx_journal_entries_cursor on public.journal_entries (created_at desc, id desc);
create index idx_invoices_cursor on public.invoices (created_at desc, id desc);

create index idx_profiles_department_id on public.profiles (department_id);
create index idx_projects_pm_id on public.projects (pm_id);
create index idx_timesheets_employee_week on public.timesheets (employee_id, week_start);
create unique index uq_timesheets_emp_proj_week
  on public.timesheets (employee_id, project_id, week_start)
  where status <> 'rejected';
create index idx_timesheets_project_status on public.timesheets (project_id, status);
create index idx_timesheets_payroll_period on public.timesheets (payroll_period_id);
create index idx_leave_requests_employee_start on public.leave_requests (employee_id, start_date);
create index idx_leave_requests_status on public.leave_requests (status);
create index idx_leave_requests_payroll_period on public.leave_requests (payroll_period_id);
create index idx_journal_lines_entry on public.journal_lines (entry_id);
create index idx_journal_lines_account on public.journal_lines (account_id);
create index idx_invoices_direction_status on public.invoices (direction, status);
create index idx_invoices_project_id on public.invoices (project_id);

-- ============================================================================
-- Read-only Reporting Views (security_invoker = true respects caller RLS)
-- ============================================================================
create or replace view public.v_reports_pnl
with (security_invoker = true) as
select
  to_char(je.entry_date, 'YYYY-MM') as period,
  a.id as account_id,
  a.code as account_code,
  a.type as account_type,
  a.name as label,
  round(
    sum(
      case
        when a.type = 'revenue' then jl.credit_usd - jl.debit_usd
        else jl.debit_usd - jl.credit_usd
      end
    ),
    2
  ) as amount_usd
from public.journal_entries je
join public.journal_lines jl on jl.entry_id = je.id
join public.accounts a on a.id = jl.account_id
where je.status in ('posted', 'locked')
  and a.type in ('revenue', 'expense')
group by to_char(je.entry_date, 'YYYY-MM'), a.id, a.code, a.type, a.name;

create or replace view public.v_reports_department_cost
with (security_invoker = true) as
select
  to_char(t.week_start + 2, 'YYYY-MM') as period,
  d.id as department_id,
  coalesce(d.name, 'Unassigned') as label,
  round(sum(t.hours), 2) as total_hours,
  round(sum(t.hours * p.hourly_rate_usd), 2) as amount_usd
from public.timesheets t
join public.profiles p on p.id = t.employee_id
left join public.departments d on d.id = p.department_id
where t.status in ('approved', 'locked')
group by to_char(t.week_start + 2, 'YYYY-MM'), d.id, coalesce(d.name, 'Unassigned');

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
      and (t.week_start + 2) >= cm.month_start
      and (t.week_start + 2) < cm.next_month_start
  ), 0)::numeric(10, 2) as month_hours,
  (select count(*)::int from project_logged where budget_hours > 0 and logged_hours > budget_hours) as over_budget_projects;

create or replace view public.v_project_logged_hours
with (security_invoker = true) as
select
  project_id,
  round(sum(hours), 2)::numeric(10, 2) as logged_hours
from public.timesheets
where status in ('approved', 'locked')
group by project_id;

create or replace view public.v_reports_project_hours
with (security_invoker = true) as
select
  to_char(t.week_start + 2, 'YYYY-MM') as period,
  p.id as project_id,
  p.code as project_code,
  p.name as label,
  round(sum(t.hours), 2)::numeric(10, 2) as total_hours
from public.timesheets t
join public.projects p on p.id = t.project_id
where t.status in ('approved', 'locked')
group by to_char(t.week_start + 2, 'YYYY-MM'), p.id, p.code, p.name;
