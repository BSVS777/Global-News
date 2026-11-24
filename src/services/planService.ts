import type { Pool } from 'pg';
import { listPlans } from '../models/planModel';
import type { Plan } from '../types/auth';

export function getPlans(pool: Pool): Promise<Plan[]> {
  return listPlans(pool);
}
