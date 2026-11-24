import { readFile } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import type { Pool } from 'pg';

// Resolved from this file so it works from both src/ (tsx, vitest) and dist/ (tsc output).
const DB_DIR = path.resolve(__dirname, '..', '..', 'db');

export const SEED_ADMIN = {
  name: 'GlobalNews Admin',
  email: 'admin@globalnews.test',
  password: 'Admin123!',
} as const;

const BCRYPT_COST = 10;

async function runSqlFile(pool: Pool, fileName: string): Promise<void> {
  const sql = await readFile(path.join(DB_DIR, fileName), 'utf8');
  await pool.query(sql);
}

async function ensureAdmin(pool: Pool): Promise<void> {
  const existing = await pool.query('SELECT 1 FROM users WHERE email = $1', [SEED_ADMIN.email]);
  if (existing.rowCount) return;

  const hash = await bcrypt.hash(SEED_ADMIN.password, BCRYPT_COST);
  await pool.query(
    `INSERT INTO users (name, email, password_hash, role_id, plan_id)
     VALUES ($1, $2, $3,
             (SELECT id FROM roles WHERE name = 'admin'),
             (SELECT id FROM plans WHERE name = 'premium'))`,
    [SEED_ADMIN.name, SEED_ADMIN.email, hash],
  );
}

export async function applySchema(pool: Pool): Promise<void> {
  await runSqlFile(pool, 'schema.sql');
}

/** Order matters: reference data -> admin (needs role/plan) -> news (needs admin as author). */
export async function applySeed(pool: Pool): Promise<void> {
  await runSqlFile(pool, 'seed.sql');
  await ensureAdmin(pool);
  const news = await pool.query('SELECT 1 FROM news LIMIT 1');
  if (!news.rowCount) await runSqlFile(pool, 'seed_news.sql');
}

async function schemaExists(pool: Pool): Promise<boolean> {
  const res = await pool.query(
    "SELECT 1 FROM information_schema.tables WHERE table_name = 'roles'",
  );
  return Boolean(res.rowCount);
}

export async function initDatabase(pool: Pool, options: { seed: boolean }): Promise<void> {
  // Skipping an existing schema keeps repeated runs safe; pg-mem (used in tests)
  // rejects CREATE TABLE IF NOT EXISTS with constraints on a table that already exists.
  if (!(await schemaExists(pool))) await applySchema(pool);
  if (options.seed) await applySeed(pool);
}
