import { z } from 'zod';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, type NewsFilters, type NewsInput } from '../types/news';
import { blankToUndefined } from './categoryValidators';

export const MAX_KEYWORDS = 10;
export const MAX_KEYWORD_LENGTH = 30;

/** Route ids: anything that is not a positive integer is a 400, never a database error. */
export const idParamsSchema = z.object({
  id: z.coerce.number('Identificador no válido').int('Identificador no válido').positive('Identificador no válido'),
});

/** "Econ, ECON ,  open   data" -> ["econ", "open data"]: trimmed, lowercase, single spaces, unique. */
function parseKeywords(value: string): string[] {
  const names = value
    .split(',')
    .map((part) => part.trim().replace(/\s+/g, ' ').toLowerCase())
    .filter((part) => part !== '');
  return [...new Set(names)];
}

const keywords = z
  .preprocess((value) => (Array.isArray(value) ? value.join(',') : (value ?? '')), z.string())
  .transform(parseKeywords)
  .pipe(
    z
      .array(z.string().max(MAX_KEYWORD_LENGTH, `Cada palabra clave admite hasta ${MAX_KEYWORD_LENGTH} caracteres`))
      .max(MAX_KEYWORDS, `Máximo ${MAX_KEYWORDS} palabras clave`),
  );

/** HTML checkboxes send "on" when ticked and nothing otherwise. */
const checkbox = z.preprocess(
  (value) => value === 'on' || value === 'true' || value === true || value === '1',
  z.boolean(),
);

const coordinate = (min: number, max: number, label: string) =>
  z.preprocess(
    blankToUndefined,
    z.coerce
      .number(`${label} debe ser un número`)
      .min(min, `${label} debe estar entre ${min} y ${max}`)
      .max(max, `${label} debe estar entre ${min} y ${max}`)
      .optional(),
  );

export const newsFormSchema = z
  .object({
    title: z
      .string('Ingresa el título')
      .trim()
      .min(5, 'El título debe tener al menos 5 caracteres')
      .max(160, 'El título no puede superar 160 caracteres'),
    content: z
      .string('Ingresa el contenido')
      .trim()
      .min(20, 'El contenido debe tener al menos 20 caracteres')
      .max(50000, 'El contenido es demasiado largo'),
    category_id: z.coerce
      .number('Selecciona una categoría')
      .int('Selecciona una categoría')
      .positive('Selecciona una categoría'),
    keywords,
    is_premium: checkbox,
    latitude: coordinate(-90, 90, 'La latitud'),
    longitude: coordinate(-180, 180, 'La longitud'),
    location_name: z.preprocess(
      blankToUndefined,
      z.string().trim().max(150, 'El lugar no puede superar 150 caracteres').optional(),
    ),
  })
  .superRefine((data, ctx) => {
    if (data.latitude !== undefined && data.longitude === undefined) {
      ctx.addIssue({ code: 'custom', path: ['longitude'], message: 'Indica también la longitud' });
    }
    if (data.longitude !== undefined && data.latitude === undefined) {
      ctx.addIssue({ code: 'custom', path: ['latitude'], message: 'Indica también la latitud' });
    }
  })
  .transform(
    (data): NewsInput => ({
      title: data.title,
      content: data.content,
      categoryId: data.category_id,
      keywords: data.keywords,
      isPremium: data.is_premium,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      locationName: data.location_name ?? null,
    }),
  );

const positiveInt = z.coerce.number().int().positive();

/** Lenient on purpose: a mistyped query string falls back to defaults instead of breaking the page. */
export const newsQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional().catch(undefined),
    category: positiveInt.optional().catch(undefined),
    page: positiveInt.catch(1),
    pageSize: positiveInt.max(MAX_PAGE_SIZE).catch(DEFAULT_PAGE_SIZE),
  })
  .transform((data): NewsFilters => {
    const filters: NewsFilters = { page: data.page, pageSize: data.pageSize };
    if (data.q) filters.q = data.q;
    if (data.category !== undefined) filters.categoryId = data.category;
    return filters;
  });
