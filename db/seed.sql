-- db/seed.sql
-- Idempotent demo seed data for Acme Software Inc.
--
-- Password Hash Format (compatible with Node.js crypto.scryptSync):
--   scrypt$<salt_hex>$<hash_hex>
--   - salt_hex: 32-char lowercase hex string (passed as string salt to scryptSync)
--   - hash_hex: crypto.scryptSync(password, salt_hex, 64).toString('hex')
--               (Node default scrypt params: N=16384, r=8, p=1, keylen=64)
--
-- Pre-seeded Demo Accounts (password for ALL accounts: Password123!):
--   admin@acme.dev     (role: admin)
--   hr@acme.dev        (role: hr)
--   finance@acme.dev   (role: finance)
--   pm@acme.dev        (role: pm)
--   employee@acme.dev  (role: employee)
--   executive@acme.dev (role: executive — read-only CFO/Leadership)

do $$
declare
  -- Deterministic UUIDs for users/profiles
  v_admin_id    constant uuid := '10000000-0000-4000-8000-000000000001';
  v_hr_id       constant uuid := '10000000-0000-4000-8000-000000000002';
  v_finance_id  constant uuid := '10000000-0000-4000-8000-000000000003';
  v_pm_id       constant uuid := '10000000-0000-4000-8000-000000000004';
  v_emp_id      constant uuid := '10000000-0000-4000-8000-000000000005';
  v_maya_id     constant uuid := '10000000-0000-4000-8000-000000000006';
  v_liam_id     constant uuid := '10000000-0000-4000-8000-000000000007';
  v_exec_id     constant uuid := '10000000-0000-4000-8000-000000000008';

  -- Deterministic UUIDs for departments
  v_dept_eng    uuid;
  v_dept_pmo    uuid;
  v_dept_hr     uuid;
  v_dept_fin    uuid;

  -- Accounts
  v_acc_cash    uuid;
  v_acc_ar      uuid;
  v_acc_ap      uuid;
  v_acc_equity  uuid;
  v_acc_rev_svc uuid;
  v_acc_rev_lic uuid;
  v_acc_exp_pay uuid;
  v_acc_exp_cld uuid;

  -- Projects
  v_prj_core    uuid;
  v_prj_fin     uuid;
  v_prj_ai      uuid;

  -- Payroll periods & dates (UTC)
  v_cur_month_start  date := date_trunc('month', now() at time zone 'UTC')::date;
  v_cur_month_end    date := (date_trunc('month', now() at time zone 'UTC') + interval '1 month' - interval '1 day')::date;
  v_prev_month_start date := (date_trunc('month', now() at time zone 'UTC') - interval '1 month')::date;
  v_prev_month_end   date := (date_trunc('month', now() at time zone 'UTC') - interval '1 day')::date;

  -- Guaranteed Mondays where (week_start + 2) lies inside target month
  v_prev_mon_1 date := date_trunc('week', (date_trunc('month', now() at time zone 'UTC') - interval '1 month')::date + 6)::date;
  v_prev_mon_2 date := (date_trunc('week', (date_trunc('month', now() at time zone 'UTC') - interval '1 month')::date + 6)::date + 7);
  v_cur_mon_1  date := date_trunc('week', date_trunc('month', now() at time zone 'UTC')::date + 6)::date;
  v_cur_mon_2  date := (date_trunc('week', date_trunc('month', now() at time zone 'UTC')::date + 6)::date + 7);

  v_prev_period_key text := to_char(date_trunc('month', now() at time zone 'UTC') - interval '1 month', 'YYYY-MM');
  v_cur_period_key  text := to_char(date_trunc('month', now() at time zone 'UTC'), 'YYYY-MM');
  v_prev_period_id  uuid;
  v_prev_status     text;

  -- Invoice IDs
  v_inv_1_id uuid;
  v_inv_3_id uuid;
  v_inv_5_id uuid;
  v_inv_6_id uuid;
  v_inv_7_id uuid;
begin
  -- ==========================================================================
  -- 1. Departments
  -- ==========================================================================
  insert into public.departments (code, name, is_active) values
    ('ENG', 'Engineering', true),
    ('PMO', 'Project Management', true),
    ('HR',  'Human Resources', true),
    ('FIN', 'Finance & Accounting', true)
  on conflict (code) do nothing;

  select id into v_dept_eng from public.departments where code = 'ENG';
  select id into v_dept_pmo from public.departments where code = 'PMO';
  select id into v_dept_hr  from public.departments where code = 'HR';
  select id into v_dept_fin from public.departments where code = 'FIN';

  -- ==========================================================================
  -- 2. Users & Profiles (5 demo role accounts + 2 additional engineers)
  --    All passwords: Password123!
  -- ==========================================================================
  insert into public.users (id, email, password_hash, is_active) values
    (v_admin_id,   'admin@acme.dev',    'scrypt$a1000000000000000000000000000001$1bdb02558174da778ce687faa3f721857b44d5608fc2e6d8c98b1d03269ed41ce9a4af9a1e653f3c6eed1daa2aacd4d97545ce8d3f26c663c0f7b572f79de1ae', true),
    (v_hr_id,      'hr@acme.dev',       'scrypt$a1000000000000000000000000000002$50463f9176f144e439f012d265586aa741c2e2af5b02d80eb38918e4eae1533d8be165db0a1d49dc221f057e8cc730f693fee9ba31af293d31aaef671596619c', true),
    (v_finance_id, 'finance@acme.dev',  'scrypt$a1000000000000000000000000000003$9fcfe1f689ba6a110b32919a665d45e828d3188bc0c8933bfce98b35862db89028ba491a0a285a7511e010ed41df892b73a543ee9a8fd406172ce35a6aac0697', true),
    (v_pm_id,      'pm@acme.dev',       'scrypt$a1000000000000000000000000000004$d12da35ed0ecf7e208b801163d660f9d3692b58a2ed1da4f0d44d218f0c6bc655516ecc172455996f0533def6acb32265ad6b5a89a1789f8c979528bd0580ce7', true),
    (v_emp_id,     'employee@acme.dev', 'scrypt$a1000000000000000000000000000005$e472d80217cd82ceeab916a16ad700e2fd33accdb91fc5326f258412509af358054720158556733323730055800e0f9c04810e542d8782fb6f678ccb4cbe73d1', true),
    (v_maya_id,    'maya.lin@acme.dev', 'scrypt$a1000000000000000000000000000006$c3a14ea7e9095a874c18d6b781b82a55a54075a56c2adb805aefb5064cee3444ab0dcb89acd6f59fdc8cbb1895a92c849d258bfe1b0ef85825b86a690b15a735', true),
    (v_liam_id,    'liam.chen@acme.dev','scrypt$a1000000000000000000000000000007$bf9a614a093982da728796d18d8c1c207c4b8aa932945a6ffd3e2d51aeef2ebd0097cbbb9e051674d41b2f3cd9360c8c8e937e49d0fbcec45d01475eaa356809', true),
    (v_exec_id,    'executive@acme.dev','scrypt$a1000000000000000000000000000008$3362c141a2057d20b9b3812238a43cf28dda42df3f2265f53dc3e77ae22aac36f23756d4c8ab440d583d1817533829ea8f07b028858011e3966a8b0776fb1349', true)
  on conflict (id) do nothing;

  insert into public.profiles (
    id, full_name, email, role, department_id, position,
    contract_type, annual_leave_balance, hourly_rate_usd, status
  ) values
    (v_admin_id,   'Alex Mercer',   'admin@acme.dev',    'admin',    v_dept_eng, 'Chief Technology Officer', 'full_time',  15.0, 95.00, 'active'),
    (v_hr_id,      'Hannah Brooks', 'hr@acme.dev',       'hr',       v_dept_hr,  'People Operations Lead',   'full_time',  14.0, 60.00, 'active'),
    (v_finance_id, 'Felix Vance',   'finance@acme.dev',  'finance',  v_dept_fin, 'Financial Controller',     'full_time',  12.0, 75.00, 'active'),
    (v_pm_id,      'Priya Nair',    'pm@acme.dev',       'pm',       v_dept_pmo, 'Senior Project Manager',   'full_time',  13.5, 85.00, 'active'),
    (v_emp_id,     'Evan Torres',   'employee@acme.dev', 'employee', v_dept_eng, 'Senior Software Engineer', 'full_time',  12.0, 65.00, 'active'),
    (v_maya_id,    'Maya Lin',      'maya.lin@acme.dev', 'employee', v_dept_eng, 'Staff Backend Engineer',   'full_time',  11.0, 80.00, 'active'),
    (v_liam_id,    'Liam Chen',     'liam.chen@acme.dev','employee', v_dept_eng, 'Cloud Architect',          'contractor',  0.0, 90.00, 'active'),
    (v_exec_id,    'Elena Sterling','executive@acme.dev','executive',v_dept_fin, 'Chief Financial Officer',  'full_time',  15.0, 120.00, 'active')
  on conflict (id) do nothing;

  update public.departments set manager_id = v_admin_id   where code = 'ENG' and manager_id is null;
  update public.departments set manager_id = v_pm_id      where code = 'PMO' and manager_id is null;
  update public.departments set manager_id = v_hr_id      where code = 'HR'  and manager_id is null;
  update public.departments set manager_id = v_finance_id where code = 'FIN' and manager_id is null;

  -- ==========================================================================
  -- 3. Company Settings (only initialize if still blank)
  -- ==========================================================================
  update public.company_settings
  set company_name = 'Acme Software Inc.',
      email_domain = 'acme.dev',
      card_brand = 'Acme ERP',
      updated_by = v_admin_id,
      updated_at = now()
  where id = true and company_name = '';

  -- ==========================================================================
  -- 4. Chart of Accounts (balances populated via balanced journal RPCs below)
  -- ==========================================================================
  insert into public.accounts (code, name, type, system_code, balance_usd, is_active) values
    ('1000', 'Operating Cash',               'asset',     'cash', 0.00, true),
    ('1100', 'Accounts Receivable',          'asset',     'ar',   0.00, true),
    ('2000', 'Accounts Payable',             'liability', 'ap',   0.00, true),
    ('3000', 'Retained Earnings',            'equity',    null,   0.00, true),
    ('4000', 'Software Services Revenue',    'revenue',   null,   0.00, true),
    ('4100', 'SaaS Licensing Revenue',       'revenue',   null,   0.00, true),
    ('5000', 'Engineering Payroll Expense',  'expense',   null,   0.00, true),
    ('5100', 'Cloud & SaaS Infrastructure',  'expense',   null,   0.00, true)
  on conflict (code) do nothing;

  select id into v_acc_cash    from public.accounts where code = '1000';
  select id into v_acc_ar      from public.accounts where code = '1100';
  select id into v_acc_ap      from public.accounts where code = '2000';
  select id into v_acc_equity  from public.accounts where code = '3000';
  select id into v_acc_rev_svc from public.accounts where code = '4000';
  select id into v_acc_rev_lic from public.accounts where code = '4100';
  select id into v_acc_exp_pay from public.accounts where code = '5000';
  select id into v_acc_exp_cld from public.accounts where code = '5100';

  -- ==========================================================================
  -- 5. Projects (2 owned by pm@acme.dev, 1 owned by admin@acme.dev)
  -- ==========================================================================
  insert into public.projects (code, name, client_name, pm_id, budget_hours, budget_usd, billing_rate_usd, status) values
    ('PRJ-CORE', 'Cloud ERP Platform',      'Acme Internal',       v_pm_id,    480.00, 60000.00,   0.00, 'active'),
    ('PRJ-FIN',  'FinTech Payment Gateway', 'Northstar Financial', v_pm_id,    320.00, 48000.00, 150.00, 'active'),
    ('PRJ-AI',   'Analytics Copilot MVP',   'Vertex Retail',       v_admin_id, 200.00, 32000.00, 160.00, 'active')
  on conflict (code) do nothing;

  update public.projects set billing_rate_usd = 150.00 where code = 'PRJ-FIN' and billing_rate_usd = 0;
  update public.projects set billing_rate_usd = 160.00 where code = 'PRJ-AI'  and billing_rate_usd = 0;

  select id into v_prj_core from public.projects where code = 'PRJ-CORE';
  select id into v_prj_fin  from public.projects where code = 'PRJ-FIN';
  select id into v_prj_ai   from public.projects where code = 'PRJ-AI';

  -- ==========================================================================
  -- 6. Payroll Periods + Previous-Month Locked Timesheets & Leaves
  -- ==========================================================================
  if not exists (select 1 from public.payroll_periods where period_key = v_prev_period_key) then
    insert into public.payroll_periods (period_key, start_date, end_date, status)
    values (v_prev_period_key, v_prev_month_start, v_prev_month_end, 'open');
  end if;

  select id, status into v_prev_period_id, v_prev_status
  from public.payroll_periods
  where period_key = v_prev_period_key;

  -- Seed previous-month approved records ONLY while period is still open, then lock atomically
  if v_prev_status = 'open' then
    if not exists (select 1 from public.timesheets where id = '20000000-0000-4000-8000-000000000001') then
      insert into public.timesheets (id, employee_id, project_id, week_start, hours, note, is_billable, status, approved_by)
      values
        ('20000000-0000-4000-8000-000000000001', v_emp_id,  v_prj_core, v_prev_mon_1, 40.00, 'Core ledger schema & API scaffolding',    false, 'approved', v_pm_id),
        ('20000000-0000-4000-8000-000000000002', v_maya_id, v_prj_fin,  v_prev_mon_1, 38.50, 'Payment webhook idempotency layer',       true,  'approved', v_pm_id),
        ('20000000-0000-4000-8000-000000000003', v_liam_id, v_prj_ai,   v_prev_mon_2, 32.00, 'Infrastructure deployment & monitoring',  true,  'approved', v_admin_id);
    end if;

    if not exists (select 1 from public.leave_requests where id = '30000000-0000-4000-8000-000000000001') then
      insert into public.leave_requests (id, employee_id, leave_type, start_date, end_date, days, reason, status)
      values
        ('30000000-0000-4000-8000-000000000001', v_emp_id, 'annual', v_prev_month_start + 10, v_prev_month_start + 11, 1.5, 'Family weekend trip', 'submitted');
      perform public.rpc_approve_leave_request('30000000-0000-4000-8000-000000000001', v_hr_id);
    end if;

    perform public.rpc_lock_payroll_period(v_prev_period_id, v_hr_id);
  end if;

  -- Current month (open)
  if not exists (select 1 from public.payroll_periods where period_key = v_cur_period_key) then
    insert into public.payroll_periods (period_key, start_date, end_date, status)
    values (v_cur_period_key, v_cur_month_start, v_cur_month_end, 'open');
  end if;

  -- Current-month timesheets (approved, submitted, draft)
  if not exists (select 1 from public.timesheets where id = '20000000-0000-4000-8000-000000000004') then
    insert into public.timesheets (id, employee_id, project_id, week_start, hours, note, is_billable, status, approved_by)
    values
      ('20000000-0000-4000-8000-000000000004', v_emp_id,  v_prj_core, v_cur_mon_1, 40.00, 'PostgreSQL migration & RLS test suite',   false, 'approved',  v_pm_id),
      ('20000000-0000-4000-8000-000000000005', v_maya_id, v_prj_fin,  v_cur_mon_1, 36.00, 'Settlement reconciliation worker',        true,  'approved',  v_pm_id),
      ('20000000-0000-4000-8000-000000000006', v_emp_id,  v_prj_fin,  v_cur_mon_2, 24.00, 'Stripe adapter unit & integration tests', true,  'submitted', null),
      ('20000000-0000-4000-8000-000000000007', v_liam_id, v_prj_ai,   v_cur_mon_2, 30.00, 'Vector search benchmarking',              true,  'submitted', null),
      ('20000000-0000-4000-8000-000000000008', v_emp_id,  v_prj_core, v_cur_mon_2, 12.00, 'UI classic theme integration (WIP)',      false, 'draft',     null);
  end if;

  -- Current-month leave requests (1 pending submitted, 1 draft)
  if not exists (select 1 from public.leave_requests where id = '30000000-0000-4000-8000-000000000002') then
    insert into public.leave_requests (id, employee_id, leave_type, start_date, end_date, days, reason, status)
    values
      ('30000000-0000-4000-8000-000000000002', v_maya_id, 'annual', v_cur_month_start + 18, v_cur_month_start + 19, 2.0, 'Personal travel',   'submitted'),
      ('30000000-0000-4000-8000-000000000003', v_emp_id,  'sick',   v_cur_month_start + 22, v_cur_month_start + 22, 0.5, 'Dental checkup',    'draft');
  end if;

  -- ==========================================================================
  -- 7. Balanced Journal Entries (via atomic rpc_create_journal_entry)
  -- ==========================================================================
  if not exists (select 1 from public.journal_entries where reference_no = 'JE-SEED-OPENING') then
    perform public.rpc_create_journal_entry(
      'JE-SEED-OPENING',
      v_prev_month_start,
      'Opening operating capital balance',
      v_finance_id,
      jsonb_build_array(
        jsonb_build_object('accountId', v_acc_cash,   'debitUsd', 180000.00, 'creditUsd', 0),
        jsonb_build_object('accountId', v_acc_equity, 'debitUsd', 0,         'creditUsd', 180000.00)
      )
    );
  end if;

  if not exists (select 1 from public.journal_entries where reference_no = 'JE-SEED-PAYROLL-PREV') then
    perform public.rpc_create_journal_entry(
      'JE-SEED-PAYROLL-PREV',
      v_prev_month_end,
      'Previous month engineering payroll disbursement',
      v_finance_id,
      jsonb_build_array(
        jsonb_build_object('accountId', v_acc_exp_pay, 'debitUsd', 39500.00, 'creditUsd', 0),
        jsonb_build_object('accountId', v_acc_cash,    'debitUsd', 0,        'creditUsd', 39500.00)
      )
    );
  end if;

  if not exists (select 1 from public.journal_entries where reference_no = 'JE-SEED-PAYROLL-CUR') then
    perform public.rpc_create_journal_entry(
      'JE-SEED-PAYROLL-CUR',
      v_cur_month_start + 14,
      'Current month mid-cycle engineering payroll',
      v_finance_id,
      jsonb_build_array(
        jsonb_build_object('accountId', v_acc_exp_pay, 'debitUsd', 42500.00, 'creditUsd', 0),
        jsonb_build_object('accountId', v_acc_cash,    'debitUsd', 0,        'creditUsd', 42500.00)
      )
    );
  end if;

  if not exists (select 1 from public.journal_entries where reference_no = 'JE-SEED-CLOUD-CUR') then
    perform public.rpc_create_journal_entry(
      'JE-SEED-CLOUD-CUR',
      v_cur_month_start + 5,
      'Monthly cloud hosting & observability bill',
      v_finance_id,
      jsonb_build_array(
        jsonb_build_object('accountId', v_acc_exp_cld, 'debitUsd', 8450.00, 'creditUsd', 0),
        jsonb_build_object('accountId', v_acc_cash,    'debitUsd', 0,       'creditUsd', 8450.00)
      )
    );
  end if;

  -- Multi-month historical P&L journals for Dashboard Revenue Report trend (m-3, m-2, m-1)
  if not exists (select 1 from public.journal_entries where reference_no = 'JE-SEED-REV-M3') then
    perform public.rpc_create_journal_entry(
      'JE-SEED-REV-M3',
      (v_cur_month_start - interval '3 months' + interval '12 days')::date,
      'Q3 software services retainer revenue',
      v_finance_id,
      jsonb_build_array(
        jsonb_build_object('accountId', v_acc_cash,    'debitUsd', 52000.00, 'creditUsd', 0),
        jsonb_build_object('accountId', v_acc_rev_svc, 'debitUsd', 0,        'creditUsd', 52000.00)
      )
    );
  end if;

  if not exists (select 1 from public.journal_entries where reference_no = 'JE-SEED-EXP-M3') then
    perform public.rpc_create_journal_entry(
      'JE-SEED-EXP-M3',
      (v_cur_month_start - interval '3 months' + interval '20 days')::date,
      'Engineering payroll disbursement (m-3)',
      v_finance_id,
      jsonb_build_array(
        jsonb_build_object('accountId', v_acc_exp_pay, 'debitUsd', 36000.00, 'creditUsd', 0),
        jsonb_build_object('accountId', v_acc_cash,    'debitUsd', 0,        'creditUsd', 36000.00)
      )
    );
  end if;

  if not exists (select 1 from public.journal_entries where reference_no = 'JE-SEED-REV-M2') then
    perform public.rpc_create_journal_entry(
      'JE-SEED-REV-M2',
      (v_cur_month_start - interval '2 months' + interval '14 days')::date,
      'Enterprise delivery milestone revenue (m-2)',
      v_finance_id,
      jsonb_build_array(
        jsonb_build_object('accountId', v_acc_cash,    'debitUsd', 61500.00, 'creditUsd', 0),
        jsonb_build_object('accountId', v_acc_rev_svc, 'debitUsd', 0,        'creditUsd', 61500.00)
      )
    );
  end if;

  if not exists (select 1 from public.journal_entries where reference_no = 'JE-SEED-EXP-M2') then
    perform public.rpc_create_journal_entry(
      'JE-SEED-EXP-M2',
      (v_cur_month_start - interval '2 months' + interval '22 days')::date,
      'Engineering payroll disbursement (m-2)',
      v_finance_id,
      jsonb_build_array(
        jsonb_build_object('accountId', v_acc_exp_pay, 'debitUsd', 38200.00, 'creditUsd', 0),
        jsonb_build_object('accountId', v_acc_cash,    'debitUsd', 0,        'creditUsd', 38200.00)
      )
    );
  end if;

  if not exists (select 1 from public.journal_entries where reference_no = 'JE-SEED-REV-M1') then
    perform public.rpc_create_journal_entry(
      'JE-SEED-REV-M1',
      (v_prev_month_start + 15)::date,
      'SaaS licensing annual renewals (m-1)',
      v_finance_id,
      jsonb_build_array(
        jsonb_build_object('accountId', v_acc_cash,    'debitUsd', 58000.00, 'creditUsd', 0),
        jsonb_build_object('accountId', v_acc_rev_lic, 'debitUsd', 0,        'creditUsd', 58000.00)
      )
    );
  end if;

  -- ==========================================================================
  -- 8. Invoices (AR / AP) + idempotent approval via rpc_approve_invoice
  --    Created by Admin so Finance (non-admin) can approve without self-approval violation.
  -- ==========================================================================
  insert into public.invoices (
    invoice_no, direction, project_id, offset_account_id, counterparty,
    issue_date, due_date, total_usd, status, created_by
  ) values
    ('INV-2026-001', 'ar', v_prj_fin,  v_acc_rev_svc, 'Northstar Financial', v_cur_month_start + 3,  v_cur_month_start + 33, 48000.00, 'submitted', v_admin_id),
    ('INV-2026-002', 'ar', v_prj_ai,   v_acc_rev_lic, 'Vertex Retail',       v_cur_month_start + 10, v_cur_month_start + 40, 24500.00, 'submitted', v_admin_id),
    ('INV-2026-003', 'ap', v_prj_core, v_acc_exp_cld, 'AWS Cloud Services',  v_cur_month_start + 4,  v_cur_month_start + 34,  6200.00, 'submitted', v_admin_id),
    ('INV-2026-004', 'ap', null,       v_acc_exp_cld, 'Figma Enterprise',    v_cur_month_start + 8,  v_cur_month_start + 38,  1800.00, 'submitted', v_admin_id),
    ('INV-2026-005', 'ar', v_prj_ai,   v_acc_rev_svc, 'Vertex Retail',       v_cur_month_start - 50, v_cur_month_start - 20, 14200.00, 'submitted', v_admin_id),
    ('INV-2026-006', 'ap', null,       v_acc_exp_cld, 'Datadog Monitoring',  v_cur_month_start - 70, v_cur_month_start - 40,  3450.00, 'submitted', v_admin_id),
    ('INV-2026-007', 'ar', v_prj_ai,   v_acc_rev_svc, 'Vertex Retail',       v_prev_month_start + 2, v_prev_month_start + 25,19500.00, 'submitted', v_admin_id)
  on conflict (invoice_no) do nothing;

  select id into v_inv_1_id from public.invoices where invoice_no = 'INV-2026-001';
  select id into v_inv_3_id from public.invoices where invoice_no = 'INV-2026-003';
  select id into v_inv_5_id from public.invoices where invoice_no = 'INV-2026-005';
  select id into v_inv_6_id from public.invoices where invoice_no = 'INV-2026-006';
  select id into v_inv_7_id from public.invoices where invoice_no = 'INV-2026-007';

  -- Approve INV-2026-001 (AR) & INV-2026-003 (AP) idempotently so AR/AP/Revenue/Expense balances are live
  if v_inv_1_id is not null then
    perform public.rpc_approve_invoice(v_inv_1_id, v_finance_id);
  end if;

  if v_inv_3_id is not null then
    perform public.rpc_approve_invoice(v_inv_3_id, v_finance_id);
  end if;

  -- Overdue aging buckets (1-30d AR, 31-60d AP) + settled paid invoice (PRJ-AI positive margin)
  if v_inv_5_id is not null then
    perform public.rpc_approve_invoice(v_inv_5_id, v_finance_id);
  end if;

  if v_inv_6_id is not null then
    perform public.rpc_approve_invoice(v_inv_6_id, v_finance_id);
  end if;

  if v_inv_7_id is not null then
    if exists (select 1 from public.invoices where id = v_inv_7_id and status = 'submitted') then
      perform public.rpc_approve_invoice(v_inv_7_id, v_finance_id);
    end if;
    if exists (select 1 from public.invoices where id = v_inv_7_id and status = 'approved') then
      perform public.rpc_pay_invoice(v_inv_7_id, v_finance_id);
    end if;
  end if;

  -- ==========================================================================
  -- 9. Project Kanban Tasks (idempotent deterministic UUIDs)
  -- ==========================================================================
  insert into public.project_tasks (
    id, project_id, title, description, status, priority, assignee_id, due_date, position, created_by
  ) values
    ('30000000-0000-4000-8000-000000000001', v_prj_core, 'Implement Redis cache-aside for dashboard KPIs',   'Add versioned cache invalidation with strict PM isolation.',      'done',        'high',   v_maya_id, v_cur_month_start + 8,  0, v_pm_id),
    ('30000000-0000-4000-8000-000000000002', v_prj_core, 'Build Global Search (Ctrl+K) with unaccent',       'Enable pg_trgm + unaccent GIN indexes and keyboard navigation.',  'review',      'high',   v_emp_id,  v_cur_month_start + 15, 0, v_pm_id),
    ('30000000-0000-4000-8000-000000000003', v_prj_core, 'Design Vuexy-style Analytics & Calendar view',     'Add grouped sidebar, diverging P&L chart, and leave calendar.',   'in_progress', 'medium', v_emp_id,  v_cur_month_start + 20, 0, v_pm_id),
    ('30000000-0000-4000-8000-000000000004', v_prj_fin,  'Verify webhook idempotency & settlement ledger',   'Ensure repeated payment calls return cached 200 without dupes.',  'in_progress', 'urgent', v_maya_id, v_cur_month_start + 18, 1, v_pm_id),
    ('30000000-0000-4000-8000-000000000005', v_prj_fin,  'Prepare Q4 PCI-DSS audit evidence package',        'Export immutable audit_logs and double-entry trial balance.',     'todo',        'medium', v_liam_id, v_cur_month_start + 25, 0, v_pm_id),
    ('30000000-0000-4000-8000-000000000006', v_prj_ai,   'Benchmark hybrid pg_trgm + vector retrieval',      'Evaluate latency and RLS filtering on 10k ERP documents.',        'todo',        'low',    v_liam_id, v_cur_month_start + 27, 1, v_admin_id)
  on conflict (id) do nothing;
end
$$;
