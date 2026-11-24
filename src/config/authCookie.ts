import type { CookieOptions } from 'express';
import type { AuthConfig } from '../types/auth';

export const TOKEN_COOKIE = 'token';

/**
 * httpOnly keeps the JWT away from page scripts; SameSite=Lax withholds it from
 * cross-site POSTs, which is the project's accepted CSRF mitigation (no CSRF tokens).
 */
export function authCookieOptions(nodeEnv: AuthConfig['nodeEnv']): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: nodeEnv === 'production', path: '/' };
}
