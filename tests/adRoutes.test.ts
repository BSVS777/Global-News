import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAdService } from '../src/services/adService';
import { createMockPaymentGateway, type ChargeRequest } from '../src/services/paymentGateway';
import { CARD_DECLINED, CARD_OK, CVC, packageIdByName } from './helpers/ads';
import { adminId } from './helpers/fixtures';
import { GIF_BYTES, PNG_1X1 } from './helpers/images';
import { type Agent, loginAsNewUser } from './helpers/session';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

let pool: Pool;
let uploadsDir: string;
let app: Express;
let advertiser: Agent;
let otherAdvertiser: Agent;
let client: Agent;
let basic: number; // 19.99 USD
let pro: number; // 69.99 USD
const charges: ChargeRequest[] = [];

beforeAll(async () => {
  uploadsDir = await mkdtemp(path.join(os.tmpdir(), 'globalnews-ads-'));
  pool = await createTestPool();
  const inner = createMockPaymentGateway();
  app = buildTestApp(pool, {
    uploadsDir,
    paymentGateway: {
      charge: (req) => {
        charges.push(req);
        return inner.charge(req);
      },
    },
  });
  advertiser = await loginAsNewUser(app, pool, { role: 'advertiser' });
  otherAdvertiser = await loginAsNewUser(app, pool, { role: 'advertiser' });
  client = await loginAsNewUser(app, pool, { role: 'client' });
  basic = await packageIdByName(pool, 'Basic');
  pro = await packageIdByName(pool, 'Pro');
});

afterAll(async () => {
  await pool.end();
  await rm(uploadsDir, { recursive: true, force: true });
});

const LONG_BODY = 'An advertorial body that is written long enough to satisfy the fifty character minimum.';

const business = (overrides: Record<string, string> = {}): Record<string, string> => ({
  type: 'business',
  package_id: String(basic),
  title: 'Cafe Central',
  body: 'Family coffee shop open since 1998.',
  contact_email: 'hello@cafe.test',
  contact_phone: '+593 2 555 0100',
  website: 'https://cafe.test',
  ...overrides,
});

function postAd(agent: Agent, values: Record<string, string>, file?: { data: Buffer; name: string; type: string }) {
  let req = agent.post('/ads/new');
  for (const [key, value] of Object.entries(values)) req = req.field(key, value);
  if (file) req = req.attach('cover', file.data, { filename: file.name, contentType: file.type });
  return req;
}

/** Submits a valid ad and returns its id (taken from the redirect to the payment page). */
async function createAd(agent: Agent = advertiser, values = business()): Promise<number> {
  const res = await postAd(agent, values);
  expect(res.status).toBe(302);
  const match = /^\/ads\/(\d+)\/pay$/.exec(res.headers.location ?? '');
  if (!match) throw new Error(`Unexpected redirect ${res.headers.location}`);
  return Number(match[1]);
}

const row = async (id: number) =>
  (await pool.query<Record<string, unknown>>('SELECT * FROM ad_submissions WHERE id = $1', [id])).rows[0]!;
const countAds = async (): Promise<number> =>
  Number(((await pool.query('SELECT COUNT(*) AS c FROM ad_submissions')).rows[0] as { c: number }).c);

const cardForm = (overrides: Record<string, string> = {}): Record<string, string> => ({
  card_holder: 'Ana Perez',
  card_number: CARD_OK,
  expiry: '12/99',
  cvc: CVC,
  ...overrides,
});

describe('GET /ads/packages', () => {
  it('lists the packages for anonymous visitors with a login call to action', async () => {
    const res = await request(app).get('/ads/packages');
    expect(res.status).toBe(200);
    for (const text of ['Basic', 'Plus', 'Pro', '19.99', '69.99', '7 días', '30 días']) expect(res.text).toContain(text);
    expect(res.text).toContain('href="/login"');
    expect(res.text).not.toContain('/ads/new?package=');
  });

  it('links advertisers straight to the submission form of each package', async () => {
    const res = await advertiser.get('/ads/packages');
    expect(res.status).toBe(200);
    expect(res.text).toContain(`/ads/new?package=${basic}`);
    expect(res.text).toContain(`/ads/new?package=${pro}`);
  });
});

describe('access control', () => {
  const gets = ['/ads/new?package=1', '/ads/mine', '/ads/1', '/ads/1/pay', '/ads/1/edit'];

  it.each(gets)('redirects anonymous visitors from GET %s to /login', async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login');
  });

  it.each(gets)('answers 403 for client users on GET %s', async (url) => {
    expect((await client.get(url)).status).toBe(403);
  });

  it('answers 403 before parsing an upload from a client', async () => {
    const before = await countAds();
    const res = await postAd(client, business());
    expect(res.status).toBe(403);
    expect(await countAds()).toBe(before);
  });

  it('blocks advertisers from the admin review area', async () => {
    expect((await advertiser.get('/admin/ads')).status).toBe(403);
  });
});

describe('POST /ads/new', () => {
  it('shows the form with the chosen package', async () => {
    const res = await advertiser.get(`/ads/new?package=${pro}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Pro');
    expect(res.text).toContain(`name="package_id" value="${pro}"`);
    for (const name of ['title', 'body', 'contact_email', 'contact_phone', 'website', 'price', 'cover']) {
      expect(res.text).toContain(`name="${name}"`);
    }
  });

  it('sends advertisers without a package back to the package list and rejects unknown ones', async () => {
    const missing = await advertiser.get('/ads/new');
    expect(missing.status).toBe(302);
    expect(missing.headers.location).toBe('/ads/packages');
    expect((await advertiser.get('/ads/new?package=99999')).status).toBe(400);
  });

  it('stores a business profile as pending and unpaid, then redirects to payment', async () => {
    const id = await createAd();
    expect(await row(id)).toMatchObject({
      type: 'business',
      title: 'Cafe Central',
      status: 'pending',
      payment_status: 'unpaid',
      contact_email: 'hello@cafe.test',
      link_url: 'https://cafe.test',
    });
  });

  it('stores a product ad with its price', async () => {
    const id = await createAd(
      advertiser,
      { type: 'product', package_id: String(pro), title: 'Trail shoes', body: 'Light shoes for the mountain.', price: '59.90' },
    );
    expect(await row(id)).toMatchObject({ type: 'product', package_id: pro });
    expect(Number((await row(id)).product_price_usd)).toBe(59.9);
  });

  it('stores an advertorial', async () => {
    const id = await createAd(advertiser, { type: 'advertorial', package_id: String(basic), title: 'Our story', body: LONG_BODY });
    expect(await row(id)).toMatchObject({ type: 'advertorial', description: LONG_BODY });
  });

  it.each([
    ['a business without contact data', () => business({ contact_email: '', contact_phone: '' }), 'contact_email'],
    ['a product with a negative price', () => ({ type: 'product', package_id: String(basic), title: 'Shoes', body: 'Light shoes for the mountain.', price: '-1' }), 'price'],
    ['an advertorial shorter than 50 characters', () => ({ type: 'advertorial', package_id: String(basic), title: 'Our story', body: 'Too short.' }), 'body'],
    ['an unknown type', () => business({ type: 'banner' }), 'type'],
    ['a javascript: website', () => business({ website: 'javascript:alert(1)' }), 'website'],
  ])('answers 400 and creates nothing for %s', async (_label, buildValues, field) => {
    const before = await countAds();
    const res = await postAd(advertiser, buildValues());
    expect(res.status).toBe(400);
    expect(res.text).toContain('Revisa los campos marcados');
    expect(res.text).toContain(`id="${field}"`);
    expect(await countAds()).toBe(before);
  });

  it('answers 400 for an unknown package', async () => {
    const res = await postAd(advertiser, business({ package_id: '99999' }));
    expect(res.status).toBe(400);
  });

  it('ignores attempts to set status, payment or ownership', async () => {
    const id = await createAd(
      advertiser,
      business({ status: 'approved', payment_status: 'paid', card_last4: '9999', amount_usd: '0', advertiser_id: '1', reviewed_by: '1' }),
    );
    expect(await row(id)).toMatchObject({ status: 'pending', payment_status: 'unpaid', card_last4: null, amount_usd: null, reviewed_by: null });
    expect((await row(id)).advertiser_id).not.toBe(1);
  });

  it('stores a valid image and rejects a fake one without creating the ad', async () => {
    const res = await postAd(advertiser, business(), { data: PNG_1X1, name: 'a.png', type: 'image/png' });
    expect(res.status).toBe(302);
    const id = Number(/\/ads\/(\d+)\/pay/.exec(res.headers.location ?? '')![1]);
    const stored = (await row(id)).image_url as string;
    expect(stored).toMatch(/^\/uploads\/[a-f0-9]{32}\.png$/);

    const before = await countAds();
    const filesBefore = (await readdir(uploadsDir)).length;
    const bad = await postAd(advertiser, business(), { data: GIF_BYTES, name: 'a.png', type: 'image/png' });
    expect(bad.status).toBe(400);
    expect(await countAds()).toBe(before);
    expect((await readdir(uploadsDir)).length).toBe(filesBefore);
  });

  it('removes the stored image when validation fails afterwards', async () => {
    const filesBefore = (await readdir(uploadsDir)).length;
    const res = await postAd(advertiser, business({ title: '' }), { data: PNG_1X1, name: 'a.png', type: 'image/png' });
    expect(res.status).toBe(400);
    expect((await readdir(uploadsDir)).length).toBe(filesBefore);
  });
});

describe('GET /ads/mine and /ads/:id', () => {
  it('lists only my submissions with status and payment badges', async () => {
    const mine = await createAd(advertiser, business({ title: 'Listed shop' }));
    await createAd(otherAdvertiser, business({ title: 'Secret competitor' }));
    const res = await advertiser.get('/ads/mine');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Listed shop');
    expect(res.text).toContain(`/ads/${mine}`);
    expect(res.text).toContain('Pendiente de revisión');
    expect(res.text).toContain('Pago pendiente');
    expect(res.text).not.toContain('Secret competitor');
  });

  it('shows the owner the detail with the review note of a rejected ad', async () => {
    const id = await createAd(advertiser, business({ title: 'Detail shop' }));
    await createAdService(pool).reject(await adminId(pool), id, 'Please add a real photo');
    const res = await advertiser.get(`/ads/${id}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Detail shop');
    expect(res.text).toContain('Rechazado');
    expect(res.text).toContain('Please add a real photo');
  });

  it('answers 404 to another advertiser and 400 to a malformed id', async () => {
    const id = await createAd(advertiser);
    expect((await otherAdvertiser.get(`/ads/${id}`)).status).toBe(404);
    expect((await otherAdvertiser.get(`/ads/${id}/edit`)).status).toBe(404);
    expect((await otherAdvertiser.get(`/ads/${id}/pay`)).status).toBe(404);
    expect((await advertiser.get('/ads/abc')).status).toBe(400);
    expect((await advertiser.get('/ads/987654')).status).toBe(404);
  });
});

describe('editing', () => {
  it('prefills the form and saves changes while pending', async () => {
    const id = await createAd(advertiser, business({ title: 'Before edit' }));
    const form = await advertiser.get(`/ads/${id}/edit`);
    expect(form.status).toBe(200);
    expect(form.text).toContain('Before edit');

    const res = await advertiser
      .post(`/ads/${id}/edit`)
      .field('type', 'business')
      .field('title', 'After edit')
      .field('body', 'Family coffee shop, now with a terrace.')
      .field('contact_email', 'hello@cafe.test')
      .field('contact_phone', '+593 2 555 0100');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/ads/${id}`);
    expect(await row(id)).toMatchObject({ title: 'After edit', status: 'pending' });
  });

  it('answers 400 and keeps the ad unchanged when the edit is invalid', async () => {
    const id = await createAd(advertiser, business({ title: 'Stays the same' }));
    const res = await advertiser.post(`/ads/${id}/edit`).field('type', 'business').field('title', 'x').field('body', 'y');
    expect(res.status).toBe(400);
    expect((await row(id)).title).toBe('Stays the same');
  });

  it('answers 409 for approved ads, on the form and on submit', async () => {
    const id = await createAd(advertiser, business({ title: 'Locked ad' }));
    await advertiser.post(`/ads/${id}/pay`).type('form').send(cardForm());
    await createAdService(pool).approve(await adminId(pool), id);

    expect((await advertiser.get(`/ads/${id}/edit`)).status).toBe(409);
    const res = await advertiser.post(`/ads/${id}/edit`).field('type', 'business').field('title', 'Sneaky edit').field('body', 'Sneaky body text.').field('contact_email', 'a@b.co').field('contact_phone', '5550100');
    expect(res.status).toBe(409);
    expect((await row(id)).title).toBe('Locked ad');
  });

  it('puts a rejected ad back to pending when it is resubmitted', async () => {
    const id = await createAd(advertiser, business({ title: 'Needs work' }));
    await createAdService(pool).reject(await adminId(pool), id, 'Add detail');
    const res = await advertiser
      .post(`/ads/${id}/edit`)
      .field('type', 'business')
      .field('title', 'Reworked')
      .field('body', 'Family coffee shop open since 1998.')
      .field('contact_email', 'hello@cafe.test')
      .field('contact_phone', '+593 2 555 0100');
    expect(res.status).toBe(302);
    expect(await row(id)).toMatchObject({ status: 'pending', review_note: null, reviewed_by: null });
  });
});

describe('simulated payment', () => {
  const pay = (agent: Agent, id: number, values: Record<string, string>) =>
    agent.post(`/ads/${id}/pay`).type('form').send(values);

  it('shows the price and states clearly that the payment is simulated', async () => {
    const id = await createAd(advertiser, business({ package_id: String(pro) }));
    const res = await advertiser.get(`/ads/${id}/pay`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Pago simulado — no se realiza ningún cobro real');
    expect(res.text).toContain('69.99');
    for (const name of ['card_holder', 'card_number', 'expiry', 'cvc']) expect(res.text).toContain(`name="${name}"`);
  });

  it('pays with an approved card: stores only last4 and the package price, ignoring a tampered amount', async () => {
    const id = await createAd(advertiser, business({ package_id: String(pro) }));
    const before = charges.length;
    const res = await pay(advertiser, id, { ...cardForm(), amount_usd: '0.01', amount: '0.01', card_last4: '0000' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/ads/${id}`);

    expect(charges).toHaveLength(before + 1);
    expect(charges.at(-1)!.amountUsd).toBe(69.99);
    const stored = await row(id);
    expect(stored).toMatchObject({ payment_status: 'paid', card_last4: '4242', status: 'pending' });
    expect(Number(stored.amount_usd)).toBe(69.99);
    expect(stored.paid_at).toBeInstanceOf(Date);

    const detail = await advertiser.get(`/ads/${id}`);
    expect(detail.text).toContain('Pagado');
    expect(detail.text).toContain('4242');
  });

  it('never keeps the full card number or CVC in the database or in any response body', async () => {
    const id = await createAd(advertiser);
    const bodies = [
      (await pay(advertiser, id, cardForm({ card_number: '4242424242424241' }))).text, // Luhn failure re-renders the form
      (await pay(advertiser, id, cardForm({ cvc: '12' }))).text,
      (await pay(advertiser, id, cardForm({ card_number: CARD_DECLINED }))).text,
    ];
    const ok = await pay(advertiser, id, cardForm());
    bodies.push(ok.text, (await advertiser.get(`/ads/${id}`)).text, (await advertiser.get('/ads/mine')).text);

    const dump = JSON.stringify((await pool.query('SELECT * FROM ad_submissions')).rows);
    for (const secret of [CARD_OK, CARD_DECLINED, '4242424242424241', CVC]) {
      expect(dump).not.toContain(secret);
      for (const body of bodies) expect(body).not.toContain(secret);
    }
    // Headers (flash cookie) must not carry it either.
    expect(JSON.stringify(ok.headers)).not.toContain(CARD_OK);
  });

  it.each([
    ['fails the Luhn check', { card_number: '4242 4242 4242 4241' }, 'card_number'],
    ['is expired', { expiry: '01/20' }, 'expiry'],
    ['has a malformed expiry', { expiry: '2030' }, 'expiry'],
    ['has a short CVC', { cvc: '12' }, 'cvc'],
    ['has no holder', { card_holder: '' }, 'card_holder'],
  ])('answers 400 and stays unpaid when the card %s', async (_label, override, field) => {
    const id = await createAd(advertiser);
    const before = charges.length;
    const res = await pay(advertiser, id, cardForm(override));
    expect(res.status).toBe(400);
    expect(res.text).toContain(`id="${field}"`);
    expect(charges).toHaveLength(before);
    expect(await row(id)).toMatchObject({ payment_status: 'unpaid', card_last4: null, amount_usd: null });
  });

  it('keeps the ad unpaid with a clear message when the card is declined', async () => {
    const id = await createAd(advertiser);
    const res = await pay(advertiser, id, cardForm({ card_number: CARD_DECLINED }));
    expect(res.status).toBe(402);
    expect(res.text).toContain('La tarjeta fue rechazada');
    expect(res.text).toContain('No se realizó ningún cobro');
    expect(await row(id)).toMatchObject({ payment_status: 'unpaid', card_last4: null, amount_usd: null, paid_at: null });
  });

  it('answers 409 when paying twice, and 404 for someone else ad', async () => {
    const id = await createAd(advertiser);
    expect((await pay(advertiser, id, cardForm())).status).toBe(302);
    const before = charges.length;
    expect((await pay(advertiser, id, cardForm())).status).toBe(409);
    expect((await advertiser.get(`/ads/${id}/pay`)).status).toBe(409);
    expect(charges).toHaveLength(before);
    expect((await pay(otherAdvertiser, id, cardForm())).status).toBe(404);
  });
});
