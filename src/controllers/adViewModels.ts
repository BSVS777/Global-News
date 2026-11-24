import type { AdPackage, AdStatus, AdSubmission, AdType, PaymentStatus } from '../types/ads';
import { formatDate } from './viewModels';

// UI copy lives in the presentation layer; the database keeps stable English identifiers.
export const AD_TYPE_LABELS: Record<AdType, string> = {
  business: 'Perfil de negocio',
  product: 'Anuncio de producto',
  advertorial: 'Publirreportaje',
};

const STATUS_COPY: Record<AdStatus, { label: string; badge: string }> = {
  pending: { label: 'Pendiente de revisión', badge: 'text-bg-warning' },
  approved: { label: 'Aprobado', badge: 'text-bg-success' },
  rejected: { label: 'Rechazado', badge: 'text-bg-danger' },
};

const PAYMENT_COPY: Record<PaymentStatus, { label: string; badge: string }> = {
  unpaid: { label: 'Pago pendiente', badge: 'text-bg-secondary' },
  paid: { label: 'Pagado', badge: 'text-bg-info' },
};

export const AD_STATUS_LABELS: Record<AdStatus, string> = {
  pending: STATUS_COPY.pending.label,
  approved: STATUS_COPY.approved.label,
  rejected: STATUS_COPY.rejected.label,
};

const EXCERPT_LENGTH = 140;

export const formatUsd = (amount: number): string => `USD ${amount.toFixed(2)}`;

export interface PackageView extends AdPackage {
  priceLabel: string;
  durationLabel: string;
}

export function toPackageView(adPackage: AdPackage): PackageView {
  return {
    ...adPackage,
    priceLabel: formatUsd(adPackage.priceUsd),
    durationLabel: `${adPackage.durationDays} días`,
  };
}

export interface AdView extends AdSubmission {
  typeLabel: string;
  statusLabel: string;
  statusBadge: string;
  paymentLabel: string;
  paymentBadge: string;
  priceLabel: string;
  productPriceLabel: string | null;
  excerpt: string;
  dateLabel: string;
  endsLabel: string | null;
  isHttpLink: boolean;
  canEdit: boolean;
  canPay: boolean;
}

export function toExcerpt(body: string): string {
  return body.length > EXCERPT_LENGTH ? `${body.slice(0, EXCERPT_LENGTH).trimEnd()}…` : body;
}

export function toAdView(ad: AdSubmission): AdView {
  const status = STATUS_COPY[ad.status];
  const payment = PAYMENT_COPY[ad.paymentStatus];
  return {
    ...ad,
    typeLabel: AD_TYPE_LABELS[ad.type],
    statusLabel: status.label,
    statusBadge: status.badge,
    paymentLabel: payment.label,
    paymentBadge: payment.badge,
    priceLabel: formatUsd(ad.packagePriceUsd),
    productPriceLabel: ad.productPriceUsd === null ? null : formatUsd(ad.productPriceUsd),
    excerpt: toExcerpt(ad.body),
    dateLabel: formatDate(ad.createdAt),
    endsLabel: ad.endsAt ? formatDate(ad.endsAt) : null,
    // The validator only lets http(s) through; the view re-checks before building an href.
    isHttpLink: ad.linkUrl !== null && /^https?:\/\//i.test(ad.linkUrl),
    canEdit: ad.status !== 'approved',
    canPay: ad.paymentStatus === 'unpaid' && ad.status !== 'rejected',
  };
}
