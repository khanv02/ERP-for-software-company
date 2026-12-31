-- 0009_rbac_and_psa_hardening.sql
-- Hardening fix from Ponytail Audit (#4):
--   Update rpc_approve_invoice self-approval override to evaluate dynamic
--   permissions (admin:users + admin:roles) instead of hardcoding role = 'admin'.

create or replace function public.rpc_approve_invoice(
  p_invoice_id uuid,
  p_actor_id uuid
)
returns public.invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.invoices%rowtype;
  v_is_admin boolean := false;
  v_control_account_id uuid;
  v_offset_account public.accounts%rowtype;
  v_entry_id uuid;
  v_ref_no text;
begin
  select * into v_inv
  from public.invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'Invoice not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;

  -- Idempotent return if already approved & linked
  if v_inv.status = 'approved' and v_inv.journal_entry_id is not null then
    return v_inv;
  end if;

  select exists (
    select 1
    from public.profiles pr
    join public.role_permissions rp on rp.role_slug = pr.role
    where pr.id = p_actor_id
      and pr.status = 'active'
      and rp.permission_code in ('admin:users', 'admin:roles')
    group by pr.id
    having count(distinct rp.permission_code) = 2
  ) into v_is_admin;

  if v_inv.created_by = p_actor_id and not coalesce(v_is_admin, false) then
    raise exception 'Non-admin users cannot approve invoices they created'
      using errcode = 'P0001', hint = 'SELF_APPROVAL_FORBIDDEN';
  end if;

  if v_inv.status <> 'submitted' then
    raise exception 'Invoice must be submitted to approve'
      using errcode = 'P0001', hint = 'INVALID_STATUS';
  end if;

  select id into v_control_account_id
  from public.accounts
  where system_code = v_inv.direction
    and is_active = true
  limit 1;

  if v_control_account_id is null then
    raise exception 'Active control account for % not configured', v_inv.direction
      using errcode = 'P0001', hint = 'MISSING_CONTROL_ACCOUNT';
  end if;

  -- Lock both accounts in deterministic ID order to avoid deadlocks
  perform 1 from public.accounts
  where id in (v_control_account_id, v_inv.offset_account_id)
  order by id
  for update;

  select * into v_offset_account
  from public.accounts
  where id = v_inv.offset_account_id;

  if not found or not v_offset_account.is_active then
    raise exception 'Offset account must exist and be active'
      using errcode = 'P0001', hint = 'INVALID_OFFSET_ACCOUNT';
  end if;

  if v_inv.offset_account_id = v_control_account_id then
    raise exception 'Offset account cannot equal control account'
      using errcode = 'P0001', hint = 'INVALID_OFFSET_ACCOUNT';
  end if;

  if (v_inv.direction = 'ar' and v_offset_account.type not in ('revenue', 'liability'))
     or (v_inv.direction = 'ap' and v_offset_account.type not in ('expense', 'asset')) then
    raise exception 'Offset account type % is invalid for % invoice', v_offset_account.type, v_inv.direction
      using errcode = 'P0001', hint = 'INVALID_OFFSET_ACCOUNT';
  end if;

  v_ref_no := 'INV-' || v_inv.invoice_no;

  insert into public.journal_entries (
    reference_no, entry_date, description, source_type, source_id, status, created_by
  )
  values (
    v_ref_no,
    v_inv.issue_date,
    'Auto-posted from invoice ' || v_inv.invoice_no || ' (' || v_inv.counterparty || ')',
    'invoice',
    v_inv.id,
    'posted',
    p_actor_id
  )
  returning id into v_entry_id;

  if v_inv.direction = 'ar' then
    -- AR: Debit Accounts Receivable, Credit Offset (Revenue/Liability)
    insert into public.journal_lines (entry_id, account_id, debit_usd, credit_usd) values
      (v_entry_id, v_control_account_id, v_inv.total_usd, 0),
      (v_entry_id, v_inv.offset_account_id, 0, v_inv.total_usd);

    perform public.apply_journal_line_to_account(v_control_account_id, v_inv.total_usd, 0);
    perform public.apply_journal_line_to_account(v_inv.offset_account_id, 0, v_inv.total_usd);
  else
    -- AP: Debit Offset (Expense/Asset), Credit Accounts Payable
    insert into public.journal_lines (entry_id, account_id, debit_usd, credit_usd) values
      (v_entry_id, v_inv.offset_account_id, v_inv.total_usd, 0),
      (v_entry_id, v_control_account_id, 0, v_inv.total_usd);

    perform public.apply_journal_line_to_account(v_inv.offset_account_id, v_inv.total_usd, 0);
    perform public.apply_journal_line_to_account(v_control_account_id, 0, v_inv.total_usd);
  end if;

  update public.invoices
  set status = 'approved',
      journal_entry_id = v_entry_id
  where id = p_invoice_id
  returning * into v_inv;

  return v_inv;
end;
$$;

revoke all on function public.rpc_approve_invoice(uuid, uuid) from public, erp_app;
