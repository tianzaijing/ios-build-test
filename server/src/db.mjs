import pg from 'pg';

const { Pool } = pg;
export function createPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  return new Pool({ connectionString, max: Number(process.env.DB_POOL_MAX || 10), ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined });
}

export const schema = `
CREATE TABLE IF NOT EXISTS accounts (
 id UUID PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 display_name TEXT NOT NULL, is_admin BOOLEAN NOT NULL DEFAULT FALSE,
 disabled_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_login_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS families (
 id UUID PRIMARY KEY, name TEXT NOT NULL, created_by UUID NOT NULL REFERENCES accounts(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), revision BIGINT NOT NULL DEFAULT 0,
 store_json JSONB NOT NULL, store_bytes INTEGER NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS family_members (
 family_id UUID NOT NULL REFERENCES families(id) ON DELETE CASCADE,
 account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 role TEXT NOT NULL CHECK (role IN ('owner','editor','viewer')),
 joined_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(family_id, account_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_family_per_account ON family_members(account_id);
CREATE TABLE IF NOT EXISTS refresh_sessions (
 id UUID PRIMARY KEY, account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS refresh_sessions_active_idx ON refresh_sessions(id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS families_updated_idx ON families(updated_at DESC);
`;

export async function migrate(pool) { await pool.query(schema); }
