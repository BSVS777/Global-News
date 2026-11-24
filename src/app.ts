import { randomBytes } from 'node:crypto';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { authenticate } from './middlewares/auth';
import { errorHandler } from './middlewares/errorHandler';
import { notFound } from './middlewares/notFound';
import { registerRoutes } from './routes';
import { createAuthService } from './services/authService';
import type { AuthConfig } from './types/auth';

export interface AppOptions {
  /** Auth settings; server.ts passes the validated environment config. */
  config?: AuthConfig;
  /** Extra routes mounted before the 404/error handlers (test seam). */
  mountRoutes?: (app: Express) => void;
}

// Resolved from this file so views and static assets are found from both src/ and dist/.
const SRC_DIR = path.resolve(__dirname, '..', 'src');

/** Without explicit config (e.g. tests that ignore auth) fall back to a random per-process secret, never a hardcoded one. */
function defaultAuthConfig(): AuthConfig {
  return { jwtSecret: randomBytes(32).toString('hex'), jwtExpiresIn: '2h', nodeEnv: 'test' };
}

/** The pool is injected so tests can pass an in-memory pg-mem pool. */
export function createApp(pool: Pool, options: AppOptions = {}): Express {
  const app = express();
  const config = options.config ?? defaultAuthConfig();
  const authService = createAuthService(pool, config);

  app.disable('x-powered-by');
  app.set('view engine', 'ejs');
  app.set('views', path.join(SRC_DIR, 'views'));
  app.locals.pool = pool;

  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());
  app.use(express.static(path.join(SRC_DIR, 'public')));
  // After static assets so file requests do not trigger a user lookup.
  app.use(authenticate(authService, config.nodeEnv));

  registerRoutes(app, { pool, authService, config });
  options.mountRoutes?.(app);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
