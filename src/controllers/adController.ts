import type { RequestHandler, Response } from 'express';
import { z } from 'zod';
import { BadRequestError, ConflictError, PaymentDeclinedError } from '../errors/AppError';
import { asyncHandler } from '../middlewares/asyncHandler';
import { setFlash } from '../middlewares/flash';
import { type AdService, MSG } from '../services/adService';
import type { UploadService } from '../services/uploadService';
import type { AdPackage } from '../types/ads';
import { fieldErrors } from '../validators/authValidators';
import {
  AD_FORM_FIELDS,
  adContentSchema,
  PAYMENT_FORM_FIELDS,
  packageIdSchema,
  paymentFormSchema,
} from '../validators/adValidators';
import { toAdView, toPackageView, type AdView } from './adViewModels';
import { type FormValues, pickValues } from './formHelpers';
import { validatedId } from './publicNewsController';

export interface AdControllerDeps {
  adService: AdService;
  uploads: UploadService;
}

const packageFieldSchema = z.object({ package_id: packageIdSchema.shape.package });

interface AdFormState {
  adPackage: AdPackage;
  values: FormValues;
  errors?: Record<string, string>;
  error?: string | null;
  /** Present when editing. */
  ad?: AdView;
}

interface PayFormState {
  ad: AdView;
  values: FormValues;
  errors?: Record<string, string>;
  error?: string | null;
}

function valuesFromAd(ad: AdView): FormValues {
  return {
    type: ad.type,
    title: ad.title,
    body: ad.body,
    website: ad.linkUrl ?? '',
    contact_email: ad.contactEmail ?? '',
    contact_phone: ad.contactPhone ?? '',
    price: ad.productPriceUsd === null ? '' : String(ad.productPriceUsd),
  };
}

function currentUserId(res: Response): number {
  const user = res.locals.user;
  if (!user) throw new Error('requireRole must run before this handler');
  return user.id;
}

export function createAdController({ adService, uploads }: AdControllerDeps) {
  function renderForm(res: Response, status: number, state: AdFormState): void {
    res.status(status).render('ads/form', {
      title: state.ad ? 'Editar anuncio' : 'Nuevo anuncio',
      adPackage: toPackageView(state.adPackage),
      values: state.values,
      errors: state.errors ?? {},
      error: state.error ?? null,
      ad: state.ad ?? null,
      action: state.ad ? `/ads/${state.ad.id}/edit` : '/ads/new',
    });
  }

  function renderPay(res: Response, status: number, state: PayFormState): void {
    // Only the holder and expiry are echoed back: the card number and CVC are never re-rendered.
    res.status(status).render('ads/pay', {
      title: 'Pagar anuncio',
      ad: state.ad,
      values: state.values,
      errors: state.errors ?? {},
      error: state.error ?? null,
    });
  }

  const discardUpload = (coverUrl: string | undefined): Promise<void> => uploads.remove(coverUrl ?? null);

  const packages: RequestHandler = asyncHandler(async (_req, res) => {
    const list = await adService.listPackages();
    res.render('ads/packages', { title: 'Paquetes publicitarios', packages: list.map(toPackageView) });
  });

  const showNew: RequestHandler = asyncHandler(async (req, res) => {
    const query = packageIdSchema.safeParse(req.query);
    if (!query.success) return res.redirect('/ads/packages');
    const adPackage = await adService.getPackage(query.data.package);
    renderForm(res, 200, { adPackage, values: { type: 'business' } });
  });

  const create: RequestHandler = asyncHandler(async (req, res) => {
    try {
      const { package_id: packageId } = packageFieldSchema.parse(req.body);
      const adPackage = await adService.getPackage(packageId);
      const values = pickValues(req.body, AD_FORM_FIELDS);

      const parsed = adContentSchema.safeParse(req.body);
      if (!parsed.success) {
        await discardUpload(req.coverUrl);
        return renderForm(res, 400, { adPackage, values, errors: fieldErrors(parsed.error), error: 'Revisa los campos marcados.' });
      }

      const ad = await adService.submit(currentUserId(res), packageId, parsed.data, req.coverUrl ?? null);
      setFlash(res, 'success', 'Anuncio recibido. Completa el pago para que pueda ser revisado.');
      res.redirect(`/ads/${ad.id}/pay`);
    } catch (err) {
      await discardUpload(req.coverUrl);
      if (err instanceof z.ZodError) throw new BadRequestError('Selecciona un paquete válido');
      throw err;
    }
  });

  const mine: RequestHandler = asyncHandler(async (_req, res) => {
    const ads = await adService.listMine(currentUserId(res));
    res.render('ads/mine', { title: 'Mis anuncios', ads: ads.map(toAdView) });
  });

  const show: RequestHandler = asyncHandler(async (_req, res) => {
    const ad = toAdView(await adService.getForOwner(currentUserId(res), validatedId(res)));
    res.render('ads/detail', { title: ad.title, ad });
  });

  const showEdit: RequestHandler = asyncHandler(async (_req, res) => {
    const ad = toAdView(await adService.getForOwner(currentUserId(res), validatedId(res)));
    if (!ad.canEdit) throw new ConflictError(MSG.approvedLocked);
    const adPackage = await adService.getPackage(ad.packageId);
    renderForm(res, 200, { adPackage, values: valuesFromAd(ad), ad });
  });

  const update: RequestHandler = asyncHandler(async (req, res) => {
    const userId = currentUserId(res);
    const id = validatedId(res);
    try {
      const current = toAdView(await adService.getForOwner(userId, id));
      const values = pickValues(req.body, AD_FORM_FIELDS);
      const parsed = adContentSchema.safeParse(req.body);
      if (!parsed.success) {
        await discardUpload(req.coverUrl);
        const adPackage = await adService.getPackage(current.packageId);
        return renderForm(res, 400, {
          adPackage,
          values,
          errors: fieldErrors(parsed.error),
          error: 'Revisa los campos marcados.',
          ad: current,
        });
      }

      const { previousImageUrl } = await adService.update(userId, id, parsed.data, req.coverUrl ?? null);
      await uploads.remove(previousImageUrl);
      setFlash(res, 'success', 'Anuncio actualizado. Quedó pendiente de revisión.');
      res.redirect(`/ads/${id}`);
    } catch (err) {
      await discardUpload(req.coverUrl);
      throw err;
    }
  });

  const showPay: RequestHandler = asyncHandler(async (_req, res) => {
    const ad = toAdView(await adService.getForOwner(currentUserId(res), validatedId(res)));
    if (ad.paymentStatus === 'paid') throw new ConflictError(MSG.alreadyPaid);
    if (!ad.canPay) throw new ConflictError(MSG.rejectedPayment);
    renderPay(res, 200, { ad, values: {} });
  });

  const pay: RequestHandler = asyncHandler(async (req, res) => {
    const userId = currentUserId(res);
    const id = validatedId(res);
    const ad = toAdView(await adService.getForOwner(userId, id));
    const values = pickValues(req.body, PAYMENT_FORM_FIELDS);

    const parsed = paymentFormSchema.safeParse(req.body);
    if (!parsed.success) {
      return renderPay(res, 400, { ad, values, errors: fieldErrors(parsed.error), error: 'Revisa los datos de la tarjeta.' });
    }

    try {
      await adService.pay(userId, id, parsed.data);
    } catch (err) {
      if (err instanceof PaymentDeclinedError) return renderPay(res, err.status, { ad, values, error: err.message });
      throw err;
    }
    setFlash(res, 'success', 'Pago simulado recibido. Tu anuncio está pendiente de revisión.');
    res.redirect(`/ads/${id}`);
  });

  return { packages, showNew, create, mine, show, showEdit, update, showPay, pay };
}
