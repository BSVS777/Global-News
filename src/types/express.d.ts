import type { FlashMessage } from '../middlewares/flash';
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
      /** One-time message set by the previous request; shown by the flash partial. */
      flash?: FlashMessage | null;
      /** Request path, used by the navbar to mark the active link. */
      currentPath?: string;
    }
  }
}

export {};
