import type { Pool } from 'pg';
import type { Plan, PlanName } from '../types/auth';

type PlanRow = { id: number; name: PlanName; price_usd: string; description: string | null };

function toPlan(row: PlanRow): Plan {
  // NUMERIC columns arrive from pg as strings.
  return { id: row.id, name: row.name, priceUsd: Number(row.price_usd), description: row.description };
}

export async function listPlans(pool: Pool): Promise<Plan[]> {
  const res = await pool.query<PlanRow>(
    'SELECT id, name, price_usd, description FROM plans ORDER BY price_usd, id',
  );
  return res.rows.map(toPlan);
}

export async function findPlanById(pool: Pool, id: number): Promise<Plan | null> {
  const res = await pool.query<PlanRow>(
    'SELECT id, name, price_usd, description FROM plans WHERE id = $1',
    [id],
  );
  const row = res.rows[0];
  return row ? toPlan(row) : null;
}
