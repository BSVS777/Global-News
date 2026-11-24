import type { Pool } from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createNewsService, type NewsService } from '../src/services/newsService';
import { adminId, categoryIdBySlug, newsInput } from './helpers/fixtures';
import { createTestPool } from './helpers/testDb';

let pool: Pool;
let service: NewsService;
let author: number;
let culture: number;
let sports: number;

beforeEach(async () => {
  pool = await createTestPool();
  service = createNewsService(pool);
  author = await adminId(pool);
  culture = await categoryIdBySlug(pool, 'culture');
  sports = await categoryIdBySlug(pool, 'sports');
});

afterEach(async () => {
  await pool.end();
});

async function keywordRows(): Promise<string[]> {
  const res = await pool.query<{ name: string }>('SELECT name FROM keywords ORDER BY name');
  return res.rows.map((r) => r.name);
}

describe('create and get', () => {
  it('stores the news with category, author, keywords, coordinates and image', async () => {
    const created = await service.create(
      author,
      newsInput(culture, {
        title: 'Festival opens its doors',
        keywords: ['music', 'festival'],
        isPremium: true,
        latitude: 40.4168,
        longitude: -3.7038,
        locationName: 'Madrid',
      }),
      '/uploads/abc.png',
    );

    const found = await service.get(created.id);
    expect(found).toMatchObject({
      title: 'Festival opens its doors',
      categoryId: culture,
      categoryName: 'Culture',
      authorId: author,
      authorName: 'GlobalNews Admin',
      isPremium: true,
      latitude: 40.4168,
      longitude: -3.7038,
      locationName: 'Madrid',
      imageUrl: '/uploads/abc.png',
      keywords: ['festival', 'music'],
    });
    expect(found.createdAt).toBeInstanceOf(Date);
  });

  it('reuses existing keyword rows instead of duplicating them', async () => {
    await service.create(author, newsInput(culture, { keywords: ['economy', 'newterm'] }));
    await service.create(author, newsInput(culture, { keywords: ['newterm'] }));
    const names = await keywordRows();
    expect(names.filter((n) => n === 'newterm')).toHaveLength(1);
    expect(names.filter((n) => n === 'economy')).toHaveLength(1);
  });

  it('rejects an unknown category with a 400 and stores nothing', async () => {
    await expect(service.create(author, newsInput(99999))).rejects.toMatchObject({ status: 400 });
    const res = await pool.query('SELECT COUNT(*) AS c FROM news');
    expect(Number((res.rows[0] as { c: number }).c)).toBe(4);
  });

  it('answers 404 for unknown ids', async () => {
    await expect(service.get(99999)).rejects.toMatchObject({ status: 404 });
  });
});

describe('update', () => {
  it('replaces the keyword set and normalizes new names', async () => {
    const created = await service.create(author, newsInput(culture, { keywords: ['alpha', 'beta'] }));
    const { news } = await service.update(created.id, newsInput(culture, { keywords: ['beta', 'gamma'] }));
    expect(news.keywords).toEqual(['beta', 'gamma']);
    const links = await pool.query('SELECT COUNT(*) AS c FROM news_keywords WHERE news_id = $1', [created.id]);
    expect(Number((links.rows[0] as { c: number }).c)).toBe(2);
  });

  it('clears keywords and coordinates when the input drops them', async () => {
    const created = await service.create(author, newsInput(culture, { keywords: ['alpha'], latitude: 1, longitude: 2, locationName: 'X' }));
    const { news } = await service.update(created.id, newsInput(culture));
    expect(news).toMatchObject({ keywords: [], latitude: null, longitude: null, locationName: null });
  });

  it('changes fields and category, keeping the author and creation date', async () => {
    const created = await service.create(author, newsInput(culture));
    const { news } = await service.update(created.id, newsInput(sports, { title: 'Updated title here', isPremium: true }));
    expect(news).toMatchObject({ title: 'Updated title here', categoryId: sports, isPremium: true, authorId: author });
    expect(news.createdAt.getTime()).toBe(created.createdAt.getTime());
  });

  it('keeps the current image unless a new one is given, and reports the replaced image', async () => {
    const created = await service.create(author, newsInput(culture), '/uploads/old.png');
    const kept = await service.update(created.id, newsInput(culture, { title: 'Same cover stays' }));
    expect(kept.news.imageUrl).toBe('/uploads/old.png');
    expect(kept.previousImageUrl).toBeNull();

    const replaced = await service.update(created.id, newsInput(culture), '/uploads/new.png');
    expect(replaced.news.imageUrl).toBe('/uploads/new.png');
    expect(replaced.previousImageUrl).toBe('/uploads/old.png');
  });

  it('rejects unknown news (404) and unknown category (400)', async () => {
    await expect(service.update(99999, newsInput(culture))).rejects.toMatchObject({ status: 404 });
    const created = await service.create(author, newsInput(culture));
    await expect(service.update(created.id, newsInput(99999))).rejects.toMatchObject({ status: 400 });
  });

  it('rolls back keyword changes when the update fails', async () => {
    const created = await service.create(author, newsInput(culture, { keywords: ['keepme'] }));
    await expect(service.update(created.id, newsInput(99999, { keywords: ['lost'] }))).rejects.toMatchObject({ status: 400 });
    expect((await service.get(created.id)).keywords).toEqual(['keepme']);
    expect(await keywordRows()).not.toContain('lost');
  });
});

describe('remove', () => {
  it('deletes the news and its keyword links, returning the image to clean up', async () => {
    const created = await service.create(author, newsInput(culture, { keywords: ['alpha'] }), '/uploads/x.png');
    const result = await service.remove(created.id);
    expect(result.previousImageUrl).toBe('/uploads/x.png');
    await expect(service.get(created.id)).rejects.toMatchObject({ status: 404 });
    const links = await pool.query('SELECT COUNT(*) AS c FROM news_keywords WHERE news_id = $1', [created.id]);
    expect(Number((links.rows[0] as { c: number }).c)).toBe(0);
  });

  it('answers 404 for unknown ids', async () => {
    await expect(service.remove(99999)).rejects.toMatchObject({ status: 404 });
  });
});

describe('list', () => {
  const titles = (page: { items: { title: string }[] }) => page.items.map((i) => i.title);

  beforeEach(async () => {
    await service.create(author, newsInput(culture, { title: 'Museum reopens downtown', content: 'The renovation took three years to finish.', keywords: ['art'] }));
    await service.create(author, newsInput(sports, { title: 'Cup final tonight', content: 'Both teams promise a spectacular museum-sized crowd.', keywords: ['football', 'cup'] }));
    await service.create(author, newsInput(sports, { title: 'Tickets 100% sold out', content: 'Fans hurry to secure the last seats for the match.', keywords: ['sold_out'] }));
  });

  it('returns the newest first with category names, excerpts and pagination metadata', async () => {
    const page = await service.list({ page: 1, pageSize: 3 });
    expect(page).toMatchObject({ total: 7, page: 1, pageSize: 3, totalPages: 3 });
    expect(titles(page)).toEqual(['Tickets 100% sold out', 'Cup final tonight', 'Museum reopens downtown']);
    expect(page.items[0]).toMatchObject({ categoryName: 'Sports', isPremium: false });
    expect(page.items[0]?.excerpt.length).toBeGreaterThan(0);
  });

  it('truncates long excerpts', async () => {
    await service.create(author, newsInput(culture, { title: 'Very long story', content: 'word '.repeat(200) }));
    const page = await service.list({ page: 1, pageSize: 1 });
    expect(page.items[0]!.excerpt.length).toBeLessThanOrEqual(241);
  });

  it('paginates and clamps nothing beyond the last page', async () => {
    const second = await service.list({ page: 2, pageSize: 3 });
    expect(second.items).toHaveLength(3);
    const beyond = await service.list({ page: 9, pageSize: 3 });
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(7);
  });

  it('searches by title, case-insensitively', async () => {
    expect(titles(await service.list({ q: 'CUP FINAL', page: 1, pageSize: 9 }))).toEqual(['Cup final tonight']);
  });

  it('searches inside the content', async () => {
    expect(titles(await service.list({ q: 'renovation', page: 1, pageSize: 9 }))).toEqual(['Museum reopens downtown']);
  });

  it('searches by keyword name', async () => {
    expect(titles(await service.list({ q: 'footb', page: 1, pageSize: 9 }))).toEqual(['Cup final tonight']);
  });

  it('matches a term found in several places only once per news', async () => {
    const page = await service.list({ q: 'museum', page: 1, pageSize: 9 });
    expect(titles(page).sort()).toEqual(['Cup final tonight', 'Museum reopens downtown']);
    expect(page.total).toBe(2);
  });

  it('filters by category', async () => {
    const page = await service.list({ categoryId: sports, page: 1, pageSize: 9 });
    expect(page.total).toBe(3);
    expect(page.items.every((i) => i.categoryId === sports)).toBe(true);
  });

  it('combines search and category filters', async () => {
    expect(titles(await service.list({ q: 'museum', categoryId: culture, page: 1, pageSize: 9 }))).toEqual(['Museum reopens downtown']);
    expect((await service.list({ q: 'renovation', categoryId: sports, page: 1, pageSize: 9 })).total).toBe(0);
  });

  it('treats % and _ as literal characters', async () => {
    expect(titles(await service.list({ q: '100%', page: 1, pageSize: 9 }))).toEqual(['Tickets 100% sold out']);
    expect(titles(await service.list({ q: 'sold_out', page: 1, pageSize: 9 }))).toEqual(['Tickets 100% sold out']);
    expect((await service.list({ q: '%', page: 1, pageSize: 9 })).total).toBe(1);
    expect((await service.list({ q: 'sold%out', page: 1, pageSize: 9 })).total).toBe(0);
    expect((await service.list({ q: 'museu_', page: 1, pageSize: 9 })).total).toBe(0);
  });

  it('returns an empty page when nothing matches', async () => {
    expect(await service.list({ q: 'zzzzzz', page: 1, pageSize: 9 })).toMatchObject({ items: [], total: 0, totalPages: 0 });
  });
});

describe('seed data', () => {
  it('ships sample news with coordinates so the map can be demonstrated', async () => {
    const res = await pool.query('SELECT COUNT(*) AS c FROM news WHERE latitude IS NOT NULL AND longitude IS NOT NULL');
    expect(Number((res.rows[0] as { c: number }).c)).toBeGreaterThanOrEqual(2);
  });
});
