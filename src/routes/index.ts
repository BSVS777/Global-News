import type { Express } from 'express';
import type { Pool } from 'pg';
import type { AuthService } from '../services/authService';
import type { AuthConfig } from '../types/auth';
import { healthRouter } from './health.routes';

export interface RouteDeps {
  pool: Pool;
  authService: AuthService;
  config: AuthConfig;
}

/** Central route registry; feature routers are mounted here as they are added. */
export function registerRoutes(app: Express, _deps: RouteDeps): void {
  app.use(healthRouter);
}
