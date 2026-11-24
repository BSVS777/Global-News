import { Router } from 'express';
import type { createAdController } from '../controllers/adController';
import { requireRole } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import type { UploadService } from '../services/uploadService';
import { idParamsSchema } from '../validators/newsValidators';

export interface AdsRouterDeps {
  ads: ReturnType<typeof createAdController>;
  uploads: UploadService;
}

/**
 * Advertiser area. Fixed paths come before `/ads/:id`; the role check runs before the
 * upload parser, so nothing is parsed or stored for other users.
 */
export function createAdsRouter({ ads, uploads }: AdsRouterDeps): Router {
  const router = Router();
  const advertiser = requireRole('advertiser');
  const withId = validate(idParamsSchema, 'params');

  // Public: anonymous visitors see the packages and are invited to sign in.
  router.get('/ads/packages', ads.packages);

  router.get('/ads/new', advertiser, ads.showNew);
  router.post('/ads/new', advertiser, ...uploads.coverUpload, ads.create);
  router.get('/ads/mine', advertiser, ads.mine);

  router.get('/ads/:id', advertiser, withId, ads.show);
  router.get('/ads/:id/pay', advertiser, withId, ads.showPay);
  router.post('/ads/:id/pay', advertiser, withId, ads.pay);
  router.get('/ads/:id/edit', advertiser, withId, ads.showEdit);
  router.post('/ads/:id/edit', advertiser, withId, ...uploads.coverUpload, ads.update);

  return router;
}
