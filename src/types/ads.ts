export const AD_TYPES = ['business', 'product', 'advertorial'] as const;
export type AdType = (typeof AD_TYPES)[number];

export const AD_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type AdStatus = (typeof AD_STATUSES)[number];

export type PaymentStatus = 'unpaid' | 'paid';

export interface AdPackage {
  id: number;
  name: string;
  description: string | null;
  priceUsd: number;
  durationDays: number;
}

/** Validated ad form data. `body` is stored in the `description` column. */
export interface AdContent {
  type: AdType;
  title: string;
  body: string;
  linkUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  productPriceUsd: number | null;
}

/** A submission joined with its package and advertiser. */
export interface AdSubmission extends AdContent {
  id: number;
  advertiserId: number;
  advertiserName: string;
  packageId: number;
  packageName: string;
  packageDurationDays: number;
  packagePriceUsd: number;
  imageUrl: string | null;
  status: AdStatus;
  paymentStatus: PaymentStatus;
  /** The only card data ever stored. */
  cardLast4: string | null;
  amountUsd: number | null;
  paidAt: Date | null;
  /** End of the public run; set when the ad is approved. */
  endsAt: Date | null;
  reviewedBy: number | null;
  reviewedAt: Date | null;
  reviewNote: string | null;
  createdAt: Date;
}

/** Card data as validated from the payment form. It lives only in memory for one request. */
export interface CardPayment {
  cardHolder: string;
  cardNumber: string;
  expiryMonth: number;
  expiryYear: number;
  cvc: string;
}
