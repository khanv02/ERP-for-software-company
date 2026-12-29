-- 0006_fix_pm_task_update_rls.sql
-- Allow PMs assigned to a task on another PM/Admin's project to update its status/position,
-- matching project_tasks_select visibility and ProjectsService.updateTask enforcement.

drop policy if exists project_tasks_update on public.project_tasks;

create policy project_tasks_update on public.project_tasks
  for update to erp_app
  using (
    (select private.current_user_role()) = 'admin'
    or (
      (select private.current_user_role()) = 'pm'
      and exists (
        select 1 from public.projects p
        where p.id = project_tasks.project_id
          and p.pm_id = (select private.current_user_id())
      )
    )
    or (
      (select private.current_user_role()) in ('employee', 'pm')
      and assignee_id = (select private.current_user_id())
    )
  )
  with check (
    (select private.current_user_role()) = 'admin'
    or (
      (select private.current_user_role()) = 'pm'
      and exists (
        select 1 from public.projects p
        where p.id = project_tasks.project_id
          and p.pm_id = (select private.current_user_id())
      )
    )
    or (
      (select private.current_user_role()) in ('employee', 'pm')
      and assignee_id = (select private.current_user_id())
    )
  );
