import { describe, expect, it } from 'vitest';
import { fieldErrors } from '../src/validators/authValidators';
import {
  adContentSchema,
  createPaymentFormSchema,
  isCardExpired,
  luhnValid,
} from '../src/validators/adValidators';

const LONG_BODY = 'An advertorial body that is written long enough to satisfy the fifty character minimum.';

describe('adContentSchema', () => {
  it('accepts a business profile and trims its text', () => {
    const parsed = adContentSchema.safeParse({
      type: 'business',
      title: '  Cafe Central ',
      body: 'Family coffee shop open since 1998.',
      contact_email: 'Hello@Cafe.test',
      contact_phone: '+593 2 555 0100',
      website: 'https://cafe.test',
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({
      type: 'business',
      title: 'Cafe Central',
      body: 'Family coffee shop open since 1998.',
      contactEmail: 'hello@cafe.test',
      contactPhone: '+593 2 555 0100',
      linkUrl: 'https://cafe.test',
      productPriceUsd: null,
    });
  });

  it('requires contact email and phone for a business, but not the website', () => {
    const parsed = adContentSchema.safeParse({ type: 'business', title: 'Cafe', body: 'Family coffee shop open.' });
    expect(parsed.success).toBe(false);
    const errors = fieldErrors(parsed.error!);
    expect(errors.contact_email).toBeDefined();
    expect(errors.contact_phone).toBeDefined();
    expect(errors.website).toBeUndefined();
  });

  it('accepts a product ad with an optional price and rejects a negative one', () => {
    const ok = adContentSchema.safeParse({ type: 'product', title: 'Trail shoes', body: 'Light shoes for the mountain.', price: '59.90' });
    expect(ok.data).toMatchObject({ type: 'product', productPriceUsd: 59.9, contactEmail: null, linkUrl: null });

    const free = adContentSchema.safeParse({ type: 'product', title: 'Trail shoes', body: 'Light shoes for the mountain.' });
    expect(free.data).toMatchObject({ productPriceUsd: null });

    const bad = adContentSchema.safeParse({ type: 'product', title: 'Trail shoes', body: 'Light shoes for the mountain.', price: '-3' });
    expect(fieldErrors(bad.error!).price).toBeDefined();
  });

  it('requires an advertorial body of at least 50 characters', () => {
    const short = adContentSchema.safeParse({ type: 'advertorial', title: 'Our story', body: 'Too short to be an article.' });
    expect(fieldErrors(short.error!).body).toMatch(/50/);

    const ok = adContentSchema.safeParse({ type: 'advertorial', title: 'Our story', body: LONG_BODY });
    expect(ok.success).toBe(true);
  });

  it('rejects an unknown type and non-http websites', () => {
    const unknown = adContentSchema.safeParse({ type: 'banner', title: 'Hello', body: LONG_BODY });
    expect(fieldErrors(unknown.error!).type).toBeDefined();

    const missing = adContentSchema.safeParse({ title: 'Hello', body: LONG_BODY });
    expect(fieldErrors(missing.error!).type).toBeDefined();

    const js = adContentSchema.safeParse({ type: 'advertorial', title: 'Our story', body: LONG_BODY, website: 'javascript:alert(1)' });
    expect(fieldErrors(js.error!).website).toBeDefined();
  });

  it('validates optional contacts when they are provided for non-business types', () => {
    const bad = adContentSchema.safeParse({ type: 'advertorial', title: 'Our story', body: LONG_BODY, contact_email: 'nope' });
    expect(fieldErrors(bad.error!).contact_email).toBeDefined();
  });
});

describe('luhnValid', () => {
  it.each(['4242424242424242', '4000000000000002', '5555555555554444', '378282246310005'])('accepts %s', (n) => {
    expect(luhnValid(n)).toBe(true);
  });
  it.each(['4242424242424241', '1234567812345678', '0000000000000001'])('rejects %s', (n) => {
    expect(luhnValid(n)).toBe(false);
  });
});

describe('isCardExpired', () => {
  const now = new Date(2026, 5, 15); // June 2026
  it('treats the current month as still valid', () => {
    expect(isCardExpired(6, 2026, now)).toBe(false);
  });
  it('treats earlier months and years as expired', () => {
    expect(isCardExpired(5, 2026, now)).toBe(true);
    expect(isCardExpired(12, 2025, now)).toBe(true);
  });
  it('accepts later dates', () => {
    expect(isCardExpired(7, 2026, now)).toBe(false);
    expect(isCardExpired(1, 2030, now)).toBe(false);
  });
});

describe('createPaymentFormSchema', () => {
  const schema = createPaymentFormSchema(() => new Date(2026, 5, 15));
  const valid = { card_holder: 'Ana Perez', card_number: '4242 4242 4242 4242', expiry: '09/28', cvc: '123' };

  it('normalizes the card number to digits and splits the expiry', () => {
    const parsed = schema.safeParse(valid);
    expect(parsed.data).toEqual({
      cardHolder: 'Ana Perez',
      cardNumber: '4242424242424242',
      expiryMonth: 9,
      expiryYear: 2028,
      cvc: '123',
    });
  });

  it('rejects a number that fails the Luhn check', () => {
    const parsed = schema.safeParse({ ...valid, card_number: '4242 4242 4242 4241' });
    expect(fieldErrors(parsed.error!).card_number).toBeDefined();
  });

  it('rejects non-numeric or too short numbers', () => {
    expect(schema.safeParse({ ...valid, card_number: 'abcd' }).success).toBe(false);
    expect(schema.safeParse({ ...valid, card_number: '4242' }).success).toBe(false);
  });

  it('rejects expired cards and malformed expiry values', () => {
    expect(fieldErrors(schema.safeParse({ ...valid, expiry: '05/26' }).error!).expiry).toMatch(/vencid/i);
    expect(schema.safeParse({ ...valid, expiry: '13/28' }).success).toBe(false);
    expect(schema.safeParse({ ...valid, expiry: '0928' }).success).toBe(false);
  });

  it('accepts 3 or 4 digit CVCs only', () => {
    expect(schema.safeParse({ ...valid, cvc: '1234' }).success).toBe(true);
    expect(schema.safeParse({ ...valid, cvc: '12' }).success).toBe(false);
    expect(schema.safeParse({ ...valid, cvc: '12a' }).success).toBe(false);
  });
});
