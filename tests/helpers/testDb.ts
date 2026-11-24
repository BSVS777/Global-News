import { DataType, newDb } from 'pg-mem';
import type { Pool } from 'pg';
import { initDatabase } from '../../src/db/init';

/**
 * Builds an isolated in-memory PostgreSQL (pg-mem) pool with the real schema
 * and seed applied, so tests exercise the same DDL as production.
 */
export async function createTestPool(options: { seed?: boolean } = {}): Promise<Pool> {
  const db = newDb();
  // pg-mem lacks this PostgreSQL built-in; the shim mirrors its exact semantics
  // (1-based index of the substring, 0 when absent) so production SQL runs unchanged.
  db.public.registerFunction({
    name: 'strpos',
    args: [DataType.text, DataType.text],
    returns: DataType.integer,
    implementation: (haystack: string, needle: string) => haystack.indexOf(needle) + 1,
  });
  const { Pool: MemPool } = db.adapters.createPg();
  const pool: Pool = new MemPool();
  await initDatabase(pool, { seed: options.seed ?? true });
  return pool;
}
