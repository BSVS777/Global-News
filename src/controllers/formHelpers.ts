import { AppError } from '../errors/AppError';

export type FormValues = Record<string, string>;

/** Only the listed text fields are echoed back to a form, so unexpected or sensitive input is never re-rendered. */
export function pickValues(body: unknown, keys: string[]): FormValues {
  const source = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const values: FormValues = {};
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string') values[key] = value;
  }
  return values;
}

/** 400 (bad reference) and 409 (duplicate) are user-fixable, so they are shown on the form instead of the error page. */
export function isFormError(err: unknown): err is AppError {
  return err instanceof AppError && (err.status === 400 || err.status === 409);
}
