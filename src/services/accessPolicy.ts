import type { AuthUser } from '../types/auth';

/** Premium news are reserved for paying plans; admins can always read them. */
export function canReadPremium(user: AuthUser | null | undefined): boolean {
  return Boolean(user && (user.role === 'admin' || user.plan !== 'free'));
}
