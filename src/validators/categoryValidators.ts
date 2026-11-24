import { z } from 'zod';
import type { CategoryInput } from '../types/news';

/** Form inputs arrive as strings; a blank field means "not provided". */
export const blankToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

export const categorySchema = z
  .object({
    name: z
      .string('Ingresa el nombre')
      .trim()
      .min(2, 'El nombre debe tener al menos 2 caracteres')
      .max(60, 'El nombre no puede superar 60 caracteres'),
    description: z.preprocess(
      blankToUndefined,
      z.string().trim().max(255, 'La descripción no puede superar 255 caracteres').optional(),
    ),
  })
  .transform((data): CategoryInput => ({ name: data.name, description: data.description ?? null }));
