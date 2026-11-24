import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { errorHandler } from './middlewares/errorHandler';
import { notFound } from './middlewares/notFound';
import { registerRoutes } from './routes';

export interface AppOptions {
  /** Extra routes mounted before the 404/error handlers (test seam). */
  mountRoutes?: (app: Express) => void;
}

// Resolved from this file so views and static assets are found from both src/ and dist/.
const SRC_DIR = path.resolve(__dirname, '..', 'src');

/** The pool is injected so tests can pass an in-memory pg-mem pool. */
export function createApp(pool: Pool, options: AppOptions = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('view engine', 'ejs');
  app.set('views', path.join(SRC_DIR, 'views'));
  app.locals.pool = pool;

  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());
  app.use(express.static(path.join(SRC_DIR, 'public')));

  registerRoutes(app, pool);
  options.mountRoutes?.(app);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
