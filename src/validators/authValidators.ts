import { z } from 'zod';
import { ASSIGNABLE_ROLES } from '../types/auth';

const email = z.string().trim().toLowerCase().pipe(z.email('Ingresa un correo válido'));

/**
 * Unknown keys (role_id, isAdmin, ...) are stripped by z.object, and `role`
 * is limited to the self-service roles, so privilege cannot be mass-assigned.
 */
export const registerSchema = z.object({
  name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(100, 'El nombre es demasiado largo'),
  email,
  password: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres')
    .max(72, 'La contraseña no puede superar 72 caracteres') // bcrypt ignores bytes past 72
    .regex(/[A-Za-z]/, 'La contraseña debe incluir al menos una letra')
    .regex(/\d/, 'La contraseña debe incluir al menos un número'),
  role: z.enum(ASSIGNABLE_ROLES, 'Selecciona un tipo de cuenta válido'),
  plan_id: z.coerce.number('Selecciona un plan').int('Selecciona un plan').positive('Selecciona un plan'),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Ingresa tu contraseña'),
});

export type RegisterBody = z.infer<typeof registerSchema>;
export type LoginBody = z.infer<typeof loginSchema>;

/** First message per field, ready to render next to the matching input. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.');
    if (!(key in result)) result[key] = issue.message;
  }
  return result;
}
