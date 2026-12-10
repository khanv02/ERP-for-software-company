import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../.env')]) {
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
    break;
  }
}

const email = (process.argv[2] ?? process.env.ADMIN_EMAIL ?? '').trim();
const password = process.argv[3] ?? process.env.ADMIN_PASSWORD ?? '';
const fullName = (process.argv[4] ?? process.env.ADMIN_NAME ?? 'ERP Admin').trim();

if (!email || password.length < 6) {
  console.error('Usage: node backend/scripts/seed-admin.mjs <email> <password(>=6)> [fullName]');
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey || serviceKey.startsWith('PASTE_')) {
  console.error('Missing real NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let userId;
const { data: created, error: createError } = await admin.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  user_metadata: { full_name: fullName, role: 'admin' },
});

if (created.user) {
  userId = created.user.id;
} else if (createError?.message.toLowerCase().includes('already')) {
  const { data: listed, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (listError) {
    console.error('Failed to look up existing user:', listError.message);
    process.exit(1);
  }
  const existing = listed.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!existing) {
    console.error('User already exists in Auth but could not be located.');
    process.exit(1);
  }
  userId = existing.id;
} else {
  console.error('Failed to create Auth user:', createError?.message ?? 'Unknown error');
  process.exit(1);
}

const { error: profileError } = await admin.from('profiles').upsert(
  {
    id: userId,
    email,
    full_name: fullName,
    role: 'admin',
    status: 'active',
    contract_type: 'full_time',
    annual_leave_balance: 12,
    hourly_rate_usd: 0,
  },
  { onConflict: 'id' },
);

if (profileError) {
  console.error('Failed to upsert admin profile:', profileError.message);
  process.exit(1);
}

console.log(`Admin provisioned: ${email} (${userId})`);
