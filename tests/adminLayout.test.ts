import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Express } from 'express';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAdService } from '../src/services/adService';
import { createNewsService } from '../src/services/newsService';
import { adContent, card, createAdvertiser, packageIdByName } from './helpers/ads';
import { adminId, categoryIdBySlug, newsInput } from './helpers/fixtures';
import { type Agent, loginAsAdmin } from './helpers/session';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

// ejs ships no type declarations and adding one is not worth a dependency: type the one call this file needs.
const ejs = createRequire(__filename)('ejs') as { renderFile(file: string, data: Record<string, unknown>): Promise<string> };
const SRC = path.resolve(__dirname, '..', 'src');
const VIEWS = path.join(SRC, 'views');
const CSS = readFileSync(path.join(SRC, 'public', 'css', 'theme.css'), 'utf8');

let pool: Pool;
let app: Express;
let admin: Agent;
const ids = { premiumNews: 0, freeNews: 0, pendingAd: 0, unpaidAd: 0, rejectedAd: 0, category: 0 };

beforeAll(async () => {
  pool = await createTestPool();
  app = buildTestApp(pool);
  admin = await loginAsAdmin(app);
  const author = await adminId(pool);
  const sports = await categoryIdBySlug(pool, 'sports');
  ids.category = sports;
  const news = createNewsService(pool);
  ids.premiumNews = (await news.create(author, newsInput(sports, { title: 'Premium row in the admin table', isPremium: true }))).id;
  ids.freeNews = (await news.create(author, newsInput(sports, { title: 'Free row in the admin table' }))).id;
  const ads = createAdService(pool);
  const owner = await createAdvertiser(pool);
  const basic = await packageIdByName(pool, 'Basic');
  const make = (title: string) => ads.submit(owner, basic, adContent({ title }), null);
  const pending = await make('Admin layout pending ad');
  await ads.pay(owner, pending.id, card());
  ids.pendingAd = pending.id;
  ids.unpaidAd = (await make('Admin layout unpaid ad')).id;
  const rejected = await make('Admin layout rejected ad');
  await ads.reject(author, rejected.id, 'Not suitable');
  ids.rejectedAd = rejected.id;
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

const page = async (url: string): Promise<string> => mainOf((await admin.get(url)).text);

describe('admin navigation and header', () => {
  const cases: [string, string][] = [
    ['/admin', '/admin'],
    ['/admin/news', '/admin/news'],
    ['/admin/news/new', '/admin/news'],
    ['/admin/categories', '/admin/categories'],
    ['/admin/categories/new', '/admin/categories'],
    ['/admin/ads', '/admin/ads'],
  ];

  it.each(cases)('GET %s marks only its own section with aria-current="page"', async (url, active) => {
    const html = await page(url);
    expect(html).toMatch(/<nav class="gn-admin-nav" aria-label="Administración">/);
    expect((html.match(/aria-current="page"/g) ?? []).length).toBe(1);
    expect(html).toMatch(new RegExp(`<a class="gn-admin-link is-active" href="${active}" aria-current="page">`));
    expect(html).not.toContain('nav-pills');
  });

  it('keeps the ad detail inside the Anuncios section', async () => {
    const html = await page(`/admin/ads/${ids.pendingAd}`);
    expect(html).toMatch(/<a class="gn-admin-link is-active" href="\/admin\/ads" aria-current="page">/);
  });

  it.each(['/admin', '/admin/news', '/admin/news/new', '/admin/categories', '/admin/categories/new', '/admin/ads'])(
    'GET %s opens with the compact page header',
    async (url) => {
      const html = await page(url);
      expect(html).toMatch(/<header class="gn-page-header gn-page-header--compact">/);
      expect(html).toContain('Administración');
    },
  );

  it('does not leak a form `action` local into the header as a button', async () => {
    for (const url of ['/admin/news/new', '/admin/categories/new']) expect(await page(url)).not.toContain('gn-admin-action');
  });

  it('renders the shared header with an optional primary action', async () => {
    const file = path.join(VIEWS, 'partials', 'admin-header.ejs');
    const withAction = await ejs.renderFile(file, { heading: 'Noticias', section: 'news', primaryAction: { href: '/admin/news/new', label: 'Nueva noticia' } });
    expect(withAction).toContain('href="/admin/news/new"');
    expect(withAction).toContain('Nueva noticia');
    const without = await ejs.renderFile(file, { heading: 'Panel', section: 'dashboard' });
    expect(without).not.toContain('gn-admin-action');
  });
});

describe('dashboard', () => {
  it('shows one stat block per real count with the original data hooks and actions', async () => {
    const html = await page('/admin');
    expect((html.match(/class="gn-stat-block gn-panel"/g) ?? []).length).toBe(4);
    for (const hook of ['data-count-news', 'data-count-categories', 'data-count-users', 'data-count-ads']) {
      expect(html).toMatch(new RegExp(`class="gn-stat" ${hook}>\\s*\\d+\\s*<`));
    }
    for (const href of ['/admin/news', '/admin/news/new', '/admin/categories', '/admin/categories/new', '/admin/ads?status=pending']) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).not.toMatch(/class="card|gn-card|badge/);
  });

  it('renders a stat block partial with a title bar, a big number and optional actions', async () => {
    const file = path.join(VIEWS, 'partials', 'admin-stat.ejs');
    const html = await ejs.renderFile(file, { label: 'Noticias', value: 7, countAttr: 'data-count-news', actions: [{ href: '/admin/news', label: 'Gestionar noticias' }] });
    expect(html).toContain('class="gn-panel-title"');
    expect(html).toMatch(/class="gn-stat" data-count-news>7</);
    expect(html).toContain('Gestionar noticias');
    const bare = await ejs.renderFile(file, { label: 'Usuarios', value: 3, countAttr: 'data-count-users' });
    expect(bare).not.toContain('gn-stat-actions');
  });
});

describe('news list', () => {
  it('uses a scrollable table, a labelled search toolbar and text tags for the plan', async () => {
    const html = await page('/admin/news');
    expect(html).toMatch(/<div class="table-responsive">/);
    expect(html).toMatch(/<table class="table gn-table/);
    expect(html).toMatch(/<form class="gn-toolbar-search" method="get" action="\/admin\/news" role="search">/);
    expect(html).toContain('aria-label="Buscar noticias"');
    expect(html).toMatch(/class="gn-status gn-status--premium">Premium</);
    expect(html).toMatch(/class="gn-status gn-status--free">Gratis</);
    expect(html).toContain(`action="/admin/news/${ids.premiumNews}/delete"`);
    expect(html).toContain('return confirm(');
    expect(html).not.toMatch(/class="badge|badge-premium|text-bg-/);
  });

  it('shows an empty state without an icon when a search matches nothing', async () => {
    const html = await page('/admin/news?q=zzzz-no-such-headline');
    expect(html).toMatch(/<div class="gn-empty"[^>]*role="status"/);
    expect(html).not.toContain('gn-empty-icon');
    expect(html).not.toContain('<table');
  });
});

describe('categories', () => {
  it('lists categories in a scrollable table with edit and delete actions', async () => {
    const html = await page('/admin/categories');
    expect(html).toMatch(/<div class="table-responsive">/);
    expect(html).toContain(`href="/admin/categories/${ids.category}/edit"`);
    expect(html).toContain(`action="/admin/categories/${ids.category}/delete"`);
    expect(html).toContain('return confirm(');
    expect(html).toContain('href="/admin/categories/new"');
  });

  it('keeps the category form fields labelled and associates their errors', async () => {
    const html = await page('/admin/categories/new');
    expect(html).toMatch(/<form class="gn-form" method="post" action="\/admin\/categories\/new"/);
    for (const field of ['name', 'description']) {
      expect(html).toMatch(new RegExp(`<label for="${field}" class="form-label">`));
      expect(html).toMatch(new RegExp(`id="${field}" name="${field}"`));
    }
    const res = await admin.post('/admin/categories/new').type('form').send({ name: 'A' });
    expect(res.status).toBe(400);
    const failed = mainOf(res.text);
    expect(failed).toMatch(/id="name"[^>]*aria-invalid="true"[^>]*aria-describedby="name-error"/);
    expect(failed).toContain('id="name-error"');
  });
});

describe('news form', () => {
  it('uses labelled gn-form fields, the upload block and the editable map with its original hooks', async () => {
    const html = await page('/admin/news/new');
    expect(html).toMatch(/<form class="gn-form" method="post" action="\/admin\/news\/new" enctype="multipart\/form-data"/);
    for (const field of ['title', 'content', 'category_id', 'keywords', 'cover', 'latitude', 'longitude', 'location_name']) {
      expect(html).toMatch(new RegExp(`<label for="${field}" class="form-label">`));
      expect(html).toMatch(new RegExp(`id="${field}" name="${field}"`));
    }
    expect(html).toMatch(/class="gn-field gn-upload"/);
    expect(html).toMatch(/<div id="news-map" class="gn-map" data-editable="true"/);
    expect(html).toContain('id="news-map-fallback"');
    expect(html).toContain('id="clear-location"');
    expect(html).toMatch(/class="form-check gn-choice"/);
    expect(html).toMatch(/name="is_premium"/);
    expect(html).not.toMatch(/style="|form-switch/);
  });

  it('associates each field error with its control', async () => {
    const res = await admin.post('/admin/news/new').field('title', 'abc').field('content', 'too short').field('category_id', String(ids.category)).field('latitude', '120').field('longitude', '10');
    expect(res.status).toBe(400);
    const html = mainOf(res.text);
    expect(html).toMatch(/class="gn-form-error"[^>]*role="alert"/);
    for (const field of ['title', 'content', 'latitude']) {
      expect(html).toMatch(new RegExp(`id="${field}"[^>]*aria-invalid="true"[^>]*aria-describedby="[^"]*${field}-error`));
      expect(html).toContain(`id="${field}-error"`);
    }
  });

  it('prefills the edit form and keeps the current cover preview', async () => {
    await pool.query("UPDATE news SET image_url = '/uploads/dddddddddddddddddddddddddddddddd.png' WHERE id = $1", [ids.freeNews]);
    const html = await page(`/admin/news/${ids.freeNews}/edit`);
    expect(html).toContain('class="gn-upload-thumb"');
    expect(html).toContain('/uploads/dddddddddddddddddddddddddddddddd.png');
    expect(html).toContain('value="Free row in the admin table"');
  });
});

describe('ads list and detail', () => {
  it('filters by status with a strip that marks the active filter beyond colour', async () => {
    const html = await page('/admin/ads?status=pending');
    expect(html).toMatch(/<div class="gn-categories" role="group" aria-label="Filtrar por estado">/);
    expect(html).toMatch(/class="gn-category is-active"[^>]*aria-current="true"/);
    expect(html).toMatch(/<div class="table-responsive">/);
    expect(html).toMatch(/class="gn-status gn-status--pending"[^>]*data-ad-status="pending"[^>]*>Pendiente de revisión</);
    expect(html).toMatch(/class="gn-status gn-status--paid"[^>]*>Pagado</);
    expect(html).not.toMatch(/gn-chips|text-bg-|class="badge/);
  });

  it('shows an empty state when the filter has no ads', async () => {
    await pool.query("DELETE FROM ad_submissions WHERE status = 'rejected'");
    const html = await page('/admin/ads?status=rejected');
    expect(html).toMatch(/<div class="gn-empty"[^>]*role="status"/);
    expect(html).not.toContain('gn-empty-icon');
    ids.rejectedAd = 0;
  });

  it('keeps approve and reject forms and the labelled rejection note on a pending paid ad', async () => {
    const html = await page(`/admin/ads/${ids.pendingAd}`);
    expect(html).toMatch(/<header class="gn-page-header gn-page-header--compact">/);
    expect(html).toContain(`action="/admin/ads/${ids.pendingAd}/approve"`);
    expect(html).toContain(`action="/admin/ads/${ids.pendingAd}/reject"`);
    expect(html).toMatch(/<label for="review_note" class="form-label">/);
    expect(html).toMatch(/id="review_note" name="review_note"/);
    expect(html).toContain('gn-status-panel');
    expect(html).toMatch(/data-ad-status="pending"[^>]*>Pendiente de revisión</);
    expect(html).not.toMatch(/class="card|style="/);
  });

  it('explains why an unpaid ad cannot be approved and announces action errors', async () => {
    const html = await page(`/admin/ads/${ids.unpaidAd}`);
    expect(html).not.toContain(`/admin/ads/${ids.unpaidAd}/approve`);
    expect(html).toContain('no se puede aprobar hasta que el anunciante pague');
    const failed = mainOf((await admin.post(`/admin/ads/${ids.unpaidAd}/approve`)).text);
    expect(failed).toMatch(/class="gn-form-error"[^>]*role="alert"/);
  });
});

describe('admin views source', () => {
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const files = walk(path.join(VIEWS, 'admin')).filter((f) => f.endsWith('.ejs'));

  it.each(files.map((f) => [path.relative(VIEWS, f), f]))('%s contains no legacy classes, Bootstrap cards or inline styles', (_name, file) => {
    const src = readFileSync(file as string, 'utf8');
    expect(src).not.toMatch(/gn-chips|gn-empty-icon|badge-category|badge-premium|gn-page-head\b|nav-pills|class="card|class="badge|text-bg-|style="|form-switch/);
  });

  it.each(files.filter((f) => !f.endsWith('_nav.ejs')).map((f) => [path.relative(VIEWS, f), f]))('%s opens with the admin header partial', (_name, file) => {
    expect(readFileSync(file as string, 'utf8')).toMatch(/include\('\.\.\/partials\/admin-header'/);
  });
});

describe('theme.css admin section', () => {
  it('has a labelled Admin (R4) section with the new components', () => {
    expect(CSS).toContain('Admin (R4)');
    for (const selector of ['.gn-admin-nav', '.gn-admin-link', '.gn-admin-head', '.gn-stats', '.gn-stat-block', '.gn-stat', '.gn-table', '.gn-toolbar', '.gn-toolbar-search', '.gn-status--premium', '.gn-status--free', '.gn-split', '.gn-location']) {
      expect(CSS.includes(selector), selector).toBe(true);
    }
  });
});
