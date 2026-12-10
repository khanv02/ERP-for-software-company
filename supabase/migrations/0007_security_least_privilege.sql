-- 0007_security_least_privilege.sql
-- Defense-in-depth least privilege:
-- 1. Revoke all public-schema table/view/sequence privileges from anon.
-- 2. Restrict public.profiles SELECT RLS to own row + admin/hr (hides hourly_rate_usd & annual_leave_balance from pm/finance/employee).
-- 3. Restrict public.projects SELECT RLS to admin/pm/finance/hr (hides budget_usd & client_name from employee).

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

alter policy profiles_select on public.profiles
  using (
    id = auth.uid()
    or (select private.current_user_role()) in ('admin', 'hr')
  );

alter policy projects_select on public.projects
  using ((select private.current_user_role()) in ('admin', 'pm', 'finance', 'hr'));
