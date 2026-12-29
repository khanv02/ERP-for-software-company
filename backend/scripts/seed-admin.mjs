import { randomBytes, scryptSync } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';

const { Client } = pg;

if (!process.env.DATABASE_ADMIN_URL) {
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../.env')]) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      break;
    }
  }
}

const email = (process.argv[2] ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
const password = process.argv[3] ?? process.env.ADMIN_PASSWORD ?? '';
const fullName = (process.argv[4] ?? process.env.ADMIN_NAME ?? 'ERP Admin').trim();

if (!email || password.length < 8) {
  console.error('Usage: node backend/scripts/seed-admin.mjs <email> <password(>=8)> [fullName]');
  process.exit(1);
}

const adminUrl = process.env.DATABASE_ADMIN_URL;
if (!adminUrl) {
  console.error('Missing DATABASE_ADMIN_URL in environment or .env');
  process.exit(1);
}

function hashPassword(plain) {
  const saltHex = randomBytes(16).toString('hex');
  const hashHex = scryptSync(plain, saltHex, 64).toString('hex');
  return `scrypt$${saltHex}$${hashHex}`;
}

const client = new Client({ connectionString: adminUrl });
await client.connect();

try {
  await client.query('BEGIN');

  const passwordHash = hashPassword(password);
  const existing = await client.query('SELECT id FROM public.users WHERE lower(email) = $1', [
    email,
  ]);

  let userId;
  if (existing.rows.length > 0) {
    userId = existing.rows[0].id;
    await client.query(
      'UPDATE public.users SET password_hash = $1, is_active = true, updated_at = now() WHERE id = $2',
      [passwordHash, userId],
    );
  } else {
    const inserted = await client.query(
      'INSERT INTO public.users (email, password_hash, is_active) VALUES ($1, $2, true) RETURNING id',
      [email, passwordHash],
    );
    userId = inserted.rows[0].id;
  }

  await client.query(
    `INSERT INTO public.profiles (
       id, email, full_name, role, status, contract_type, annual_leave_balance, hourly_rate_usd
     )
     VALUES ($1, $2, $3, 'admin', 'active', 'full_time', 12, 0)
     ON CONFLICT (id) DO UPDATE SET
       email = EXCLUDED.email,
       full_name = EXCLUDED.full_name,
       role = 'admin',
       status = 'active'`,
    [userId, email, fullName],
  );

  await client.query('COMMIT');
  console.log(`Admin provisioned: ${email} (${userId})`);
} catch (err) {
  await client.query('ROLLBACK');
  console.error('Failed to provision admin:', err instanceof Error ? err.message : err);
  process.exit(1);
} finally {
  await client.end();
}
