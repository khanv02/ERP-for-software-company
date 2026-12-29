-- 0005_project_tasks.sql
-- Project Kanban tasks table with strict PostgreSQL RLS (`erp_app`),
-- cursor & board indexes, and pg_trgm/unaccent search index.

create table if not exists public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  description text,
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'review', 'done')),
  priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high', 'urgent')),
  assignee_id uuid references public.profiles(id) on delete set null,
  due_date date,
  position integer not null default 0 check (position >= 0),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_tasks_cursor
  on public.project_tasks (created_at desc, id desc);

create index if not exists idx_project_tasks_board
  on public.project_tasks (project_id, status, position, created_at desc);

create index if not exists idx_project_tasks_assignee
  on public.project_tasks (assignee_id);

create index if not exists idx_project_tasks_search_trgm
  on public.project_tasks using gin (
    public.immutable_unaccent(
      lower(title || ' ' || coalesce(description, '') || ' ' || status || ' ' || priority)
    ) gin_trgm_ops
  );

grant select, insert, update, delete on table public.project_tasks to erp_app;

alter table public.project_tasks enable row level security;

-- Read: admin|hr|finance read all; PM reads tasks on owned projects or assigned to self; employee reads assigned tasks
create policy project_tasks_select on public.project_tasks
  for select to erp_app
  using (
    (select private.current_user_role()) in ('admin', 'hr', 'finance')
    or assignee_id = (select private.current_user_id())
    or (
      (select private.current_user_role()) = 'pm'
      and exists (
        select 1 from public.projects p
        where p.id = project_tasks.project_id
          and p.pm_id = (select private.current_user_id())
      )
    )
  );

-- Insert: admin on any project; PM only on owned projects; created_by must match caller
create policy project_tasks_insert on public.project_tasks
  for insert to erp_app
  with check (
    created_by = (select private.current_user_id())
    and (
      (select private.current_user_role()) = 'admin'
      or (
        (select private.current_user_role()) = 'pm'
        and exists (
          select 1 from public.projects p
          where p.id = project_tasks.project_id
            and p.pm_id = (select private.current_user_id())
        )
      )
    )
  );

-- Update: admin any; PM on owned projects; employee only on tasks assigned to self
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
      (select private.current_user_role()) = 'employee'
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
      (select private.current_user_role()) = 'employee'
      and assignee_id = (select private.current_user_id())
    )
  );

-- Delete: admin any; PM only on owned projects
create policy project_tasks_delete on public.project_tasks
  for delete to erp_app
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
  );
