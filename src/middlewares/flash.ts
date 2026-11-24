import type { RequestHandler, Response } from 'express';

export const FLASH_COOKIE = 'flash';

export type FlashType = 'success' | 'danger';

export interface FlashMessage {
  type: FlashType;
  message: string;
}

const cookieOptions = { httpOnly: true, sameSite: 'lax', path: '/' } as const;

/** Stores a one-time message in a short-lived cookie, read by the next page that renders. */
export function setFlash(res: Response, type: FlashType, message: string): void {
  res.cookie(FLASH_COOKIE, JSON.stringify({ type, message }), { ...cookieOptions, maxAge: 60_000 });
}

function parseFlash(raw: unknown): FlashMessage | null {
  if (typeof raw !== 'string') return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { type, message } = value as { type?: unknown; message?: unknown };
    if ((type !== 'success' && type !== 'danger') || typeof message !== 'string') return null;
    return { type, message: message.slice(0, 300) };
  } catch {
    return null;
  }
}

/**
 * Exposes the pending flash message as `res.locals.flash` and clears the cookie,
 * so each message is shown exactly once. The cookie content is treated as untrusted:
 * it is validated here and always HTML-escaped by the views.
 */
export const flashMiddleware: RequestHandler = (req, res, next) => {
  res.locals.flash = null;
  if (FLASH_COOKIE in (req.cookies ?? {})) {
    res.locals.flash = parseFlash(req.cookies[FLASH_COOKIE]);
    res.clearCookie(FLASH_COOKIE, cookieOptions);
  }
  next();
};
