import type { Express } from 'express';
import { createAuthController, type AuthControllerDeps } from '../controllers/authController';
import { createAdminCategoryController } from '../controllers/adminCategoryController';
import { createAdminDashboardController } from '../controllers/adminDashboardController';
import { createAdminNewsController } from '../controllers/adminNewsController';
import { createPublicNewsController } from '../controllers/publicNewsController';
import { createCategoryService } from '../services/categoryService';
import { createNewsService } from '../services/newsService';
import { createUploadService } from '../services/uploadService';
import { createAdminRouter } from './admin.routes';
import { createAuthRouter } from './auth.routes';
import { healthRouter } from './health.routes';
import { createPublicNewsRouter } from './news.routes';

export type RouteDeps = AuthControllerDeps & { uploadsDir: string };

/** Central route registry; feature routers are mounted here as they are added. */
export function registerRoutes(app: Express, deps: RouteDeps): void {
  const newsService = createNewsService(deps.pool);
  const categoryService = createCategoryService(deps.pool);
  const uploads = createUploadService(deps.uploadsDir);

  app.use(healthRouter);
  app.use(createAuthRouter(createAuthController(deps)));
  app.use(createPublicNewsRouter(createPublicNewsController({ newsService, categoryService })));
  app.use(
    '/admin',
    createAdminRouter({
      dashboard: createAdminDashboardController(deps.pool),
      news: createAdminNewsController({ newsService, categoryService, uploads }),
      categories: createAdminCategoryController(categoryService),
      uploads,
    }),
  );
}
