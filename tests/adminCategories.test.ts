import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCategoryService, type CategoryService } from '../src/services/categoryService';
import { createNewsService } from '../src/services/newsService';
import { adminId, categoryIdBySlug, newsInput } from './helpers/fixtures';
import { type Agent, loginAsAdmin } from './helpers/session';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

let pool: Pool;
let admin: Agent;
let categories: CategoryService;

beforeAll(async () => {
  pool = await createTestPool();
  categories = createCategoryService(pool);
  admin = await loginAsAdmin(buildTestApp(pool));
});

afterAll(async () => {
  await pool.end();
});

const form = (agent: Agent, url: string, body: Record<string, string>) => agent.post(url).type('form').send(body);

describe('category list', () => {
  it('shows every category with its news count and actions', async () => {
    const res = await admin.get('/admin/categories');
    expect(res.status).toBe(200);
    const world = await categoryIdBySlug(pool, 'world');
    expect(res.text).toContain('World');
    expect(res.text).toContain(`href="/admin/categories/${world}/edit"`);
    expect(res.text).toContain(`action="/admin/categories/${world}/delete"`);
    expect(res.text).toContain('href="/admin/categories/new"');
  });
});

describe('create', () => {
  it('renders the form', async () => {
    const res = await admin.get('/admin/categories/new');
    expect(res.status).toBe(200);
    expect(res.text).toContain('name="name"');
    expect(res.text).toContain('name="description"');
  });

  it('creates a category and flashes a confirmation once', async () => {
    const res = await form(admin, '/admin/categories/new', { name: 'Ciencia', description: 'Descubrimientos' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/categories');
    const list = await admin.get('/admin/categories');
    expect(list.text).toContain('Categoría creada');
    expect(list.text).toContain('Ciencia');
    expect((await admin.get('/admin/categories')).text).not.toContain('Categoría creada');
  });

  it('answers 409 for a duplicate name and keeps the typed value', async () => {
    const res = await form(admin, '/admin/categories/new', { name: 'sports', description: 'again' });
    expect(res.status).toBe(409);
    expect(res.text).toContain('Ya existe una categoría');
    expect(res.text).toContain('again');
  });

  it('answers 400 for an invalid name', async () => {
    const res = await form(admin, '/admin/categories/new', { name: 'A' });
    expect(res.status).toBe(400);
    expect(res.text).toContain('al menos 2 caracteres');
  });
});

describe('edit and update', () => {
  it('prefills and updates a category', async () => {
    const id = await categoryIdBySlug(pool, 'culture');
    const page = await admin.get(`/admin/categories/${id}/edit`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('value="Culture"');

    const res = await form(admin, `/admin/categories/${id}/edit`, { name: 'Arte y Cultura', description: '' });
    expect(res.status).toBe(302);
    expect((await admin.get('/admin/categories')).text).toContain('Categoría actualizada');
    expect(await categories.get(id)).toMatchObject({ name: 'Arte y Cultura', slug: 'arte-y-cultura', description: null });
  });

  it('answers 409 when renaming onto another category and 400 for invalid data', async () => {
    const id = await categoryIdBySlug(pool, 'economy');
    expect((await form(admin, `/admin/categories/${id}/edit`, { name: 'Technology' })).status).toBe(409);
    expect((await form(admin, `/admin/categories/${id}/edit`, { name: 'x' })).status).toBe(400);
  });

  it('answers 404 for unknown categories and 400 for malformed ids', async () => {
    expect((await admin.get('/admin/categories/99999/edit')).status).toBe(404);
    expect((await form(admin, '/admin/categories/99999/edit', { name: 'Whatever' })).status).toBe(404);
    expect((await admin.get('/admin/categories/abc/edit')).status).toBe(400);
  });
});

describe('delete', () => {
  it('deletes an empty category', async () => {
    const created = await categories.create({ name: 'Temporal', description: null });
    const res = await admin.post(`/admin/categories/${created.id}/delete`);
    expect(res.status).toBe(302);
    expect((await admin.get('/admin/categories')).text).toContain('Categoría eliminada');
    await expect(categories.get(created.id)).rejects.toMatchObject({ status: 404 });
  });

  it('answers a clear 409 (not 500) when the category still has news', async () => {
    const world = await categoryIdBySlug(pool, 'world');
    const res = await admin.post(`/admin/categories/${world}/delete`);
    expect(res.status).toBe(409);
    expect(res.text).toContain('noticias asociadas');
    expect((await categories.get(world)).newsCount).toBeGreaterThan(0);
  });

  it('can delete the category after its news were removed', async () => {
    const news = createNewsService(pool);
    const created = await categories.create({ name: 'Con noticias', description: null });
    const item = await news.create(await adminId(pool), newsInput(created.id));
    expect((await admin.post(`/admin/categories/${created.id}/delete`)).status).toBe(409);
    await news.remove(item.id);
    expect((await admin.post(`/admin/categories/${created.id}/delete`)).status).toBe(302);
  });

  it('answers 404 for unknown ids and 400 for malformed ones', async () => {
    expect((await admin.post('/admin/categories/99999/delete')).status).toBe(404);
    expect((await admin.post('/admin/categories/abc/delete')).status).toBe(400);
  });
});
