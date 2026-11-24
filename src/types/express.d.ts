import type { AuthUser } from './auth';

declare global {
  namespace Express {
    interface Request {
      /** Set by `authenticate` when a valid session cookie is present. */
      user?: AuthUser;
    }
    interface Locals {
      /** Available to every EJS view; null for anonymous visitors. */
      user?: AuthUser | null;
    }
  }
}

export {};
