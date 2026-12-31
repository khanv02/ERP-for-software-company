-- 0011_system_design_hardening.sql
-- System Design Hardening (Lean Production-Ready):
--   1. public.users.sessions_revoked_at for crash-proof session revocation fallback when Redis misses/restarts
--   2. public.outbox_events transactional outbox with state-machine CHECK constraints and partial polling index
--   3. Append-only SECURITY DEFINER RPCs (rpc_record_audit, rpc_enqueue_outbox) for atomic co-commit under RLS

-- ============================================================================
-- 1. Persistent Global Session Revocation Timestamp
-- ============================================================================
alter table public.users
  add column if not exists sessions_revoked_at timestamptz;

-- ============================================================================
-- 2. Transactional Outbox Events (PostgreSQL-backed reliable async delivery)
-- ============================================================================
create table if not exists public.outbox_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in ('email.invite', 'slack.alert')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'delivered', 'dead_letter')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  delivered_at timestamptz,
  last_error text,
  request_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint outbox_events_attempts_bound check (attempt_count <= max_attempts),
  constraint outbox_events_delivered_at_check check ((status = 'delivered') = (delivered_at is not null)),
  constraint outbox_events_locked_at_check check ((status = 'processing') = (locked_at is not null))
);

create index if not exists idx_outbox_poll
  on public.outbox_events (next_attempt_at asc, id asc)
  where status in ('pending', 'processing');

alter table public.outbox_events enable row level security;
revoke all on table public.outbox_events from public, erp_app;

-- ============================================================================
-- 3. Append-only SECURITY DEFINER RPCs for atomic in-tx audit & outbox writes
-- ============================================================================
create or replace function public.rpc_record_audit(
  p_actor_id uuid,
  p_actor_email text,
  p_actor_role text,
  p_action text,
  p_entity_type text,
  p_entity_id uuid default null,
  p_before_data jsonb default null,
  p_after_data jsonb default null,
  p_metadata jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_actor uuid;
  v_actor_id uuid;
begin
  v_session_actor := nullif(current_setting('app.current_user_id', true), '')::uuid;
  -- Prevent actor spoofing when invoked from the RLS-scoped erp_app role
  if v_session_actor is not null then
    v_actor_id := v_session_actor;
  else
    v_actor_id := p_actor_id;
  end if;

  insert into public.audit_logs (
    actor_id, actor_email, actor_role, action, entity_type, entity_id,
    before_data, after_data, metadata
  )
  values (
    v_actor_id, p_actor_email, p_actor_role, p_action, p_entity_type, p_entity_id,
    p_before_data, p_after_data, p_metadata
  );
end;
$$;

create or replace function public.rpc_enqueue_outbox(
  p_event_type text,
  p_payload jsonb,
  p_request_id text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.outbox_events (
    event_type, payload, status, attempt_count, max_attempts, next_attempt_at, request_id
  )
  values (
    p_event_type, coalesce(p_payload, '{}'::jsonb), 'pending', 0, 5, now(), p_request_id
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.rpc_record_audit(uuid, text, text, text, text, uuid, jsonb, jsonb, jsonb) from public;
grant execute on function public.rpc_record_audit(uuid, text, text, text, text, uuid, jsonb, jsonb, jsonb) to erp_app, erp_admin;

revoke all on function public.rpc_enqueue_outbox(text, jsonb, text) from public;
grant execute on function public.rpc_enqueue_outbox(text, jsonb, text) to erp_app, erp_admin;
