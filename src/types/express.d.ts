import type { AuthUser } from './auth';

declare global {
  namespace Express {
    interface Request {
      /** Set by `authenticate` when a valid session cookie is present. */
      user?: AuthUser;
      /** Public url of the cover stored by the upload middleware, when a file was sent. */
      coverUrl?: string;
    }
    interface Locals {
      /** Available to every EJS view; null for anonymous visitors. */
      user?: AuthUser | null;
    }
  }
}

export {};
