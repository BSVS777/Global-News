import type { RequestHandler, Response } from 'express';
import { AppError } from '../errors/AppError';
import { asyncHandler } from '../middlewares/asyncHandler';
import { setFlash } from '../middlewares/flash';
import type { AdService } from '../services/adService';
import { AD_STATUSES } from '../types/ads';
import { adStatusFilterSchema, rejectSchema } from '../validators/adValidators';
import { fieldErrors } from '../validators/authValidators';
import { toAdView, AD_STATUS_LABELS } from './adViewModels';
import { validatedId } from './publicNewsController';

function reviewerId(res: Response): number {
  const user = res.locals.user;
  if (!user) throw new Error('requireRole must run before this handler');
  return user.id;
}

/** Review conflicts (unpaid, already reviewed) and a missing note are shown on the detail page, not the error page. */
const isReviewError = (err: unknown): err is AppError => err instanceof AppError && (err.status === 409 || err.status === 400);

export function createAdminAdController(adService: AdService) {
  async function renderDetail(res: Response, id: number, status: number, error: string | null): Promise<void> {
    const ad = toAdView(await adService.getForAdmin(id));
    res.status(status).render('admin/ad-detail', { title: `Anuncio: ${ad.title}`, ad, error });
  }

  const list: RequestHandler = asyncHandler(async (req, res) => {
    const status = adStatusFilterSchema.parse(req.query.status);
    const ads = await adService.listForAdmin(status);
    res.render('admin/ads-list', {
      title: 'Anuncios',
      ads: ads.map(toAdView),
      status: status ?? '',
      filters: [
        { label: 'Todos', href: '/admin/ads', active: status === undefined },
        ...AD_STATUSES.map((s) => ({ label: AD_STATUS_LABELS[s], href: `/admin/ads?status=${s}`, active: status === s })),
      ],
    });
  });

  const show: RequestHandler = asyncHandler(async (_req, res) => {
    await renderDetail(res, validatedId(res), 200, null);
  });

  const approve: RequestHandler = asyncHandler(async (_req, res) => {
    const id = validatedId(res);
    try {
      await adService.approve(reviewerId(res), id);
    } catch (err) {
      if (isReviewError(err)) return renderDetail(res, id, err.status, err.message);
      throw err;
    }
    setFlash(res, 'success', 'Anuncio aprobado. Ya se muestra al público.');
    res.redirect(`/admin/ads/${id}`);
  });

  const reject: RequestHandler = asyncHandler(async (req, res) => {
    const id = validatedId(res);
    const parsed = rejectSchema.safeParse(req.body);
    if (!parsed.success) {
      return renderDetail(res, id, 400, fieldErrors(parsed.error).review_note ?? 'Indica el motivo del rechazo');
    }
    try {
      await adService.reject(reviewerId(res), id, parsed.data.review_note);
    } catch (err) {
      if (isReviewError(err)) return renderDetail(res, id, err.status, err.message);
      throw err;
    }
    setFlash(res, 'success', 'Anuncio rechazado. El anunciante verá el motivo.');
    res.redirect(`/admin/ads/${id}`);
  });

  return { list, show, approve, reject };
}
