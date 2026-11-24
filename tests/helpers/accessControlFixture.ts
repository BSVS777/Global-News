import type { Express } from 'express';
import { requireAuth, requireRole } from '../../src/middlewares/auth';

/** Test-only routes proving the access-control middlewares; never mounted by the real app. */
export function mountAccessControlFixture(app: Express): void {
  app.get('/api/_t/whoami', (_req, res) => {
    res.json({ name: (res.locals.user as { name: string } | null)?.name ?? null });
  });
  app.get('/api/_t/private', requireAuth, (req, res) => {
    res.json({ user: req.user?.email });
  });
  app.get('/api/_t/admin-only', requireRole('admin'), (_req, res) => {
    res.json({ ok: true });
  });
  app.get('/api/_t/staff', requireRole('admin', 'advertiser'), (_req, res) => {
    res.json({ ok: true });
  });
  app.get('/_t/admin-only', requireRole('admin'), (_req, res) => {
    res.send('admin page');
  });
}
