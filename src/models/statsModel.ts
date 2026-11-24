import type { Queryable } from '../db/transaction';

export interface DashboardCounts {
  news: number;
  categories: number;
  users: number;
  /** Ad submissions waiting for review. */
  pendingAds: number;
}

export async function getDashboardCounts(db: Queryable): Promise<DashboardCounts> {
  type Count = string | number;
  const res = await db.query<{ news: Count; categories: Count; users: Count; pending_ads: Count }>(
    `SELECT (SELECT COUNT(*) FROM news) AS news,
            (SELECT COUNT(*) FROM categories) AS categories,
            (SELECT COUNT(*) FROM users) AS users,
            (SELECT COUNT(*) FROM ad_submissions WHERE status = 'pending') AS pending_ads`,
  );
  const row = res.rows[0];
  return {
    news: Number(row?.news ?? 0),
    categories: Number(row?.categories ?? 0),
    users: Number(row?.users ?? 0),
    pendingAds: Number(row?.pending_ads ?? 0),
  };
}
