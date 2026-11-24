import type { CardPayment } from '../types/ads';

/*
 * SIMULATED PAYMENTS. This project never talks to a real payment processor and
 * never charges anybody. `PaymentGateway` is the seam a real provider (Stripe,
 * PayPal, ...) would implement; `createMockPaymentGateway` is the only
 * implementation shipped, and tests may inject their own to force outcomes.
 *
 * The gateway sees the full card for the duration of one call only. Callers
 * must persist `last4` from the result and nothing else, and must never log
 * the request.
 */

export interface ChargeRequest extends CardPayment {
  /** Always taken from the ad package on the server, never from client input. */
  amountUsd: number;
}

export type ChargeResult = { ok: true; last4: string } | { ok: false; reason: 'declined' };

export interface PaymentGateway {
  charge(request: ChargeRequest): Promise<ChargeResult>;
}

/** Test card that the mock always declines (mirrors the well-known processor test number). */
export const DECLINED_TEST_CARD = '4000000000000002';

/** Approves every card except `DECLINED_TEST_CARD`. */
export function createMockPaymentGateway(): PaymentGateway {
  return {
    async charge(request) {
      if (request.cardNumber === DECLINED_TEST_CARD) return { ok: false, reason: 'declined' };
      return { ok: true, last4: request.cardNumber.slice(-4) };
    },
  };
}
