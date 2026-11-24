import type { RequestHandler } from 'express';
import { authCookieOptions, TOKEN_COOKIE } from '../config/authCookie';
import { ForbiddenError, UnauthorizedError } from '../errors/AppError';
import type { AuthService } from '../services/authService';
import type { AuthConfig, RoleName } from '../types/auth';
import { asyncHandler } from './asyncHandler';

/**
 * Resolves the session cookie into `req.user` / `res.locals.user`.
 * It never rejects the request: public pages must render for anonymous visitors,
 * so an invalid cookie is simply cleared and treated as "not logged in".
 */
export function authenticate(authService: AuthService, nodeEnv: AuthConfig['nodeEnv']): RequestHandler {
  return asyncHandler(async (req, res, next) => {
    res.locals.user = null;
    const token: unknown = req.cookies?.[TOKEN_COOKIE];
    if (typeof token !== 'string' || token === '') {
      next();
      return;
    }

    const userId = authService.verifyToken(token);
    const user = userId === null ? null : await authService.findUser(userId);
    if (user) {
      req.user = user;
      res.locals.user = user;
    } else {
      res.clearCookie(TOKEN_COOKIE, authCookieOptions(nodeEnv));
    }
    next();
  });
}

const isApiRequest = (originalUrl: string): boolean => originalUrl.startsWith('/api');

/** 401 JSON for API clients (via the central handler), redirect to the login page for browsers. */
export const requireAuth: RequestHandler = (req, res, next) => {
  if (req.user) {
    next();
    return;
  }
  if (isApiRequest(req.originalUrl)) {
    next(new UnauthorizedError('Debes iniciar sesión'));
    return;
  }
  res.redirect('/login');
};

/** Requires a logged-in user whose role is one of `roles`; otherwise 401/redirect or 403. */
export function requireRole(...roles: RoleName[]): RequestHandler {
  return (req, res, next) => {
    if (!req.user) {
      requireAuth(req, res, next);
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ForbiddenError('No tienes permiso para acceder a este recurso'));
      return;
    }
    next();
  };
}
