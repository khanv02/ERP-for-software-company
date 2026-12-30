-- 0008_dynamic_rbac.sql
-- Phase 2 Dynamic Custom Roles (Permission-Based RBAC + PostgreSQL RLS):
--   1. public.roles, public.permissions, public.role_permissions
--   2. Seed 25 orthogonal permissions, 5 system roles + `executive` read-only role
--   3. Replace static profiles_role_check with FK to public.roles(slug)
--   4. Protect system roles & admin permissions with triggers
--   5. Add private.has_permission(text) & private.is_active_user() RLS helpers
--   6. Rewrite all table RLS policies to evaluate permissions dynamically

-- ============================================================================
-- 1. Dynamic RBAC Tables
-- ============================================================================
create table if not exists public.roles (
  slug text primary key check (slug ~ '^[a-z][a-z0-9_-]{1,31}$'),
  name text not null check (char_length(trim(name)) between 2 and 60),
  description text check (description is null or char_length(description) <= 240),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.permissions (
  code text primary key,
  domain text not null,
  label text not null,
  description text
);

create table if not exists public.role_permissions (
  role_slug text not null references public.roles(slug) on delete cascade,
  permission_code text not null references public.permissions(code) on delete cascade,
  primary key (role_slug, permission_code)
);

create index if not exists idx_role_permissions_code
  on public.role_permissions (permission_code);

-- ============================================================================
-- 2. Seed Fixed Permission Catalog (25 permissions)
-- ============================================================================
insert into public.permissions (code, domain, label) values
  ('admin:users',                  'admin',       'Manage Users & Provisioning'),
  ('admin:roles',                  'admin',       'Manage Roles & Permissions'),
  ('admin:settings',               'admin',       'Edit Company Settings'),
  ('admin:audit_logs',             'admin',       'View Audit Logs'),
  ('master_data:departments:read', 'master_data', 'Read Departments'),
  ('master_data:departments:write','master_data', 'Manage Departments'),
  ('master_data:accounts:read',    'master_data', 'Read Chart of Accounts'),
  ('master_data:accounts:write',   'master_data', 'Manage Chart of Accounts'),
  ('hr:directory:read',            'hr',          'Read Staff Directory'),
  ('hr:profiles:read',             'hr',          'Read Full HR Profiles & Rates'),
  ('hr:leaves:approve',            'hr',          'Approve / Reject Leaves'),
  ('hr:payroll:manage',            'hr',          'Manage & Lock Payroll Periods'),
  ('projects:read_all',            'projects',    'View All Projects & Tasks'),
  ('projects:manage_own',          'projects',    'Manage Own Projects & Approve TS'),
  ('projects:manage_all',          'projects',    'Manage All Projects & Approve TS'),
  ('projects:bill',                'projects',    'Generate AR Invoices from Hours'),
  ('finance:invoices:read',        'finance',     'View AR / AP Invoices'),
  ('finance:invoices:write',       'finance',     'Create & Edit Draft Invoices'),
  ('finance:invoices:approve',     'finance',     'Approve, Pay & Credit-Note Invoices'),
  ('finance:journals:read',        'finance',     'View General Ledger Journals'),
  ('finance:journals:write',       'finance',     'Post Manual Journal Entries'),
  ('reports:dashboard',            'reports',     'Access Role Dashboard'),
  ('reports:finance',              'reports',     'View P&L, Aging & Margin Reports'),
  ('reports:hr',                   'reports',     'View Department Cost & HR Utilization'),
  ('reports:projects',             'reports',     'View Project Hours & Profitability')
on conflict (code) do update set
  domain = excluded.domain,
  label = excluded.label;

-- ============================================================================
-- 3. Seed 5 System Roles + `executive` (Read-Only Leadership)
-- ============================================================================
insert into public.roles (slug, name, description, is_system) values
  ('admin',     'Administrator',         'Full system access, user provisioning, RBAC builder, settings & audit logs.', true),
  ('hr',        'HR & Payroll',          'Employee directory, leave approvals, utilization analytics & payroll period lock.', true),
  ('finance',   'Finance & Accounting',  'Chart of Accounts, AR/AP invoices, double-entry ledger, aging & P&L reports.', true),
  ('pm',        'Project Manager',       'Owned projects, Kanban tasks, budget burn, timesheet approvals & PSA billing.', true),
  ('employee',  'Employee',              'Self-service workspace: assigned tasks, timesheets, leaves, payslips & profile.', true),
  ('executive', 'Executive (Read-Only)', 'CFO / Leadership read-only visibility across dashboards, reports, finance, HR, projects & audit logs.', false)
on conflict (slug) do nothing;

-- admin: all 25 permissions
insert into public.role_permissions (role_slug, permission_code)
select 'admin', code from public.permissions
on conflict do nothing;

-- hr
insert into public.role_permissions (role_slug, permission_code) values
  ('hr', 'master_data:departments:read'),
  ('hr', 'master_data:departments:write'),
  ('hr', 'master_data:accounts:read'),
  ('hr', 'hr:directory:read'),
  ('hr', 'hr:profiles:read'),
  ('hr', 'hr:leaves:approve'),
  ('hr', 'hr:payroll:manage'),
  ('hr', 'projects:read_all'),
  ('hr', 'reports:dashboard'),
  ('hr', 'reports:hr'),
  ('hr', 'reports:projects')
on conflict do nothing;

-- finance
insert into public.role_permissions (role_slug, permission_code) values
  ('finance', 'master_data:departments:read'),
  ('finance', 'master_data:accounts:read'),
  ('finance', 'master_data:accounts:write'),
  ('finance', 'projects:read_all'),
  ('finance', 'projects:bill'),
  ('finance', 'finance:invoices:read'),
  ('finance', 'finance:invoices:write'),
  ('finance', 'finance:invoices:approve'),
  ('finance', 'finance:journals:read'),
  ('finance', 'finance:journals:write'),
  ('finance', 'reports:dashboard'),
  ('finance', 'reports:finance'),
  ('finance', 'reports:projects')
on conflict do nothing;

-- pm
insert into public.role_permissions (role_slug, permission_code) values
  ('pm', 'master_data:departments:read'),
  ('pm', 'hr:directory:read'),
  ('pm', 'projects:manage_own'),
  ('pm', 'projects:bill'),
  ('pm', 'reports:dashboard'),
  ('pm', 'reports:projects')
on conflict do nothing;

-- executive (read-only across all modules + audit logs)
insert into public.role_permissions (role_slug, permission_code) values
  ('executive', 'admin:audit_logs'),
  ('executive', 'master_data:departments:read'),
  ('executive', 'master_data:accounts:read'),
  ('executive', 'hr:directory:read'),
  ('executive', 'hr:profiles:read'),
  ('executive', 'projects:read_all'),
  ('executive', 'finance:invoices:read'),
  ('executive', 'finance:journals:read'),
  ('executive', 'reports:dashboard'),
  ('executive', 'reports:finance'),
  ('executive', 'reports:hr'),
  ('executive', 'reports:projects')
on conflict do nothing;

-- ============================================================================
-- 4. Replace static profiles_role_check with FK to public.roles(slug)
-- ============================================================================
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  drop constraint if exists fk_profiles_role;

alter table public.profiles
  add constraint fk_profiles_role
  foreign key (role) references public.roles(slug)
  on update restrict on delete restrict;

-- ============================================================================
-- 5. System Role & Admin Lockout Protection Triggers
-- ============================================================================
create or replace function public.prevent_system_role_delete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.is_system then
    raise exception 'Built-in system role % cannot be deleted', old.slug
      using errcode = 'P0001', hint = 'SYSTEM_ROLE_PROTECTED';
  end if;
  return old;
end;
$$;

drop trigger if exists trg_roles_protect_system on public.roles;
create trigger trg_roles_protect_system
  before delete on public.roles
  for each row execute function public.prevent_system_role_delete();

create or replace function public.prevent_admin_permission_removal()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.role_slug = 'admin' then
    raise exception 'Permissions cannot be removed from the built-in admin role'
      using errcode = 'P0001', hint = 'SYSTEM_ROLE_PROTECTED';
  end if;
  return old;
end;
$$;

drop trigger if exists trg_role_permissions_protect_admin on public.role_permissions;
create trigger trg_role_permissions_protect_admin
  before delete on public.role_permissions
  for each row execute function public.prevent_admin_permission_removal();

-- Least-privilege read grants for erp_app (mutations strictly via backend adminPool)
grant select on table
  public.roles,
  public.permissions,
  public.role_permissions
to erp_app;

alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;

drop policy if exists roles_select on public.roles;
create policy roles_select on public.roles
  for select to erp_app using (true);

drop policy if exists permissions_select on public.permissions;
create policy permissions_select on public.permissions
  for select to erp_app using (true);

drop policy if exists role_permissions_select on public.role_permissions;
create policy role_permissions_select on public.role_permissions
  for select to erp_app using (true);

-- ============================================================================
-- 6. Dynamic Permission Helpers for PostgreSQL RLS
-- ============================================================================
create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = private.current_user_id()
      and status = 'active'
  );
$$;

create or replace function private.has_permission(p_perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles pr
    join public.role_permissions rp on rp.role_slug = pr.role
    where pr.id = private.current_user_id()
      and pr.status = 'active'
      and rp.permission_code = p_perm
  );
$$;

revoke all on function private.is_active_user() from public;
revoke all on function private.has_permission(text) from public;
grant execute on function private.is_active_user() to erp_app;
grant execute on function private.has_permission(text) to erp_app;

-- ============================================================================
-- 7. Rewrite All Table RLS Policies to Evaluate Permissions Dynamically
-- ============================================================================

-- Profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to erp_app
  using (
    id = (select private.current_user_id())
    or (select private.has_permission('hr:profiles:read'))
  );

drop policy if exists profiles_admin_write on public.profiles;
create policy profiles_admin_write on public.profiles
  for all to erp_app
  using ((select private.has_permission('admin:users')))
  with check ((select private.has_permission('admin:users')));

-- Departments
drop policy if exists departments_select on public.departments;
create policy departments_select on public.departments
  for select to erp_app
  using ((select private.has_permission('master_data:departments:read')));

drop policy if exists departments_write on public.departments;
create policy departments_write on public.departments
  for all to erp_app
  using ((select private.has_permission('master_data:departments:write')))
  with check ((select private.has_permission('master_data:departments:write')));

-- Accounts
drop policy if exists accounts_select on public.accounts;
create policy accounts_select on public.accounts
  for select to erp_app
  using ((select private.has_permission('master_data:accounts:read')));

drop policy if exists accounts_write on public.accounts;
create policy accounts_write on public.accounts
  for all to erp_app
  using ((select private.has_permission('master_data:accounts:write')))
  with check ((select private.has_permission('master_data:accounts:write')));

-- Projects
drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects
  for select to erp_app
  using (
    (select private.has_permission('projects:read_all'))
    or (select private.has_permission('projects:manage_all'))
    or (
      (select private.has_permission('projects:manage_own'))
      and pm_id = (select private.current_user_id())
    )
  );

drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects
  for insert to erp_app
  with check (
    (select private.has_permission('projects:manage_all'))
    or (
      (select private.has_permission('projects:manage_own'))
      and pm_id = (select private.current_user_id())
    )
  );

drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects
  for update to erp_app
  using (
    (select private.has_permission('projects:manage_all'))
    or (
      (select private.has_permission('projects:manage_own'))
      and pm_id = (select private.current_user_id())
    )
  )
  with check (
    (select private.has_permission('projects:manage_all'))
    or (
      (select private.has_permission('projects:manage_own'))
      and pm_id = (select private.current_user_id())
    )
  );

drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects
  for delete to erp_app
  using ((select private.has_permission('projects:manage_all')));

-- Project Tasks
drop policy if exists project_tasks_select on public.project_tasks;
create policy project_tasks_select on public.project_tasks
  for select to erp_app
  using (
    (select private.has_permission('projects:read_all'))
    or (select private.has_permission('projects:manage_all'))
    or assignee_id = (select private.current_user_id())
    or (
      (select private.has_permission('projects:manage_own'))
      and exists (
        select 1 from public.projects p
        where p.id = project_tasks.project_id
          and p.pm_id = (select private.current_user_id())
      )
    )
  );

drop policy if exists project_tasks_insert on public.project_tasks;
create policy project_tasks_insert on public.project_tasks
  for insert to erp_app
  with check (
    created_by = (select private.current_user_id())
    and (
      (select private.has_permission('projects:manage_all'))
      or (
        (select private.has_permission('projects:manage_own'))
        and exists (
          select 1 from public.projects p
          where p.id = project_tasks.project_id
            and p.pm_id = (select private.current_user_id())
        )
      )
    )
  );

drop policy if exists project_tasks_update on public.project_tasks;
create policy project_tasks_update on public.project_tasks
  for update to erp_app
  using (
    (select private.has_permission('projects:manage_all'))
    or (
      (select private.has_permission('projects:manage_own'))
      and exists (
        select 1 from public.projects p
        where p.id = project_tasks.project_id
          and p.pm_id = (select private.current_user_id())
      )
    )
    or (
      (select private.is_active_user())
      and assignee_id = (select private.current_user_id())
    )
  )
  with check (
    (select private.has_permission('projects:manage_all'))
    or (
      (select private.has_permission('projects:manage_own'))
      and exists (
        select 1 from public.projects p
        where p.id = project_tasks.project_id
          and p.pm_id = (select private.current_user_id())
      )
    )
    or (
      (select private.is_active_user())
      and assignee_id = (select private.current_user_id())
    )
  );

drop policy if exists project_tasks_delete on public.project_tasks;
create policy project_tasks_delete on public.project_tasks
  for delete to erp_app
  using (
    (select private.has_permission('projects:manage_all'))
    or (
      (select private.has_permission('projects:manage_own'))
      and exists (
        select 1 from public.projects p
        where p.id = project_tasks.project_id
          and p.pm_id = (select private.current_user_id())
      )
    )
  );

-- Payroll Periods
drop policy if exists payroll_periods_select on public.payroll_periods;
create policy payroll_periods_select on public.payroll_periods
  for select to erp_app
  using ((select private.is_active_user()));

drop policy if exists payroll_periods_write on public.payroll_periods;
create policy payroll_periods_write on public.payroll_periods
  for all to erp_app
  using ((select private.has_permission('hr:payroll:manage')))
  with check ((select private.has_permission('hr:payroll:manage')));

-- Timesheets
drop policy if exists timesheets_select on public.timesheets;
create policy timesheets_select on public.timesheets
  for select to erp_app
  using (
    employee_id = (select private.current_user_id())
    or (select private.has_permission('projects:read_all'))
    or (select private.has_permission('projects:manage_all'))
    or (select private.has_permission('hr:profiles:read'))
    or (
      (select private.has_permission('projects:manage_own'))
      and exists (
        select 1 from public.projects p
        where p.id = timesheets.project_id
          and p.pm_id = (select private.current_user_id())
      )
    )
  );

drop policy if exists timesheets_insert on public.timesheets;
create policy timesheets_insert on public.timesheets
  for insert to erp_app
  with check (
    (select private.is_active_user())
    and employee_id = (select private.current_user_id())
    and status = 'draft'
    and approved_by is null
    and payroll_period_id is null
    and billed_invoice_id is null
  );

drop policy if exists timesheets_update_owner on public.timesheets;
create policy timesheets_update_owner on public.timesheets
  for update to erp_app
  using (
    (select private.is_active_user())
    and employee_id = (select private.current_user_id())
    and status in ('draft', 'rejected')
    and billed_invoice_id is null
  )
  with check (
    (select private.is_active_user())
    and employee_id = (select private.current_user_id())
    and status in ('draft', 'submitted')
    and approved_by is null
    and payroll_period_id is null
    and billed_invoice_id is null
  );

drop policy if exists timesheets_update_approver on public.timesheets;
create policy timesheets_update_approver on public.timesheets
  for update to erp_app
  using (
    (select private.has_permission('projects:manage_all'))
    or (
      (select private.has_permission('projects:manage_own'))
      and exists (
        select 1 from public.projects p
        where p.id = timesheets.project_id
          and p.pm_id = (select private.current_user_id())
      )
    )
  )
  with check (
    (select private.has_permission('projects:manage_all'))
    or (
      (select private.has_permission('projects:manage_own'))
      and exists (
        select 1 from public.projects p
        where p.id = timesheets.project_id
          and p.pm_id = (select private.current_user_id())
      )
    )
  );

drop policy if exists timesheets_delete on public.timesheets;
create policy timesheets_delete on public.timesheets
  for delete to erp_app
  using (
    (employee_id = (select private.current_user_id()) and status = 'draft' and billed_invoice_id is null)
    or (select private.has_permission('projects:manage_all'))
  );

-- Leave Requests
drop policy if exists leave_requests_select on public.leave_requests;
create policy leave_requests_select on public.leave_requests
  for select to erp_app
  using (
    employee_id = (select private.current_user_id())
    or (select private.has_permission('hr:profiles:read'))
    or (select private.has_permission('hr:leaves:approve'))
  );

drop policy if exists leave_requests_update_approver on public.leave_requests;
create policy leave_requests_update_approver on public.leave_requests
  for update to erp_app
  using ((select private.has_permission('hr:leaves:approve')))
  with check ((select private.has_permission('hr:leaves:approve')));

drop policy if exists leave_requests_delete on public.leave_requests;
create policy leave_requests_delete on public.leave_requests
  for delete to erp_app
  using (
    (employee_id = (select private.current_user_id()) and status = 'draft')
    or (select private.has_permission('admin:users'))
  );

-- Invoices (split read vs write vs approve so read-only & junior_accountant work at DB layer)
drop policy if exists invoices_all on public.invoices;
drop policy if exists invoices_select on public.invoices;
drop policy if exists invoices_insert on public.invoices;
drop policy if exists invoices_update on public.invoices;
drop policy if exists invoices_delete on public.invoices;

create policy invoices_select on public.invoices
  for select to erp_app
  using ((select private.has_permission('finance:invoices:read')));

create policy invoices_insert on public.invoices
  for insert to erp_app
  with check ((select private.has_permission('finance:invoices:write')));

create policy invoices_update on public.invoices
  for update to erp_app
  using (
    (select private.has_permission('finance:invoices:write'))
    or (select private.has_permission('finance:invoices:approve'))
  )
  with check (
    (select private.has_permission('finance:invoices:write'))
    or (select private.has_permission('finance:invoices:approve'))
  );

create policy invoices_delete on public.invoices
  for delete to erp_app
  using ((select private.has_permission('finance:invoices:approve')));

-- Journal Entries & Lines (split read vs write)
drop policy if exists journal_entries_all on public.journal_entries;
drop policy if exists journal_entries_select on public.journal_entries;
drop policy if exists journal_entries_write on public.journal_entries;

create policy journal_entries_select on public.journal_entries
  for select to erp_app
  using ((select private.has_permission('finance:journals:read')));

create policy journal_entries_write on public.journal_entries
  for insert to erp_app
  with check ((select private.has_permission('finance:journals:write')));

drop policy if exists journal_lines_all on public.journal_lines;
drop policy if exists journal_lines_select on public.journal_lines;
drop policy if exists journal_lines_write on public.journal_lines;

create policy journal_lines_select on public.journal_lines
  for select to erp_app
  using ((select private.has_permission('finance:journals:read')));

create policy journal_lines_write on public.journal_lines
  for insert to erp_app
  with check ((select private.has_permission('finance:journals:write')));

-- Company Settings
drop policy if exists company_settings_select on public.company_settings;
create policy company_settings_select on public.company_settings
  for select to erp_app
  using ((select private.is_active_user()));

drop policy if exists company_settings_admin_write on public.company_settings;
create policy company_settings_admin_write on public.company_settings
  for all to erp_app
  using ((select private.has_permission('admin:settings')))
  with check ((select private.has_permission('admin:settings')));

-- Audit Logs
drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin on public.audit_logs
  for select to erp_app
  using ((select private.has_permission('admin:audit_logs')));
