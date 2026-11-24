import type { Pool, PoolClient } from 'pg';

/** Anything that can run a query: the pool itself or a client checked out for a transaction. */
export type Queryable = Pick<Pool, 'query'>;

/** Runs `work` on a dedicated client inside BEGIN/COMMIT, rolling back on any error. */
export async function withTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
