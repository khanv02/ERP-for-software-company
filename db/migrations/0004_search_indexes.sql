-- 0004_search_indexes.sql
-- Global & server-side search support: pg_trgm + unaccent + GIN trigram indexes.

create extension if not exists pg_trgm;
create extension if not exists unaccent;

-- Immutable wrapper around unaccent() so PostgreSQL allows expression GIN indexes.
create or replace function public.immutable_unaccent(input text)
returns text
language sql
immutable
parallel safe
strict
set search_path = public, pg_temp
as $$
  select public.unaccent('public.unaccent', input);
$$;

grant execute on function public.immutable_unaccent(text) to erp_app;

create index if not exists idx_projects_search_trgm
  on public.projects using gin (
    public.immutable_unaccent(lower(code || ' ' || name || ' ' || client_name)) gin_trgm_ops
  );

create index if not exists idx_invoices_search_trgm
  on public.invoices using gin (
    public.immutable_unaccent(lower(invoice_no || ' ' || counterparty || ' ' || status)) gin_trgm_ops
  );

create index if not exists idx_journal_entries_search_trgm
  on public.journal_entries using gin (
    public.immutable_unaccent(lower(reference_no || ' ' || description || ' ' || status)) gin_trgm_ops
  );

create index if not exists idx_departments_search_trgm
  on public.departments using gin (
    public.immutable_unaccent(lower(code || ' ' || name)) gin_trgm_ops
  );

create index if not exists idx_accounts_search_trgm
  on public.accounts using gin (
    public.immutable_unaccent(lower(code || ' ' || name || ' ' || type)) gin_trgm_ops
  );

create index if not exists idx_profiles_search_trgm
  on public.profiles using gin (
    public.immutable_unaccent(lower(full_name || ' ' || email || ' ' || coalesce(position, ''))) gin_trgm_ops
  );

create index if not exists idx_timesheets_search_trgm
  on public.timesheets using gin (
    public.immutable_unaccent(lower(coalesce(note, '') || ' ' || status)) gin_trgm_ops
  );

create index if not exists idx_leave_requests_search_trgm
  on public.leave_requests using gin (
    public.immutable_unaccent(lower(leave_type || ' ' || coalesce(reason, '') || ' ' || status)) gin_trgm_ops
  );
