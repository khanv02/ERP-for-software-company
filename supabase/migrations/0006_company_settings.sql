-- 0006_company_settings.sql
-- Singleton company_settings table persisted in PostgreSQL (replaces localStorage-only config).

create table if not exists public.company_settings (
  id boolean primary key default true check (id = true),
  company_name text not null default '',
  email_domain text not null default 'software.com',
  card_brand text not null default 'Software Corp',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

insert into public.company_settings (id) values (true)
on conflict (id) do nothing;

alter table public.company_settings enable row level security;

create policy company_settings_select on public.company_settings
  for select to authenticated
  using ((select private.current_user_role()) is not null);

create policy company_settings_admin_write on public.company_settings
  for all to authenticated
  using ((select private.current_user_role()) = 'admin')
  with check ((select private.current_user_role()) = 'admin');
