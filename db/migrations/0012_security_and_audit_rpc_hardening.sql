-- 0012_security_and_audit_rpc_hardening.sql
-- Security hardening for 0011_system_design_hardening.sql RPCs:
--   1. Prevent erp_app from spoofing actor_id/actor_email/actor_role in rpc_record_audit
--   2. Revoke EXECUTE on SECURITY DEFINER rpc_enqueue_outbox from erp_app (all callers run on erp_admin)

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
  v_actor_email text;
  v_actor_role text;
begin
  v_session_actor := nullif(current_setting('app.current_user_id', true), '')::uuid;

  if session_user = 'erp_app' then
    if v_session_actor is null then
      raise exception 'Authenticated session user is required for audit logging'
        using errcode = '42501';
    end if;
    v_actor_id := v_session_actor;
    select p.email, p.role
      into v_actor_email, v_actor_role
      from public.profiles p
     where p.id = v_session_actor;
    if v_actor_email is null or v_actor_role is null then
      raise exception 'Authenticated session profile not found for audit logging'
        using errcode = '42501';
    end if;
  else
    v_actor_id := coalesce(v_session_actor, p_actor_id);
    v_actor_email := p_actor_email;
    v_actor_role := p_actor_role;
  end if;

  insert into public.audit_logs (
    actor_id, actor_email, actor_role, action, entity_type, entity_id,
    before_data, after_data, metadata
  )
  values (
    v_actor_id, v_actor_email, v_actor_role, p_action, p_entity_type, p_entity_id,
    p_before_data, p_after_data, p_metadata
  );
end;
$$;

revoke all on function public.rpc_record_audit(uuid, text, text, text, text, uuid, jsonb, jsonb, jsonb) from public;
grant execute on function public.rpc_record_audit(uuid, text, text, text, text, uuid, jsonb, jsonb, jsonb) to erp_app, erp_admin;

revoke execute on function public.rpc_enqueue_outbox(text, jsonb, text) from erp_app;
grant execute on function public.rpc_enqueue_outbox(text, jsonb, text) to erp_admin;
