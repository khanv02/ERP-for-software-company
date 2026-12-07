-- Dev seed data (idempotent).
-- Users/profiles are provisioned via Supabase Auth (`POST /api/v1/users`) to avoid
-- coupling seed SQL to internal `auth.users` schema columns.

insert into public.departments (code, name, is_active) values
  ('ENG', 'Engineering', true),
  ('PMO', 'Project Management', true),
  ('HR', 'Human Resources', true),
  ('FIN', 'Finance & Accounting', true)
on conflict (code) do nothing;

insert into public.accounts (code, name, type, system_code, balance_usd, is_active) values
  ('1000', 'Operating Cash', 'asset', 'cash', 120000.00, true),
  ('1100', 'Accounts Receivable', 'asset', 'ar', 0.00, true),
  ('2000', 'Accounts Payable', 'liability', 'ap', 0.00, true),
  ('3000', 'Retained Earnings', 'equity', null, 120000.00, true),
  ('4000', 'Software Services Revenue', 'revenue', null, 0.00, true),
  ('5000', 'Engineering Payroll Expense', 'expense', null, 0.00, true),
  ('5100', 'Cloud & SaaS Infrastructure', 'expense', null, 0.00, true)
on conflict (code) do nothing;

-- Seed previous month (locked) and current month (open) payroll periods
insert into public.payroll_periods (period_key, start_date, end_date, status, locked_at)
values (
  to_char(date_trunc('month', now() at time zone 'UTC') - interval '1 month', 'YYYY-MM'),
  (date_trunc('month', now() at time zone 'UTC') - interval '1 month')::date,
  (date_trunc('month', now() at time zone 'UTC') - interval '1 day')::date,
  'locked',
  now()
)
on conflict (period_key) do nothing;

insert into public.payroll_periods (period_key, start_date, end_date, status)
values (
  to_char(date_trunc('month', now() at time zone 'UTC'), 'YYYY-MM'),
  date_trunc('month', now() at time zone 'UTC')::date,
  (date_trunc('month', now() at time zone 'UTC') + interval '1 month' - interval '1 day')::date,
  'open'
)
on conflict (period_key) do nothing;
