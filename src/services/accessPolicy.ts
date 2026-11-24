import type { AuthUser } from '../types/auth';

/**
 * Premium news are reserved for paying plans; admins can always read them.
 * This is the single place that decides premium access, used by the detail page and by the
 * list views (which hide the excerpt). Callers map `false` to: redirect to /login for
 * anonymous visitors, 403 "premium required" for signed-in users on the free plan.
 */
export function canReadPremium(user: AuthUser | null | undefined): boolean {
  return Boolean(user && (user.role === 'admin' || user.plan !== 'free'));
}
