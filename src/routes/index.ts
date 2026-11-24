import type { Express } from 'express';
import type { Pool } from 'pg';
import { healthRouter } from './health.routes';

/** Central route registry; feature routers are mounted here as they are added. */
export function registerRoutes(app: Express, _pool: Pool): void {
  app.use(healthRouter);
}
