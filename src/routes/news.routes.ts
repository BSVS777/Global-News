import { Router } from 'express';
import type { createPublicNewsController } from '../controllers/publicNewsController';
import { validate } from '../middlewares/validate';
import { idParamsSchema } from '../validators/newsValidators';

type PublicNewsController = ReturnType<typeof createPublicNewsController>;

export function createPublicNewsRouter(controller: PublicNewsController): Router {
  const router = Router();

  router.get('/', controller.home);
  router.get('/api/news', controller.list);
  router.get('/news/:id', validate(idParamsSchema, 'params'), controller.detail);

  return router;
}
