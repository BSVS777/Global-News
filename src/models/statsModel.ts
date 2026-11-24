import type { Queryable } from '../db/transaction';

export interface DashboardCounts {
  news: number;
  categories: number;
  users: number;
}

export async function getDashboardCounts(db: Queryable): Promise<DashboardCounts> {
  const res = await db.query<{ news: string | number; categories: string | number; users: string | number }>(
    `SELECT (SELECT COUNT(*) FROM news) AS news,
            (SELECT COUNT(*) FROM categories) AS categories,
            (SELECT COUNT(*) FROM users) AS users`,
  );
  const row = res.rows[0];
  return { news: Number(row?.news ?? 0), categories: Number(row?.categories ?? 0), users: Number(row?.users ?? 0) };
}
