import { z } from 'zod';
import type { AdContent, CardPayment } from '../types/ads';
import { blankToUndefined } from './categoryValidators';

const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());

const title = (label: string) =>
  z
    .string(`Ingresa ${label}`)
    .trim()
    .min(2, 'Debe tener al menos 2 caracteres')
    .max(150, 'No puede superar 150 caracteres');

const body = (label: string, min: number) =>
  z
    .string(`Ingresa ${label}`)
    .trim()
    .min(min, `Debe tener al menos ${min} caracteres`)
    .max(5000, 'No puede superar 5000 caracteres');

const email = (missing: string) =>
  z.string(missing).trim().toLowerCase().max(255).pipe(z.email('Ingresa un correo válido'));
const phone = (missing: string) =>
  z.string(missing).trim().regex(/^\+?[\d\s().-]{7,25}$/, 'Ingresa un teléfono válido');
// Only http(s): the value ends up in an href, so javascript: and data: URLs must never pass.
const website = z
  .string()
  .trim()
  .max(500, 'No puede superar 500 caracteres')
  .pipe(z.url({ protocol: /^https?$/, error: 'Ingresa una dirección web válida (http o https)' }));
const price = z.coerce
  .number('El precio debe ser un número')
  .positive('El precio debe ser mayor que 0')
  .max(1_000_000, 'El precio es demasiado alto');

const optionalExtras = {
  website: optional(website),
  contact_email: optional(email('')),
  contact_phone: optional(phone('')),
  price: optional(price),
};

const toContent = (
  type: AdContent['type'],
  data: {
    title: string;
    body: string;
    website?: string | undefined;
    contact_email?: string | undefined;
    contact_phone?: string | undefined;
    price?: number | undefined;
  },
): AdContent => ({
  type,
  title: data.title,
  body: data.body,
  linkUrl: data.website ?? null,
  contactEmail: data.contact_email ?? null,
  contactPhone: data.contact_phone ?? null,
  productPriceUsd: data.price ?? null,
});

const business = z
  .object({
    type: z.literal('business'),
    title: title('el nombre del negocio'),
    body: body('la descripción', 10),
    website: optional(website),
    contact_email: email('Ingresa un correo de contacto'),
    contact_phone: phone('Ingresa un teléfono de contacto'),
  })
  .transform((data): AdContent => toContent('business', data));

const product = z
  .object({
    type: z.literal('product'),
    title: title('el nombre del producto'),
    body: body('la descripción', 10),
    ...optionalExtras,
  })
  .transform((data): AdContent => toContent('product', data));

const advertorial = z
  .object({
    type: z.literal('advertorial'),
    title: title('el título'),
    body: body('el texto', 50),
    ...optionalExtras,
  })
  .transform((data): AdContent => toContent('advertorial', data));

/** One schema per ad type; unknown keys (status, payment_status, advertiser_id, ...) are stripped. */
export const adContentSchema = z.discriminatedUnion('type', [business, product, advertorial], {
  error: 'Selecciona un tipo de anuncio válido',
});

export const AD_FORM_FIELDS = ['type', 'title', 'body', 'website', 'contact_email', 'contact_phone', 'price'];

export const packageIdSchema = z.object({
  package: z.coerce.number('Selecciona un paquete').int('Selecciona un paquete').positive('Selecciona un paquete'),
});

export const adStatusFilterSchema = z.enum(['pending', 'approved', 'rejected']).optional().catch(undefined);

export const rejectSchema = z.object({
  review_note: z
    .string('Indica el motivo del rechazo')
    .trim()
    .min(3, 'Indica el motivo del rechazo')
    .max(1000, 'El motivo no puede superar 1000 caracteres'),
});

export const approveSchema = z.object({
  review_note: optional(z.string().trim().max(1000, 'La nota no puede superar 1000 caracteres')),
});

/**
 * Standard Luhn checksum; catches typos, it does not prove the card exists.
 * Walking from the rightmost digit, every second digit is doubled (subtracting 9 when the
 * result has two digits); the number is valid when the total is a multiple of 10.
 * Example: 4242 4242 4242 4242 is valid, 4242 4242 4242 4241 is not.
 */
export function luhnValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (double) {
      n *= 2;
      if (n > 9) n -= 9; // same as adding the two digits of the product
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}

/** A card is valid through the last day of its expiry month. */
export function isCardExpired(month: number, year: number, now: Date): boolean {
  return year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1);
}

export const PAYMENT_FORM_FIELDS = ['card_holder', 'expiry'];

export function createPaymentFormSchema(now: () => Date) {
  return z
    .object({
      card_holder: z
        .string('Ingresa el titular de la tarjeta')
        .trim()
        .min(2, 'Ingresa el titular de la tarjeta')
        .max(100, 'El titular es demasiado largo'),
      card_number: z
        .string('Ingresa el número de tarjeta')
        .transform((value) => value.replace(/[\s-]/g, ''))
        .pipe(
          z
            .string()
            .regex(/^\d{13,19}$/, 'El número de tarjeta debe tener entre 13 y 19 dígitos')
            .refine(luhnValid, 'El número de tarjeta no es válido'),
        ),
      expiry: z
        .string('Ingresa la fecha de vencimiento')
        .trim()
        .regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'Usa el formato MM/AA'),
      cvc: z
        .string('Ingresa el código de seguridad')
        .trim()
        .regex(/^\d{3,4}$/, 'El código de seguridad debe tener 3 o 4 dígitos'),
    })
    .transform((data, ctx): CardPayment => {
      const [mm, yy] = data.expiry.split('/') as [string, string];
      const expiryMonth = Number(mm);
      const expiryYear = 2000 + Number(yy);
      if (isCardExpired(expiryMonth, expiryYear, now())) {
        ctx.addIssue({ code: 'custom', path: ['expiry'], message: 'La tarjeta está vencida' });
      }
      return { cardHolder: data.card_holder, cardNumber: data.card_number, expiryMonth, expiryYear, cvc: data.cvc };
    });
}

export const paymentFormSchema = createPaymentFormSchema(() => new Date());
