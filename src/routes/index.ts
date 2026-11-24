import type { Express } from 'express';
import { createAuthController, type AuthControllerDeps } from '../controllers/authController';
import { createAuthRouter } from './auth.routes';
import { healthRouter } from './health.routes';

export type RouteDeps = AuthControllerDeps & { uploadsDir: string };

/** Central route registry; feature routers are mounted here as they are added. */
export function registerRoutes(app: Express, deps: RouteDeps): void {
  app.use(healthRouter);
  app.use(createAuthRouter(createAuthController(deps)));
}
