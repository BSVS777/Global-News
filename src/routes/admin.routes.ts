import { Router } from 'express';
import type { createAdminAdController } from '../controllers/adminAdController';
import type { createAdminCategoryController } from '../controllers/adminCategoryController';
import type { createAdminDashboardController } from '../controllers/adminDashboardController';
import type { createAdminNewsController } from '../controllers/adminNewsController';
import { requireRole } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import type { UploadService } from '../services/uploadService';
import { idParamsSchema } from '../validators/newsValidators';

export interface AdminControllers {
  dashboard: ReturnType<typeof createAdminDashboardController>;
  news: ReturnType<typeof createAdminNewsController>;
  categories: ReturnType<typeof createAdminCategoryController>;
  ads: ReturnType<typeof createAdminAdController>;
  uploads: UploadService;
}

/** Mounted at /admin. The role check runs first, so nothing (not even an upload) is parsed for other users. */
export function createAdminRouter({ dashboard, news, categories, ads, uploads }: AdminControllers): Router {
  const router = Router();
  const withId = validate(idParamsSchema, 'params');

  router.use(requireRole('admin'));

  router.get('/', dashboard.show);

  router.get('/news', news.list);
  router.get('/news/new', news.showCreate);
  router.post('/news/new', ...uploads.coverUpload, news.create);
  router.get('/news/:id/edit', withId, news.showEdit);
  router.post('/news/:id/edit', withId, ...uploads.coverUpload, news.update);
  router.post('/news/:id/delete', withId, news.remove);

  router.get('/categories', categories.list);
  router.get('/categories/new', categories.showCreate);
  router.post('/categories/new', categories.create);
  router.get('/categories/:id/edit', withId, categories.showEdit);
  router.post('/categories/:id/edit', withId, categories.update);
  router.post('/categories/:id/delete', withId, categories.remove);

  router.get('/ads', ads.list);
  router.get('/ads/:id', withId, ads.show);
  router.post('/ads/:id/approve', withId, ads.approve);
  router.post('/ads/:id/reject', withId, ads.reject);

  return router;
}
