import type { Pool } from 'pg';
import { BadRequestError, ConflictError, NotFoundError, PaymentDeclinedError } from '../errors/AppError';
import {
  approveSubmission,
  countByStatus,
  findPackageById,
  findSubmissionById,
  insertSubmission,
  listApprovedActive,
  listPackages,
  listSubmissionsByUser,
  listSubmissionsForAdmin,
  markPaid,
  rejectSubmission,
  updateSubmissionContent,
} from '../models/adModel';
import type { AdContent, AdPackage, AdStatus, AdSubmission, CardPayment } from '../types/ads';
import { createMockPaymentGateway, type PaymentGateway } from './paymentGateway';

const DAY_MS = 24 * 60 * 60 * 1000;

export const MSG = {
  notFound: 'Anuncio no encontrado',
  approvedLocked: 'Un anuncio aprobado ya no se puede editar',
  alreadyPaid: 'Este anuncio ya fue pagado',
  rejectedPayment: 'Este anuncio fue rechazado: edítalo y reenvíalo antes de pagar',
  notPending: 'Solo se pueden revisar anuncios pendientes de revisión',
  unpaid: 'No se puede aprobar: el anunciante aún no ha completado el pago',
  declined: 'La tarjeta fue rechazada. No se realizó ningún cobro; prueba con otra tarjeta.',
  noteRequired: 'Indica el motivo del rechazo',
} as const;

export interface AdServiceOptions {
  gateway?: PaymentGateway;
  /** Clock seam: lets tests move time to check expiry. */
  now?: () => Date;
}

export interface AdService {
  listPackages(): Promise<AdPackage[]>;
  getPackage(id: number): Promise<AdPackage>;
  submit(advertiserId: number, packageId: number, content: AdContent, imageUrl: string | null): Promise<AdSubmission>;
  /** 404 for unknown ids and for ads of other advertisers, so ids of others are never confirmed. */
  getForOwner(advertiserId: number, id: number): Promise<AdSubmission>;
  getForAdmin(id: number): Promise<AdSubmission>;
  listMine(advertiserId: number): Promise<AdSubmission[]>;
  listForAdmin(status?: AdStatus): Promise<AdSubmission[]>;
  update(
    advertiserId: number,
    id: number,
    content: AdContent,
    imageUrl: string | null,
  ): Promise<{ ad: AdSubmission; previousImageUrl: string | null }>;
  pay(advertiserId: number, id: number, card: CardPayment): Promise<AdSubmission>;
  approve(reviewerId: number, id: number, note?: string | null): Promise<AdSubmission>;
  reject(reviewerId: number, id: number, note: string): Promise<AdSubmission>;
  listPublic(limit: number): Promise<AdSubmission[]>;
  countPending(): Promise<number>;
}

/**
 * State rules (status: pending | approved | rejected, payment: unpaid | paid):
 * - new ads are pending + unpaid;
 * - the owner may edit while pending or rejected (a rejected edit goes back to pending);
 * - the owner may pay once, and not while rejected;
 * - an admin may approve only a pending ad that is paid, and reject only a pending ad with a note;
 * - an approved ad is public until `ends_at` (approval time + package duration).
 * Each transition is also guarded in SQL, so concurrent requests cannot skip a rule.
 */
export function createAdService(pool: Pool, options: AdServiceOptions = {}): AdService {
  const gateway = options.gateway ?? createMockPaymentGateway();
  const now = options.now ?? (() => new Date());

  async function getPackage(id: number): Promise<AdPackage> {
    const adPackage = await findPackageById(pool, id);
    if (!adPackage) throw new BadRequestError('Selecciona un paquete válido');
    return adPackage;
  }

  async function load(id: number): Promise<AdSubmission> {
    const ad = await findSubmissionById(pool, id);
    if (!ad) throw new NotFoundError(MSG.notFound);
    return ad;
  }

  async function getForOwner(advertiserId: number, id: number): Promise<AdSubmission> {
    const ad = await load(id);
    if (ad.advertiserId !== advertiserId) throw new NotFoundError(MSG.notFound);
    return ad;
  }

  async function submit(
    advertiserId: number,
    packageId: number,
    content: AdContent,
    imageUrl: string | null,
  ): Promise<AdSubmission> {
    await getPackage(packageId);
    return load(await insertSubmission(pool, advertiserId, packageId, content, imageUrl));
  }

  async function update(advertiserId: number, id: number, content: AdContent, imageUrl: string | null) {
    const current = await getForOwner(advertiserId, id);
    if (current.status === 'approved') throw new ConflictError(MSG.approvedLocked);
    if (!(await updateSubmissionContent(pool, id, content, imageUrl))) throw new ConflictError(MSG.approvedLocked);
    return { ad: await load(id), previousImageUrl: imageUrl ? current.imageUrl : null };
  }

  async function pay(advertiserId: number, id: number, card: CardPayment): Promise<AdSubmission> {
    const ad = await getForOwner(advertiserId, id);
    if (ad.paymentStatus === 'paid') throw new ConflictError(MSG.alreadyPaid);
    if (ad.status === 'rejected') throw new ConflictError(MSG.rejectedPayment);

    // The amount comes from the package row, never from the request.
    const result = await gateway.charge({ ...card, amountUsd: ad.packagePriceUsd });
    if (!result.ok) throw new PaymentDeclinedError(MSG.declined);

    if (!(await markPaid(pool, id, result.last4, ad.packagePriceUsd, now()))) throw new ConflictError(MSG.alreadyPaid);
    return load(id);
  }

  async function approve(reviewerId: number, id: number, note: string | null = null): Promise<AdSubmission> {
    const ad = await load(id);
    if (ad.status !== 'pending') throw new ConflictError(MSG.notPending);
    if (ad.paymentStatus !== 'paid') throw new ConflictError(MSG.unpaid);

    const reviewedAt = now();
    const endsAt = new Date(reviewedAt.getTime() + ad.packageDurationDays * DAY_MS);
    if (!(await approveSubmission(pool, id, reviewerId, reviewedAt, endsAt, note))) throw new ConflictError(MSG.notPending);
    return load(id);
  }

  async function reject(reviewerId: number, id: number, note: string): Promise<AdSubmission> {
    const trimmed = note.trim();
    if (!trimmed) throw new BadRequestError(MSG.noteRequired);
    const ad = await load(id);
    if (ad.status !== 'pending') throw new ConflictError(MSG.notPending);
    if (!(await rejectSubmission(pool, id, reviewerId, now(), trimmed))) throw new ConflictError(MSG.notPending);
    return load(id);
  }

  return {
    listPackages: () => listPackages(pool),
    getPackage,
    submit,
    getForOwner,
    getForAdmin: load,
    listMine: (advertiserId) => listSubmissionsByUser(pool, advertiserId),
    listForAdmin: (status) => listSubmissionsForAdmin(pool, status),
    update,
    pay,
    approve,
    reject,
    listPublic: (limit) => listApprovedActive(pool, now(), limit),
    countPending: () => countByStatus(pool, 'pending'),
  };
}
