import type { RequestHandler } from 'express';
import type { Pool } from 'pg';
import { asyncHandler } from '../middlewares/asyncHandler';
import { getDashboardCounts } from '../models/statsModel';

export function createAdminDashboardController(pool: Pool) {
  const show: RequestHandler = asyncHandler(async (_req, res) => {
    res.render('admin/dashboard', { title: 'Panel de administración', counts: await getDashboardCounts(pool) });
  });

  return { show };
}
