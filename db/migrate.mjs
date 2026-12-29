#!/usr/bin/env node
/**
 * Standalone PostgreSQL migration & seed runner for ERP.
 *
 * Usage:
 *   node db/migrate.mjs          # apply any pending migrations in db/migrations/
 *   node db/migrate.mjs --seed   # apply pending migrations + run db/seed.sql
 *   node db/migrate.mjs --seed-only
 *
 * Uses DATABASE_ADMIN_URL from environment or root `.env`.
 * Automatically uses `pg` if installed, falling back to `psql` or `docker compose exec postgres psql`.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const SEED_PATH = path.join(__dirname, 'seed.sql');
const ENV_PATH = path.join(ROOT_DIR, '.env');
const COMPOSE_FILE = path.join(ROOT_DIR, 'docker', 'docker-compose.yml');

function loadDotEnv() {
  if (!existsSync(ENV_PATH)) return;
  const content = readFileSync(ENV_PATH, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function tryLoadPg() {
  const candidates = [
    path.join(ROOT_DIR, 'package.json'),
    path.join(ROOT_DIR, 'backend', 'package.json'),
  ];
  for (const pkg of candidates) {
    if (!existsSync(pkg)) continue;
    try {
      const req = createRequire(pkg);
      return req('pg');
    } catch {
      // try next
    }
  }
  return null;
}

function hasCommand(cmd) {
  const res = spawnSync('which', [cmd], { stdio: 'ignore' });
  return res.status === 0;
}

function runWithPsql(sql, databaseUrl) {
  const res = spawnSync('psql', ['-v', 'ON_ERROR_STOP=1', '-t', '-A', databaseUrl], {
    input: sql,
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    throw new Error(res.stderr || `psql exited with code ${res.status}`);
  }
  return res.stdout.trim();
}

function runWithDockerPsql(sql) {
  const pgUser = process.env.POSTGRES_USER || 'erp_admin';
  const pgDb = process.env.POSTGRES_DB || 'erp';
  const res = spawnSync(
    'docker',
    ['compose', '-f', COMPOSE_FILE, 'exec', '-T', 'postgres', 'psql', '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-U', pgUser, '-d', pgDb],
    {
      input: sql,
      encoding: 'utf8',
    },
  );
  if (res.status !== 0) {
    throw new Error(res.stderr || `docker compose exec psql exited with code ${res.status}`);
  }
  return res.stdout.trim();
}

async function createExecutor(databaseUrl) {
  const pg = tryLoadPg();
  if (pg) {
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    return {
      mode: 'pg',
      async query(sql, params = []) {
        const result = await client.query(sql, params);
        return result.rows;
      },
      async execSql(sql) {
        await client.query(sql);
      },
      async close() {
        await client.end();
      },
    };
  }

  if (hasCommand('psql')) {
    return {
      mode: 'psql',
      async query(sql) {
        const out = runWithPsql(sql, databaseUrl);
        return out ? out.split('\n').map((line) => ({ value: line })) : [];
      },
      async execSql(sql) {
        runWithPsql(sql, databaseUrl);
      },
      async close() {},
    };
  }

  if (hasCommand('docker')) {
    // quick check that postgres container is reachable
    execFileSync('docker', ['compose', '-f', COMPOSE_FILE, 'ps', '-q', 'postgres'], { stdio: 'ignore' });
    return {
      mode: 'docker-psql',
      async query(sql) {
        const out = runWithDockerPsql(sql);
        return out ? out.split('\n').map((line) => ({ value: line })) : [];
      },
      async execSql(sql) {
        runWithDockerPsql(sql);
      },
      async close() {},
    };
  }

  throw new Error('No PostgreSQL client available (install `pg` package, `psql`, or start Docker postgres).');
}

async function main() {
  loadDotEnv();
  const args = new Set(process.argv.slice(2));
  const seedOnly = args.has('--seed-only');
  const shouldSeed = seedOnly || args.has('--seed');

  const databaseUrl =
    process.env.DATABASE_ADMIN_URL ||
    `postgresql://${process.env.POSTGRES_USER || 'erp_admin'}:${process.env.POSTGRES_PASSWORD || 'erp_admin_dev_password'}@localhost:${process.env.POSTGRES_PORT || '5432'}/${process.env.POSTGRES_DB || 'erp'}`;

  const db = await createExecutor(databaseUrl);
  console.log(`[migrate] Connected via ${db.mode}`);

  try {
    if (!seedOnly) {
      await db.execSql(`
        CREATE SCHEMA IF NOT EXISTS private;
        REVOKE ALL ON SCHEMA private FROM PUBLIC;
        CREATE TABLE IF NOT EXISTS private.schema_migrations (
          filename text PRIMARY KEY,
          applied_at timestamptz NOT NULL DEFAULT now()
        );
      `);

      const rows = await db.query('SELECT filename FROM private.schema_migrations ORDER BY filename;');
      const applied = new Set(rows.map((r) => r.filename ?? r.value));

      const files = readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.sql'))
        .sort();

      for (const file of files) {
        if (applied.has(file)) {
          console.log(`[migrate] Skipping already applied: ${file}`);
          continue;
        }
        const sql = readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
        console.log(`[migrate] Applying ${file}...`);
        const escapedFile = file.replace(/'/g, "''");
        await db.execSql(`BEGIN;\n${sql}\nINSERT INTO private.schema_migrations (filename) VALUES ('${escapedFile}') ON CONFLICT (filename) DO NOTHING;\nCOMMIT;`);
        console.log(`[migrate] Applied ${file}`);
      }
    }

    if (shouldSeed) {
      const seedSql = readFileSync(SEED_PATH, 'utf8');
      console.log('[migrate] Running idempotent db/seed.sql...');
      await db.execSql(seedSql);
      console.log('[migrate] Seed complete.');
    }
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('[migrate] Failed:', err.message);
  process.exit(1);
});
