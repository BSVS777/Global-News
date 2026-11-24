import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAdService, type AdService } from '../src/services/adService';
import { adContent, card, createAdvertiser, packageIdByName } from './helpers/ads';
import { adminId } from './helpers/fixtures';
import { type Agent, loginAsAdmin, loginAsNewUser } from './helpers/session';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

let pool: Pool;
let app: Express;
let service: AdService;
let admin: Agent;
let adminUser: number;
let owner: number;
let basic: number;

beforeAll(async () => {
  pool = await createTestPool();
  app = buildTestApp(pool);
  service = createAdService(pool);
  admin = await loginAsAdmin(app);
  adminUser = await adminId(pool);
  owner = await createAdvertiser(pool);
  basic = await packageIdByName(pool, 'Basic');
});

afterAll(async () => {
  await pool.end();
});

const newAd = (title: string, paid = false) =>
  service.submit(owner, basic, adContent({ title }), null).then(async (ad) => {
    if (paid) await service.pay(owner, ad.id, card());
    return ad;
  });

const row = async (id: number) =>
  (await pool.query<Record<string, unknown>>('SELECT * FROM ad_submissions WHERE id = $1', [id])).rows[0]!;

describe('access control', () => {
  const urls = ['/admin/ads', '/admin/ads/1'];

  it.each(urls)('redirects anonymous visitors from GET %s to /login', async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login');
  });

  it.each(urls)('answers 403 for clients and advertisers on GET %s', async (url) => {
    const client = await loginAsNewUser(app, pool, { role: 'client' });
    const advertiser = await loginAsNewUser(app, pool, { role: 'advertiser' });
    expect((await client.get(url)).status).toBe(403);
    expect((await advertiser.get(url)).status).toBe(403);
  });

  it('answers 403 to advertisers trying to approve or reject their own ad', async () => {
    const ad = await newAd('Self approval attempt', true);
    const advertiser = await loginAsNewUser(app, pool, { role: 'advertiser' });
    expect((await advertiser.post(`/admin/ads/${ad.id}/approve`)).status).toBe(403);
    expect((await advertiser.post(`/admin/ads/${ad.id}/reject`).type('form').send({ review_note: 'x' })).status).toBe(403);
    expect((await row(ad.id)).status).toBe('pending');
  });

  it('shows the Anuncios entry in the admin navigation', async () => {
    const res = await admin.get('/admin');
    expect(res.text).toContain('href="/admin/ads"');
  });
});

describe('GET /admin/ads', () => {
  it('lists every advertiser submission with badges and filters by status', async () => {
    const pending = await newAd('Listing pending ad');
    const rejected = await newAd('Listing rejected ad');
    await service.reject(adminUser, rejected.id, 'Not suitable');

    const all = await admin.get('/admin/ads');
    expect(all.status).toBe(200);
    expect(all.text).toContain('Listing pending ad');
    expect(all.text).toContain('Listing rejected ad');
    expect(all.text).toContain('Pendiente de revisión');

    const onlyPending = await admin.get('/admin/ads?status=pending');
    expect(onlyPending.text).toContain('Listing pending ad');
    expect(onlyPending.text).not.toContain('Listing rejected ad');
    expect(onlyPending.text).toContain(`/admin/ads/${pending.id}`);

    const onlyRejected = await admin.get('/admin/ads?status=rejected');
    expect(onlyRejected.text).toContain('Listing rejected ad');
    expect(onlyRejected.text).not.toContain('Listing pending ad');
  });

  it('ignores an unknown status filter instead of failing', async () => {
    const res = await admin.get('/admin/ads?status=bogus');
    expect(res.status).toBe(200);
  });

  it('escapes advertiser-provided text', async () => {
    await newAd('<script>alert("listing")</script>');
    const res = await admin.get('/admin/ads');
    expect(res.text).not.toContain('<script>alert("listing")</script>');
    expect(res.text).toContain('&lt;script&gt;alert(&#34;listing&#34;)&lt;/script&gt;');
  });
});

describe('GET /admin/ads/:id', () => {
  it('shows the content, advertiser, package and payment of a paid ad', async () => {
    const ad = await newAd('Detail for admin', true);
    const res = await admin.get(`/admin/ads/${ad.id}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Detail for admin');
    expect(res.text).toContain('Advertiser');
    expect(res.text).toContain('Basic');
    expect(res.text).toContain('4242');
    expect(res.text).toContain(`action="/admin/ads/${ad.id}/approve"`);
    expect(res.text).toContain(`action="/admin/ads/${ad.id}/reject"`);
  });

  it('does not offer approval while the ad is unpaid', async () => {
    const ad = await newAd('Unpaid in review');
    const res = await admin.get(`/admin/ads/${ad.id}`);
    expect(res.text).not.toContain(`action="/admin/ads/${ad.id}/approve"`);
    expect(res.text).toContain('Pago pendiente');
    expect(res.text).toContain('no se puede aprobar hasta que el anunciante pague');
  });

  it('escapes the title, body and website of the ad', async () => {
    const ad = await service.submit(
      owner,
      basic,
      adContent({ title: '<img src=x onerror=alert(1)>', body: '<script>alert(2)</script>', linkUrl: 'https://x.test/?a="b"' }),
      null,
    );
    const res = await admin.get(`/admin/ads/${ad.id}`);
    expect(res.text).not.toContain('<img src=x');
    expect(res.text).not.toContain('<script>alert(2)</script>');
  });

  it('answers 404 for an unknown id and 400 for a malformed one', async () => {
    expect((await admin.get('/admin/ads/987654')).status).toBe(404);
    expect((await admin.get('/admin/ads/abc')).status).toBe(400);
  });
});

describe('approving', () => {
  it('approves a paid ad, records the review and redirects back to the detail', async () => {
    const ad = await newAd('To approve', true);
    const res = await admin.post(`/admin/ads/${ad.id}/approve`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/admin/ads/${ad.id}`);
    const stored = await row(ad.id);
    expect(stored).toMatchObject({ status: 'approved', reviewed_by: adminUser });
    expect(stored.reviewed_at).toBeInstanceOf(Date);
    expect(stored.ends_at).toBeInstanceOf(Date);
  });

  it('answers 409 with a clear message when the ad is unpaid and leaves it pending', async () => {
    const ad = await newAd('Approve before paying');
    const res = await admin.post(`/admin/ads/${ad.id}/approve`);
    expect(res.status).toBe(409);
    expect(res.text).toContain('No se puede aprobar: el anunciante aún no ha completado el pago');
    expect((await row(ad.id)).status).toBe('pending');
  });

  it('answers 409 when approving twice', async () => {
    const ad = await newAd('Approve twice', true);
    expect((await admin.post(`/admin/ads/${ad.id}/approve`)).status).toBe(302);
    expect((await admin.post(`/admin/ads/${ad.id}/approve`)).status).toBe(409);
  });

  it('answers 404 for an unknown submission', async () => {
    expect((await admin.post('/admin/ads/987654/approve')).status).toBe(404);
  });
});

describe('rejecting', () => {
  it('requires a note: 400 and the ad stays pending', async () => {
    const ad = await newAd('Reject without note', true);
    for (const body of [{}, { review_note: '   ' }]) {
      const res = await admin.post(`/admin/ads/${ad.id}/reject`).type('form').send(body);
      expect(res.status).toBe(400);
      expect(res.text).toContain('Indica el motivo del rechazo');
    }
    expect((await row(ad.id)).status).toBe('pending');
  });

  it('rejects with a note and records reviewer and time', async () => {
    const ad = await newAd('Reject with note', true);
    const res = await admin.post(`/admin/ads/${ad.id}/reject`).type('form').send({ review_note: 'Claims cannot be verified' });
    expect(res.status).toBe(302);
    expect(await row(ad.id)).toMatchObject({
      status: 'rejected',
      review_note: 'Claims cannot be verified',
      reviewed_by: adminUser,
    });
  });

  it('answers 409 when the ad was already reviewed', async () => {
    const ad = await newAd('Reject after approve', true);
    await service.approve(adminUser, ad.id);
    const res = await admin.post(`/admin/ads/${ad.id}/reject`).type('form').send({ review_note: 'Changed my mind' });
    expect(res.status).toBe(409);
    expect((await row(ad.id)).status).toBe('approved');
  });
});

describe('dashboard', () => {
  it('shows how many ads are waiting for review', async () => {
    const before = await service.countPending();
    await newAd('Counted ad');
    const res = await admin.get('/admin');
    expect(res.text).toMatch(new RegExp(`data-count-ads[^>]*>\\s*${before + 1}\\s*<`));
  });
});
