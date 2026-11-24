import bcrypt from 'bcryptjs';
import type { Pool } from 'pg';
import type { AdContent, CardPayment } from '../../src/types/ads';

/** Test card numbers understood by the mock gateway. */
export const CARD_OK = '4242424242424242';
export const CARD_DECLINED = '4000000000000002';
export const CVC = '737';

let counter = 0;

export async function createAdvertiser(pool: Pool): Promise<number> {
  counter += 1;
  const res = await pool.query<{ id: number }>(
    `INSERT INTO users (name, email, password_hash, role_id, plan_id)
     VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = 'advertiser'), (SELECT id FROM plans WHERE name = 'free'))
     RETURNING id`,
    [`Advertiser ${counter}`, `svc-adv-${counter}@example.com`, await bcrypt.hash('Secret123', 4)],
  );
  return res.rows[0]!.id;
}

export async function packageIdByName(pool: Pool, name: string): Promise<number> {
  const res = await pool.query<{ id: number }>('SELECT id FROM ad_packages WHERE name = $1', [name]);
  return res.rows[0]!.id;
}

export function adContent(overrides: Partial<AdContent> = {}): AdContent {
  return {
    type: 'product',
    title: 'Trail running shoes',
    body: 'Light shoes designed for long mountain routes.',
    linkUrl: null,
    contactEmail: null,
    contactPhone: null,
    productPriceUsd: null,
    ...overrides,
  };
}

export function card(overrides: Partial<CardPayment> = {}): CardPayment {
  return { cardHolder: 'Ana Perez', cardNumber: CARD_OK, expiryMonth: 12, expiryYear: 2099, cvc: CVC, ...overrides };
}
