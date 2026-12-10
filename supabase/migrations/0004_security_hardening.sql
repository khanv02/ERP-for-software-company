-- 0004_security_hardening.sql
-- Revoke default public-schema EXECUTE grants from anon/authenticated on privileged
-- SECURITY DEFINER RPCs, restrict current_user_role() to authenticated only,
-- and pin search_path = public on all trigger functions.

-- 1. Restrict privileged RPCs to service_role only (NestJS enforces RBAC first)
revoke execute on function public.apply_journal_line_to_account(uuid, numeric, numeric) from anon, authenticated;
revoke execute on function public.rpc_lock_payroll_period(uuid, uuid) from anon, authenticated;
revoke execute on function public.rpc_approve_leave_request(uuid, uuid) from anon, authenticated;
revoke execute on function public.rpc_approve_invoice(uuid, uuid) from anon, authenticated;
revoke execute on function public.rpc_create_journal_entry(text, date, text, uuid, jsonb) from anon, authenticated;

-- 2. Restrict RLS role helper to authenticated users only
revoke execute on function public.current_user_role() from anon;

-- 3. Pin search_path on all trigger functions (0011_function_search_path_mutable)
alter function public.prevent_locked_mutation() set search_path = public;
alter function public.prevent_locked_journal_line_mutation() set search_path = public;
alter function public.prevent_payroll_period_overlap() set search_path = public;
alter function public.prevent_write_in_locked_period() set search_path = public;
alter function public.check_journal_entry_balanced() set search_path = public;
alter function public.prevent_approved_invoice_mutation() set search_path = public;
alter function public.prevent_posted_journal_mutation() set search_path = public;
alter function public.prevent_posted_journal_line_mutation() set search_path = public;
