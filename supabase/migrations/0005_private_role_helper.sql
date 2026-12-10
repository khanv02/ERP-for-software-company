-- 0005_private_role_helper.sql
-- Move current_user_role() out of exposed public schema into private schema
-- so Supabase Security Advisor 0029 clears completely while RLS policies stay intact.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

revoke all on function private.current_user_role() from public, anon;
grant execute on function private.current_user_role() to authenticated;

-- Update all RLS policies referencing public.current_user_role()
alter policy profiles_select on public.profiles
  using (
    id = auth.uid()
    or (select private.current_user_role()) in ('admin', 'hr', 'finance', 'pm')
  );

alter policy profiles_admin_write on public.profiles
  using ((select private.current_user_role()) = 'admin')
  with check ((select private.current_user_role()) = 'admin');

alter policy departments_select on public.departments
  using ((select private.current_user_role()) in ('admin', 'hr', 'finance', 'pm'));

alter policy departments_write on public.departments
  using ((select private.current_user_role()) in ('admin', 'hr'))
  with check ((select private.current_user_role()) in ('admin', 'hr'));

alter policy accounts_select on public.accounts
  using ((select private.current_user_role()) in ('admin', 'finance', 'hr'));

alter policy accounts_write on public.accounts
  using ((select private.current_user_role()) in ('admin', 'finance'))
  with check ((select private.current_user_role()) in ('admin', 'finance'));

alter policy projects_select on public.projects
  using ((select private.current_user_role()) in ('admin', 'pm', 'finance', 'hr', 'employee'));

alter policy projects_insert on public.projects
  with check ((select private.current_user_role()) in ('admin', 'pm'));

alter policy projects_update on public.projects
  using (
    (select private.current_user_role()) = 'admin'
    or ((select private.current_user_role()) = 'pm' and pm_id = auth.uid())
  )
  with check (
    (select private.current_user_role()) = 'admin'
    or ((select private.current_user_role()) = 'pm' and pm_id = auth.uid())
  );

alter policy projects_delete on public.projects
  using ((select private.current_user_role()) = 'admin');

alter policy payroll_periods_select on public.payroll_periods
  using ((select private.current_user_role()) in ('admin', 'hr', 'finance', 'pm', 'employee'));

alter policy payroll_periods_write on public.payroll_periods
  using ((select private.current_user_role()) in ('admin', 'hr'))
  with check ((select private.current_user_role()) in ('admin', 'hr'));

alter policy timesheets_select on public.timesheets
  using (
    employee_id = auth.uid()
    or (select private.current_user_role()) in ('admin', 'hr', 'finance')
    or (
      (select private.current_user_role()) = 'pm'
      and exists (
        select 1 from public.projects p
        where p.id = timesheets.project_id and p.pm_id = auth.uid()
      )
    )
  );

alter policy timesheets_update_approver on public.timesheets
  using (
    (select private.current_user_role()) = 'admin'
    or (
      (select private.current_user_role()) = 'pm'
      and exists (
        select 1 from public.projects p
        where p.id = timesheets.project_id and p.pm_id = auth.uid()
      )
    )
  )
  with check (
    (select private.current_user_role()) = 'admin'
    or (
      (select private.current_user_role()) = 'pm'
      and exists (
        select 1 from public.projects p
        where p.id = timesheets.project_id and p.pm_id = auth.uid()
      )
    )
  );

alter policy timesheets_delete on public.timesheets
  using (
    (employee_id = auth.uid() and status = 'draft')
    or (select private.current_user_role()) = 'admin'
  );

alter policy leave_requests_select on public.leave_requests
  using (
    employee_id = auth.uid()
    or (select private.current_user_role()) in ('admin', 'hr')
  );

alter policy leave_requests_update_approver on public.leave_requests
  using ((select private.current_user_role()) in ('admin', 'hr'))
  with check ((select private.current_user_role()) in ('admin', 'hr'));

alter policy leave_requests_delete on public.leave_requests
  using (
    (employee_id = auth.uid() and status = 'draft')
    or (select private.current_user_role()) = 'admin'
  );

alter policy invoices_all on public.invoices
  using ((select private.current_user_role()) in ('admin', 'finance'))
  with check ((select private.current_user_role()) in ('admin', 'finance'));

alter policy journal_entries_all on public.journal_entries
  using ((select private.current_user_role()) in ('admin', 'finance'))
  with check ((select private.current_user_role()) in ('admin', 'finance'));

alter policy journal_lines_all on public.journal_lines
  using ((select private.current_user_role()) in ('admin', 'finance'))
  with check ((select private.current_user_role()) in ('admin', 'finance'));

-- Drop public helper once no policy depends on it
drop function if exists public.current_user_role();
