import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createNewsService, type NewsService } from '../src/services/newsService';
import { adminId, categoryIdBySlug, newsInput } from './helpers/fixtures';
import { JPEG_BYTES, PNG_1X1 } from './helpers/images';
import { type Agent, loginAsAdmin, loginAsNewUser } from './helpers/session';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

let pool: Pool;
let uploadsDir: string;
let news: NewsService;
let admin: Agent;
let author: number;
let culture: number;
let sports: number;

const app = () => buildTestApp(pool, { uploadsDir });

beforeAll(async () => {
  // One folder for the whole file: the admin agent is bound to a single app instance.
  uploadsDir = await mkdtemp(path.join(os.tmpdir(), 'globalnews-admin-'));
  pool = await createTestPool();
  news = createNewsService(pool);
  author = await adminId(pool);
  culture = await categoryIdBySlug(pool, 'culture');
  sports = await categoryIdBySlug(pool, 'sports');
  admin = await loginAsAdmin(app());
});

afterAll(async () => {
  await pool.end();
  await rm(uploadsDir, { recursive: true, force: true });
});

afterEach(async () => {
  for (const file of await readdir(uploadsDir)) await rm(path.join(uploadsDir, file), { force: true });
});

const fields = (overrides: Record<string, string> = {}): Record<string, string> => ({
  title: 'Headline created by the admin',
  content: 'Body text created by the admin, long enough to pass validation.',
  category_id: String(culture),
  keywords: 'Economy, Markets',
  ...overrides,
});

function submit(agent: Agent, url: string, values: Record<string, string>, file?: { data: Buffer; name: string; type: string }) {
  let req = agent.post(url);
  for (const [key, value] of Object.entries(values)) req = req.field(key, value);
  if (file) req = req.attach('cover', file.data, { filename: file.name, contentType: file.type });
  return req;
}

const png = { data: PNG_1X1, name: 'cover.png', type: 'image/png' };
const countNews = async (): Promise<number> =>
  Number(((await pool.query('SELECT COUNT(*) AS c FROM news')).rows[0] as { c: number }).c);
const files = () => readdir(uploadsDir);

describe('access control', () => {
  const adminGets = ['/admin', '/admin/news', '/admin/news/new', '/admin/news/1/edit', '/admin/categories', '/admin/categories/new'];

  it.each(adminGets)('redirects anonymous visitors from GET %s to the login page', async (url) => {
    const res = await request(app()).get(url);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login');
  });

  it.each(adminGets)('answers 403 for client users on GET %s', async (url) => {
    const client = await loginAsNewUser(app(), pool, { role: 'client' });
    expect((await client.get(url)).status).toBe(403);
  });

  it('answers 403 for advertisers too', async () => {
    const advertiser = await loginAsNewUser(app(), pool, { role: 'advertiser' });
    expect((await advertiser.get('/admin')).status).toBe(403);
  });

  it('does not let anonymous or client users create, update or delete news', async () => {
    const before = await countNews();
    const client = await loginAsNewUser(app(), pool, { role: 'client' });
    const target = await news.create(author, newsInput(culture, { title: 'Protected headline' }));

    expect((await submit(request.agent(app()), '/admin/news/new', fields())).status).toBe(302);
    expect((await submit(client, '/admin/news/new', fields())).status).toBe(403);
    expect((await submit(client, `/admin/news/${target.id}/edit`, fields({ title: 'Hacked headline' }))).status).toBe(403);
    expect((await client.post(`/admin/news/${target.id}/delete`)).status).toBe(403);
    expect((await request(app()).post(`/admin/news/${target.id}/delete`)).status).toBe(302);

    expect(await countNews()).toBe(before + 1);
    expect((await news.get(target.id)).title).toBe('Protected headline');
  });
});

describe('dashboard and list', () => {
  it('shows counts and links to the management pages', async () => {
    const res = await admin.get('/admin');
    expect(res.status).toBe(200);
    expect(res.text).toContain('href="/admin/news"');
    expect(res.text).toContain('href="/admin/categories"');
    expect(res.text).toContain('data-count-news');
    expect(res.text).toContain('data-count-categories');
  });

  it('lists news in a table with edit and delete actions', async () => {
    const created = await news.create(author, newsInput(sports, { title: 'Listed in the admin table' }));
    const res = await admin.get('/admin/news');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Listed in the admin table');
    expect(res.text).toContain(`href="/admin/news/${created.id}/edit"`);
    expect(res.text).toContain(`action="/admin/news/${created.id}/delete"`);
    expect(res.text).toContain('href="/admin/news/new"');
  });
});

describe('create', () => {
  it('renders an empty form with categories, upload, map and coordinate inputs', async () => {
    const res = await admin.get('/admin/news/new');
    expect(res.status).toBe(200);
    expect(res.text).toContain('enctype="multipart/form-data"');
    expect(res.text).toContain('name="cover"');
    expect(res.text).toContain('name="latitude"');
    expect(res.text).toContain('name="longitude"');
    expect(res.text).toContain('name="location_name"');
    expect(res.text).toContain('id="news-map"');
    expect(res.text).toContain('data-editable="true"');
    expect(res.text).toContain(`value="${culture}"`);
  });

  it('creates the news as the signed-in admin, normalizing keywords, and shows a flash once', async () => {
    const res = await submit(admin, '/admin/news/new', fields({ is_premium: 'on', latitude: '40.4168', longitude: '-3.7038', location_name: 'Madrid' }));
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/news');

    const list = await admin.get('/admin/news');
    expect(list.text).toContain('Noticia creada');
    expect(list.text).toContain('Headline created by the admin');
    expect((await admin.get('/admin/news')).text).not.toContain('Noticia creada');

    const page = await news.list({ q: 'Headline created by the admin', page: 1, pageSize: 5 });
    const created = await news.get(page.items[0]!.id);
    expect(created).toMatchObject({ authorId: author, isPremium: true, latitude: 40.4168, longitude: -3.7038, locationName: 'Madrid', keywords: ['economy', 'markets'] });
  });

  it('stores an uploaded cover and links it to the news', async () => {
    const res = await submit(admin, '/admin/news/new', fields({ title: 'Headline with a cover image' }), png);
    expect(res.status).toBe(302);
    const [row] = (await pool.query<{ image_url: string }>("SELECT image_url FROM news WHERE title = 'Headline with a cover image'")).rows;
    expect(row?.image_url).toMatch(/^\/uploads\/[a-f0-9]{32}\.png$/);
    expect(await files()).toEqual([path.basename(row!.image_url)]);
  });

  it.each([
    ['a short title', { title: 'abc' }, 'al menos 5 caracteres'],
    ['short content', { content: 'too short' }, 'al menos 20 caracteres'],
    ['an out-of-range latitude', { latitude: '120', longitude: '10' }, 'entre -90 y 90'],
    ['an out-of-range longitude', { latitude: '10', longitude: '300' }, 'entre -180 y 180'],
    ['latitude without longitude', { latitude: '10' }, 'Indica también la longitud'],
    ['longitude without latitude', { longitude: '10' }, 'Indica también la latitud'],
    ['a non-numeric category', { category_id: 'abc' }, 'Selecciona una categoría'],
    ['too many keywords', { keywords: Array.from({ length: 11 }, (_, i) => `k${i}`).join(',') }, 'Máximo 10'],
  ])('rejects %s with a 400 and keeps the typed values', async (_label, override, message) => {
    const before = await countNews();
    const res = await submit(admin, '/admin/news/new', fields({ location_name: 'Typed place', ...override }));
    expect(res.status).toBe(400);
    expect(res.text).toContain(message);
    expect(res.text).toContain('Typed place');
    expect(await countNews()).toBe(before);
  });

  it('rejects a category that does not exist with a 400', async () => {
    const before = await countNews();
    const res = await submit(admin, '/admin/news/new', fields({ category_id: '99999' }));
    expect(res.status).toBe(400);
    expect(res.text).toContain('categoría');
    expect(await countNews()).toBe(before);
  });

  it('discards an uploaded cover when validation fails', async () => {
    const res = await submit(admin, '/admin/news/new', fields({ title: 'abc' }), png);
    expect(res.status).toBe(400);
    expect(await files()).toEqual([]);
  });

  it('answers 400 for an invalid cover file and does not create the news', async () => {
    const before = await countNews();
    const res = await submit(admin, '/admin/news/new', fields(), { data: Buffer.from('<html></html>'), name: 'evil.png', type: 'image/png' });
    expect(res.status).toBe(400);
    expect(await countNews()).toBe(before);
    expect(await files()).toEqual([]);
  });
});

describe('edit and update', () => {
  it('prefills the form from the stored news', async () => {
    const created = await news.create(author, newsInput(sports, { title: 'Prefilled headline', keywords: ['alpha', 'beta'], isPremium: true, latitude: 10.5, longitude: 20.25, locationName: 'Somewhere' }), '/uploads/cccccccccccccccccccccccccccccccc.png');
    const res = await admin.get(`/admin/news/${created.id}/edit`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('value="Prefilled headline"');
    expect(res.text).toContain('value="alpha, beta"');
    expect(res.text).toMatch(/name="is_premium"[^>]*checked/);
    expect(res.text).toContain('data-lat="10.5"');
    expect(res.text).toContain('value="Somewhere"');
    expect(res.text).toContain('/uploads/cccccccccccccccccccccccccccccccc.png');
  });

  it('answers 404 for unknown news and 400 for malformed ids', async () => {
    expect((await admin.get('/admin/news/99999/edit')).status).toBe(404);
    expect((await admin.get('/admin/news/abc/edit')).status).toBe(400);
    expect((await submit(admin, '/admin/news/99999/edit', fields())).status).toBe(404);
  });

  it('updates fields and replaces the keyword set', async () => {
    const created = await news.create(author, newsInput(culture, { title: 'Original headline', keywords: ['alpha', 'beta'] }));
    const res = await submit(admin, `/admin/news/${created.id}/edit`, fields({ title: 'Updated headline text', category_id: String(sports), keywords: 'Beta, GAMMA' }));
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/news');
    expect((await admin.get('/admin/news')).text).toContain('Noticia actualizada');
    expect(await news.get(created.id)).toMatchObject({ title: 'Updated headline text', categoryId: sports, keywords: ['beta', 'gamma'], isPremium: false });
  });

  it('keeps the cover when none is uploaded and deletes the old file when it is replaced', async () => {
    const first = await submit(admin, '/admin/news/new', fields({ title: 'Cover replacement story' }), png);
    expect(first.status).toBe(302);
    const created = (await pool.query<{ id: number; image_url: string }>("SELECT id, image_url FROM news WHERE title = 'Cover replacement story'")).rows[0]!;
    const oldFile = path.join(uploadsDir, path.basename(created.image_url));
    expect(existsSync(oldFile)).toBe(true);

    await submit(admin, `/admin/news/${created.id}/edit`, fields({ title: 'Cover replacement story' }));
    expect((await news.get(created.id)).imageUrl).toBe(created.image_url);
    expect(existsSync(oldFile)).toBe(true);

    await submit(admin, `/admin/news/${created.id}/edit`, fields({ title: 'Cover replacement story' }), { data: JPEG_BYTES, name: 'new.jpg', type: 'image/jpeg' });
    const updated = await news.get(created.id);
    expect(updated.imageUrl).toMatch(/\.jpg$/);
    expect(updated.imageUrl).not.toBe(created.image_url);
    expect(existsSync(oldFile)).toBe(false);
    expect(await files()).toEqual([path.basename(updated.imageUrl!)]);
  });

  it('rejects invalid data with a 400, leaving the news and its files untouched', async () => {
    const created = await news.create(author, newsInput(culture, { title: 'Stable headline' }));
    const res = await submit(admin, `/admin/news/${created.id}/edit`, fields({ title: 'abc' }), png);
    expect(res.status).toBe(400);
    expect((await news.get(created.id)).title).toBe('Stable headline');
    expect(await files()).toEqual([]);
  });
});

describe('delete', () => {
  it('removes the news, its keyword links and its cover file', async () => {
    await submit(admin, '/admin/news/new', fields({ title: 'Story to delete soon' }), png);
    const created = (await pool.query<{ id: number; image_url: string }>("SELECT id, image_url FROM news WHERE title = 'Story to delete soon'")).rows[0]!;
    expect(await files()).toHaveLength(1);

    const res = await admin.post(`/admin/news/${created.id}/delete`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/news');
    expect((await admin.get('/admin/news')).text).toContain('Noticia eliminada');
    await expect(news.get(created.id)).rejects.toMatchObject({ status: 404 });
    expect(await files()).toEqual([]);
  });

  it('answers 404 for unknown news, 400 for malformed ids, and has no GET delete route', async () => {
    expect((await admin.post('/admin/news/99999/delete')).status).toBe(404);
    expect((await admin.post('/admin/news/abc/delete')).status).toBe(400);
    expect((await admin.get('/admin/news/1/delete')).status).toBe(404);
  });
});
