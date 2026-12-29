#!/bin/sh
set -eu

ERP_APP_USER="${ERP_APP_USER:-erp_app}"
ERP_APP_PASSWORD="${ERP_APP_PASSWORD:-erp_app_dev_password}"

echo "[erp-init] Ensuring non-superuser role '${ERP_APP_USER}' (NOBYPASSRLS)..."
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_user="$ERP_APP_USER" \
  -v app_pass="$ERP_APP_PASSWORD" <<'EOSQL'
SELECT format(
  'CREATE ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS',
  :'app_user',
  :'app_pass'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user')\gexec

SELECT format(
  'ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS',
  :'app_user',
  :'app_pass'
)\gexec

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;

CREATE TABLE IF NOT EXISTS private.schema_migrations (
  filename text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
EOSQL

for f in /erp-db/migrations/*.sql; do
  [ -e "$f" ] || continue
  base="$(basename "$f")"
  echo "[erp-init] Applying migration: ${base}"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f "$f"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -v fname="$base" <<'EOSQL'
INSERT INTO private.schema_migrations (filename) VALUES (:'fname') ON CONFLICT (filename) DO NOTHING;
EOSQL
done

if [ "${SKIP_SEED:-false}" != "true" ] && [ -f /erp-db/seed.sql ]; then
  echo "[erp-init] Running idempotent seed: seed.sql"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /erp-db/seed.sql
fi

echo "[erp-init] Database initialization complete."
