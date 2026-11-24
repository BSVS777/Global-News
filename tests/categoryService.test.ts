import type { Pool } from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCategoryService } from '../src/services/categoryService';
import { createNewsService } from '../src/services/newsService';
import { adminId, categoryIdBySlug, newsInput } from './helpers/fixtures';
import { createTestPool } from './helpers/testDb';

let pool: Pool;

beforeEach(async () => {
  pool = await createTestPool();
});

afterEach(async () => {
  await pool.end();
});

describe('categoryService', () => {
  it('lists seeded categories with their news counts', async () => {
    const list = await createCategoryService(pool).list();
    expect(list.map((c) => c.slug)).toContain('world');
    const world = list.find((c) => c.slug === 'world');
    expect(world?.newsCount).toBe(1);
    expect(list.find((c) => c.slug === 'culture')?.newsCount).toBe(0);
  });

  it('creates a category with a slug derived from the name, without accents', async () => {
    const created = await createCategoryService(pool).create({ name: 'Política y Sociedad', description: 'Debates' });
    expect(created).toMatchObject({ name: 'Política y Sociedad', slug: 'politica-y-sociedad', description: 'Debates', newsCount: 0 });
  });

  it('rejects a duplicate name with a 409, ignoring case', async () => {
    const service = createCategoryService(pool);
    await expect(service.create({ name: 'world', description: null })).rejects.toMatchObject({ status: 409 });
  });

  it('rejects a name that has no letters or digits', async () => {
    await expect(createCategoryService(pool).create({ name: '!!!', description: null })).rejects.toMatchObject({ status: 400 });
  });

  it('gets by id and answers 404 for unknown ids', async () => {
    const service = createCategoryService(pool);
    const id = await categoryIdBySlug(pool, 'sports');
    expect((await service.get(id)).name).toBe('Sports');
    await expect(service.get(99999)).rejects.toMatchObject({ status: 404 });
  });

  it('updates name and description, allows keeping the same name, rejects another category name', async () => {
    const service = createCategoryService(pool);
    const id = await categoryIdBySlug(pool, 'culture');
    const same = await service.update(id, { name: 'Culture', description: 'Arts' });
    expect(same.description).toBe('Arts');
    const renamed = await service.update(id, { name: 'Arte y Cultura', description: null });
    expect(renamed).toMatchObject({ name: 'Arte y Cultura', slug: 'arte-y-cultura' });
    await expect(service.update(id, { name: 'Sports', description: null })).rejects.toMatchObject({ status: 409 });
    await expect(service.update(99999, { name: 'Whatever', description: null })).rejects.toMatchObject({ status: 404 });
  });

  it('deletes an empty category', async () => {
    const service = createCategoryService(pool);
    const id = await categoryIdBySlug(pool, 'culture');
    await service.remove(id);
    await expect(service.get(id)).rejects.toMatchObject({ status: 404 });
  });

  it('refuses to delete a category that still has news with a clear 409', async () => {
    const service = createCategoryService(pool);
    const id = await categoryIdBySlug(pool, 'world');
    await expect(service.remove(id)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('noticias') });
    expect((await service.get(id)).newsCount).toBe(1);
  });

  it('can delete a category once its news were removed', async () => {
    const news = createNewsService(pool);
    const category = createCategoryService(pool);
    const catId = await categoryIdBySlug(pool, 'culture');
    const created = await news.create(await adminId(pool), newsInput(catId));
    await expect(category.remove(catId)).rejects.toMatchObject({ status: 409 });
    await news.remove(created.id);
    await category.remove(catId);
  });

  it('answers 404 when deleting an unknown category', async () => {
    await expect(createCategoryService(pool).remove(99999)).rejects.toMatchObject({ status: 404 });
  });
});
