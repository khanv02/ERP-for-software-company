-- 0008_pm_project_isolation.sql
-- Restrict PM SELECT on public.projects strictly to projects assigned to that PM (pm_id = auth.uid()).

alter policy projects_select on public.projects
  using (
    (select private.current_user_role()) in ('admin', 'finance', 'hr')
    or ((select private.current_user_role()) = 'pm' and pm_id = auth.uid())
  );
