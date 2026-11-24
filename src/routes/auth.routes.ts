import { Router } from 'express';
import type { createAuthController } from '../controllers/authController';
import { requireAuth } from '../middlewares/auth';

type AuthController = ReturnType<typeof createAuthController>;

export function createAuthRouter(controller: AuthController): Router {
  const router = Router();

  router.get('/register', controller.showRegister);
  router.post('/register', controller.register);
  router.get('/login', controller.showLogin);
  router.post('/login', controller.login);
  router.post('/logout', controller.logout);
  router.get('/plans', controller.plans);
  router.get('/dashboard', requireAuth, controller.dashboard);

  return router;
}
