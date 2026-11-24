import { newDb } from 'pg-mem';
import type { Pool } from 'pg';
import { initDatabase } from '../../src/db/init';

/**
 * Builds an isolated in-memory PostgreSQL (pg-mem) pool with the real schema
 * and seed applied, so tests exercise the same DDL as production.
 */
export async function createTestPool(options: { seed?: boolean } = {}): Promise<Pool> {
  const db = newDb();
  const { Pool: MemPool } = db.adapters.createPg();
  const pool: Pool = new MemPool();
  await initDatabase(pool, { seed: options.seed ?? true });
  return pool;
}
