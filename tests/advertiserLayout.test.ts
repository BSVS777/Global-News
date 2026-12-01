import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAdService } from '../src/services/adService';
import { CVC, packageIdByName } from './helpers/ads';
import { adminId } from './helpers/fixtures';
import { type Agent, loginAsNewUser } from './helpers/session';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

// ejs ships no type declarations and adding one is not worth a dependency: type the one call this file needs.
const ejs = createRequire(__filename)('ejs') as { renderFile(file: string, data: Record<string, unknown>): Promise<string> };
const VIEWS = path.resolve(__dirname, '..', 'src', 'views');
const CSS = readFileSync(path.resolve(__dirname, '..', 'src', 'public', 'css', 'theme.css'), 'utf8');
const readView = (name: string): string => readFileSync(path.join(VIEWS, name), 'utf8');

let pool: Pool;
let app: Express;
let advertiser: Agent;
let basic: number;
const ids = { pending: 0, rejected: 0 };

const business = (overrides: Record<string, string> = {}): Record<string, string> => ({
  type: 'business',
  package_id: String(basic),
  title: 'Cafe Central',
  body: 'Family coffee shop open since 1998.',
  contact_email: 'hello@cafe.test',
  contact_phone: '+593 2 555 0100',
  ...overrides,
});

async function postAd(agent: Agent, values: Record<string, string>) {
  let req = agent.post('/ads/new');
  for (const [key, value] of Object.entries(values)) req = req.field(key, value);
  return req;
}

async function createAd(values = business()): Promise<number> {
  const res = await postAd(advertiser, values);
  const match = /^\/ads\/(\d+)\/pay$/.exec(res.headers.location ?? '');
  if (!match) throw new Error(`Unexpected response ${res.status} ${res.headers.location}`);
  return Number(match[1]);
}

beforeAll(async () => {
  pool = await createTestPool();
  app = buildTestApp(pool);
  advertiser = await loginAsNewUser(app, pool, { role: 'advertiser' });
  basic = await packageIdByName(pool, 'Basic');
  ids.pending = await createAd(business({ title: 'Pending cafe' }));
  ids.rejected = await createAd(business({ title: 'Rejected cafe' }));
  const service = createAdService(pool);
  await service.reject(await adminId(pool), ids.rejected, 'Please add a real photo');
});

afterAll(async () => {
  await pool.end();
});

/** The `<main>` block, so assertions cannot match the masthead or footer. */
function mainOf(html: string): string {
  const match = /<main[\s\S]*?<\/main>/.exec(html);
  if (!match) throw new Error('No <main> in the response');
  return match[0];
}

describe('partials/ad-badges', () => {
  const render = (status: string, paymentStatus: string, statusLabel: string, paymentLabel: string) =>
    ejs.renderFile(path.join(VIEWS, 'partials', 'ad-badges.ejs'), {
      ad: { status, paymentStatus, statusLabel, paymentLabel, statusBadge: 'text-bg-warning', paymentBadge: 'text-bg-secondary' },
    });

  it.each([
    ['pending', 'unpaid', 'Pendiente de revisión', 'Pago pendiente'],
    ['approved', 'paid', 'Aprobado', 'Pagado'],
    ['rejected', 'unpaid', 'Rechazado', 'Pago pendiente'],
  ])('shows %s/%s as text labels inside rectangular status tags, never as a Bootstrap badge', async (status, payment, statusLabel, paymentLabel) => {
    const html = await render(status, payment, statusLabel, paymentLabel);
    expect(html).toMatch(new RegExp(`class="gn-status gn-status--${status}"[^>]*data-ad-status="${status}"[^>]*>${statusLabel}<`));
    expect(html).toMatch(new RegExp(`class="gn-status gn-status--${payment}"[^>]*data-ad-payment="${payment}"[^>]*>${paymentLabel}<`));
    expect(html).not.toContain('text-bg-');
    expect(html).not.toContain('class="badge');
  });
});

describe('partials/empty-state', () => {
  it('renders a status block with a heading, a message and an optional action, without an icon', async () => {
    const html = await ejs.renderFile(path.join(VIEWS, 'partials', 'empty-state.ejs'), {
      heading: 'Nada por aquí',
      message: 'Sin elementos.',
      action: { href: '/somewhere', label: 'Ir' },
    });
    expect(html).toMatch(/<div class="gn-empty"[^>]*role="status"/);
    expect(html).toContain('Nada por aquí');
    expect(html).toContain('href="/somewhere"');
    expect(html).not.toContain('gn-empty-icon');
    const without = await ejs.renderFile(path.join(VIEWS, 'partials', 'empty-state.ejs'), { heading: 'H', message: 'M' });
    expect(without).not.toContain('<a ');
  });
});

describe('partials/page-header compact variant', () => {
  it('adds the compact modifier only when requested, leaving the default markup untouched', async () => {
    const file = path.join(VIEWS, 'partials', 'page-header.ejs');
    const plain = await ejs.renderFile(file, { eyebrow: 'E', heading: 'H' });
    expect(plain).toMatch(/<header class="gn-page-header">/);
    const compact = await ejs.renderFile(file, { eyebrow: 'E', heading: 'H', compact: true });
    expect(compact).toMatch(/<header class="gn-page-header gn-page-header--compact">/);
  });
});

describe('GET /ads/packages', () => {
  it('opens with the page header and lists the real packages as plan blocks with display prices', async () => {
    const html = mainOf((await request(app).get('/ads/packages')).text);
    expect(html).toMatch(/<header class="gn-page-header">/);
    expect(html).toContain('Anúnciate en GlobalNews');
    expect((html.match(/data-ad-package/g) ?? []).length).toBe(3);
    expect((html.match(/class="gn-plan /g) ?? []).length).toBe(3);
    expect(html).toContain('class="gn-price"');
    for (const price of ['19.99', '69.99']) expect(html).toContain(price);
    expect(html).toContain('Los pagos son simulados');
    expect(html).not.toMatch(/class="card|gn-card-hover|shadow-sm/);
  });

  it('keeps the advertiser call to action pointing at the form', async () => {
    const html = (await advertiser.get('/ads/packages')).text;
    expect(html).toContain(`href="/ads/new?package=${basic}"`);
    expect(html).toContain('Elegir este paquete');
  });
});

describe('GET /ads/new', () => {
  it('uses the page header, a gn-form with visible labels for every field, and keeps the upload contract', async () => {
    const html = mainOf((await advertiser.get(`/ads/new?package=${basic}`)).text);
    expect(html).toMatch(/<header class="gn-page-header">/);
    expect(html).toMatch(/<form class="gn-form" method="post" action="\/ads\/new" enctype="multipart\/form-data"/);
    expect(html).toContain(`name="package_id" value="${basic}"`);
    for (const field of ['type', 'title', 'body', 'contact_email', 'contact_phone', 'website', 'price', 'cover']) {
      expect(html).toMatch(new RegExp(`<label for="${field}" class="form-label">`));
      expect(html).toMatch(new RegExp(`id="${field}" name="${field}"`));
    }
    expect(html).toContain('type="file"');
    expect(html).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(html).toMatch(/class="gn-field gn-upload"/);
    expect(html).toContain('data-ad-for="product"');
    expect(html).toContain("document.getElementById('type')");
    expect(html).not.toMatch(/style="/);
  });

  it('shows a rejection note with its reason when editing a rejected ad', async () => {
    const html = mainOf((await advertiser.get(`/ads/${ids.rejected}/edit`)).text);
    expect(html).toContain('Este anuncio fue rechazado');
    expect(html).toContain('Please add a real photo');
    expect(html).toMatch(/<form class="gn-form" method="post" action="\/ads\/\d+\/edit" enctype="multipart\/form-data"/);
  });

  it('associates each field error with its control and announces the form-level error', async () => {
    const res = await postAd(advertiser, business({ title: '', contact_email: 'not-an-email' }));
    expect(res.status).toBe(400);
    const html = mainOf(res.text);
    expect(html).toMatch(/class="gn-form-error"[^>]*role="alert"/);
    expect(html).toContain('Revisa los campos marcados');
    for (const field of ['title', 'contact_email']) {
      expect(html).toMatch(new RegExp(`id="${field}"[^>]*aria-invalid="true"[^>]*aria-describedby="[^"]*${field}-error`));
      expect(html).toMatch(new RegExp(`id="${field}-error"`));
    }
    expect(html).not.toMatch(/id="body"[^>]*aria-invalid/);
  });
});

describe('GET /ads/:id/pay', () => {
  it('keeps the simulated payment notice, shows an amount summary and a labelled card form', async () => {
    const html = mainOf((await advertiser.get(`/ads/${ids.pending}/pay`)).text);
    expect(html).toMatch(/<header class="gn-page-header">/);
    expect(html).toContain('Pago simulado — no se realiza ningún cobro real');
    expect(html).toContain('role="note"');
    expect(html).toContain('class="gn-pay-summary');
    expect(html).toContain('19.99');
    expect(html).toMatch(/<form class="gn-form" method="post" action="\/ads\/\d+\/pay"/);
    for (const field of ['card_holder', 'card_number', 'expiry', 'cvc']) {
      expect(html).toMatch(new RegExp(`<label for="${field}" class="form-label">`));
      expect(html).toMatch(new RegExp(`id="${field}" name="${field}"`));
    }
    expect(html).toContain('autocomplete="cc-number"');
    expect(html).toContain('autocomplete="off"');
  });

  it('associates card field errors and announces the decline inside the form', async () => {
    const invalid = await advertiser.post(`/ads/${ids.pending}/pay`).type('form').send({ card_holder: '', card_number: '12', expiry: '1', cvc: '1' });
    expect(invalid.status).toBe(400);
    const html = mainOf(invalid.text);
    for (const field of ['card_holder', 'card_number', 'expiry', 'cvc']) {
      expect(html).toMatch(new RegExp(`id="${field}"[^>]*aria-invalid="true"[^>]*aria-describedby="${field}-error"`));
      expect(html).toMatch(new RegExp(`id="${field}-error"`));
    }
    const declined = await advertiser
      .post(`/ads/${ids.pending}/pay`)
      .type('form')
      .send({ card_holder: 'Ana Perez', card_number: '4000000000000002', expiry: '12/99', cvc: CVC });
    expect(mainOf(declined.text)).toMatch(/class="gn-form-error"[^>]*role="alert"/);
    expect(declined.text).toContain('La tarjeta fue rechazada');
  });
});

describe('GET /ads/mine', () => {
  it('lists the ads in a scrollable, stackable table with text status labels', async () => {
    const html = mainOf((await advertiser.get('/ads/mine')).text);
    expect(html).toMatch(/<header class="gn-page-header">/);
    expect(html).toMatch(/<div class="table-responsive">/);
    expect(html).toContain('gn-table--stack');
    expect(html).toMatch(/<td data-label="Estado">/);
    expect(html).toMatch(/class="gn-status gn-status--pending"[^>]*data-ad-status="pending"[^>]*>Pendiente de revisión</);
    expect(html).toMatch(/class="gn-status gn-status--rejected"[^>]*data-ad-status="rejected"[^>]*>Rechazado</);
    expect(html).toMatch(/class="gn-status gn-status--unpaid"[^>]*>Pago pendiente</);
    expect(html).not.toContain('text-bg-');
    expect(html).toContain('href="/ads/packages"');
  });

  it('shows an empty state without an emoji icon for an advertiser with no ads', async () => {
    const fresh = await loginAsNewUser(app, pool, { role: 'advertiser' });
    const html = mainOf((await fresh.get('/ads/mine')).text);
    expect(html).toMatch(/<div class="gn-empty"[^>]*role="status"/);
    expect(html).toContain('Aún no has enviado anuncios');
    expect(html).not.toContain('gn-empty-icon');
    expect(html).not.toContain('&#128226;');
  });
});

describe('GET /ads/:id', () => {
  it('shows a status panel with text labels, the package and the owner actions', async () => {
    const html = mainOf((await advertiser.get(`/ads/${ids.pending}`)).text);
    expect(html).toMatch(/<header class="gn-page-header gn-page-header--compact">/);
    expect(html).toContain('gn-status-panel');
    expect(html).toMatch(/data-ad-status="pending"[^>]*>Pendiente de revisión</);
    expect(html).toContain(`href="/ads/${ids.pending}/pay"`);
    expect(html).toContain('Volver a mis anuncios');
    expect(html).not.toMatch(/style="|class="card/);
  });

  it('shows the rejection reason inside the status panel', async () => {
    const html = mainOf((await advertiser.get(`/ads/${ids.rejected}`)).text);
    expect(html).toContain('Motivo del rechazo');
    expect(html).toContain('Please add a real photo');
    expect(html).toContain('Corregir y reenviar');
  });
});

describe('advertiser views source', () => {
  const views = ['ads/packages.ejs', 'ads/form.ejs', 'ads/pay.ejs', 'ads/mine.ejs', 'ads/detail.ejs'];

  it.each(views)('%s contains no legacy classes or inline styles', (view) => {
    const src = readView(view);
    expect(src).not.toMatch(/gn-chips|gn-empty-icon|badge-category|badge-premium|gn-page-head\b|gn-card-hover|class="card|shadow-sm|text-bg-|style="/);
  });

  it.each(views)('%s opens with the shared page header partial', (view) => {
    expect(readView(view)).toContain("include('../partials/page-header'");
  });
});

describe('theme.css advertiser section', () => {
  it('has a labelled Advertiser (R4) section with the new components', () => {
    expect(CSS).toContain('Advertiser (R4)');
    for (const selector of ['.gn-status', '.gn-status--pending', '.gn-status--approved', '.gn-status--rejected', '.gn-status--paid', '.gn-status--unpaid', '.gn-upload', '.gn-pay-summary', '.gn-status-panel', '.gn-table--stack', '.gn-page-header--compact', '.gn-price']) {
      expect(CSS.includes(selector), selector).toBe(true);
    }
  });
});
