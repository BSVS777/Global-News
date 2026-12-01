import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNewsService, type NewsService } from '../src/services/newsService';
import { adminId, categoryIdBySlug, newsInput } from './helpers/fixtures';
import { loginAsNewUser } from './helpers/session';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

let pool: Pool;
let news: NewsService;
let author: number;
let culture: number;
let sports: number;

const app = () => buildTestApp(pool);

async function createdIds(): Promise<{ premiumId: number; withMapId: number; plainId: number; coverId: number }> {
  const premium = await news.create(author, newsInput(culture, { title: 'Premium analysis for subscribers', content: 'Secret premium body that only subscribers may read.', isPremium: true }));
  const withMap = await news.create(author, newsInput(culture, { title: 'Festival on the map', content: 'Open body for everybody with a location.', keywords: ['music', 'festival'], latitude: 40.4168, longitude: -3.7038, locationName: 'Madrid, España' }));
  const plain = await news.create(author, newsInput(sports, { title: 'Plain story without place', content: 'Open body for everybody without any location.' }));
  const cover = await news.create(author, newsInput(sports, { title: 'Story with a cover image', content: 'Open body for everybody with a cover image.' }), '/uploads/abcdefabcdefabcdefabcdefabcdefab.png');
  return { premiumId: premium.id, withMapId: withMap.id, plainId: plain.id, coverId: cover.id };
}

let ids: Awaited<ReturnType<typeof createdIds>>;

beforeAll(async () => {
  pool = await createTestPool();
  news = createNewsService(pool);
  author = await adminId(pool);
  culture = await categoryIdBySlug(pool, 'culture');
  sports = await categoryIdBySlug(pool, 'sports');
  ids = await createdIds();
});

afterAll(async () => {
  await pool.end();
});

describe('GET / (home)', () => {
  it('lists the latest news with a search box and category chips', async () => {
    const res = await request(app()).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Plain story without place');
    expect(res.text).toContain('name="q"');
    expect(res.text).toContain(`href="/?category=${culture}"`);
    expect(res.text).toContain('Culture');
    expect(res.text).toContain(`href="/news/${ids.plainId}"`);
  });

  it('shows a lock badge on premium news and hides their excerpt from non-subscribers', async () => {
    const res = await request(app()).get('/');
    expect(res.text).toContain('Premium analysis for subscribers');
    expect(res.text).toContain('data-premium-badge');
    expect(res.text).not.toContain('Secret premium body');
  });

  it('shows the premium excerpt to subscribers', async () => {
    const agent = await loginAsNewUser(app(), pool, { plan: 'standard' });
    const res = await agent.get('/');
    expect(res.text).toContain('Secret premium body');
  });

  it('shows a category cover (not the placeholder image) when a news has no cover, and the photo when it has one', async () => {
    const res = await request(app()).get('/');
    expect(res.text).not.toContain('/img/placeholder.svg');
    expect(res.text).toContain('class="gn-cover gn-cover--');
    expect(res.text).toContain('/uploads/abcdefabcdefabcdefabcdefabcdefab.png');
  });

  it('filters by search text, keeping it in the search box', async () => {
    const res = await request(app()).get('/').query({ q: 'festival' });
    expect(res.text).toContain('Festival on the map');
    expect(res.text).not.toContain('Plain story without place');
    expect(res.text).toContain('value="festival"');
  });

  it('filters by category and marks the active chip', async () => {
    const res = await request(app()).get('/').query({ category: String(sports) });
    expect(res.text).toContain('Plain story without place');
    expect(res.text).not.toContain('Festival on the map');
    expect(res.text).toMatch(/class="[^"]*active[^"]*"[^>]*>\s*Sports/);
  });

  it('combines search and category', async () => {
    const hit = await request(app()).get('/').query({ q: 'cover', category: String(sports) });
    expect(hit.text).toContain('Story with a cover image');
    const miss = await request(app()).get('/').query({ q: 'cover', category: String(culture) });
    expect(miss.text).not.toContain('Story with a cover image');
    expect(miss.text).toContain('No se encontraron noticias');
  });

  it('treats wildcard characters as literal text', async () => {
    const res = await request(app()).get('/').query({ q: '%' });
    expect(res.status).toBe(200);
    expect(res.text).toContain('No se encontraron noticias');
  });

  it('escapes titles so markup is not injected', async () => {
    await news.create(author, newsInput(culture, { title: '<script>alert(1)</script> hello' }));
    const res = await request(app()).get('/');
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('paginates nine items per page with working page links', async () => {
    for (let i = 0; i < 12; i += 1) await news.create(author, newsInput(culture, { title: `Pagination filler number ${i}` }));
    const first = await request(app()).get('/').query({ q: 'pagination filler' });
    expect((first.text.match(/data-news-card/g) ?? []).length).toBe(9);
    expect(first.text).toContain('page=2');
    const second = await request(app()).get('/').query({ q: 'pagination filler', page: '2' });
    expect((second.text.match(/data-news-card/g) ?? []).length).toBe(3);
    expect(second.text).toMatch(/q=pagination\+filler|q=pagination%20filler/);
  });

  it('falls back to the first page for a malformed page number', async () => {
    const res = await request(app()).get('/').query({ page: 'abc' });
    expect(res.status).toBe(200);
  });
});

describe('GET /api/news', () => {
  it('returns paginated JSON with the same filters and no article bodies', async () => {
    const res = await request(app()).get('/api/news').query({ q: 'festival' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 1, page: 1, pageSize: 9, totalPages: 1 });
    expect(res.body.items[0]).toMatchObject({ id: ids.withMapId, title: 'Festival on the map', categoryName: 'Culture', isPremium: false });
    expect(res.body.items[0]).not.toHaveProperty('content');
  });

  it('filters by category and respects pageSize', async () => {
    const res = await request(app()).get('/api/news').query({ category: String(sports), pageSize: '1' });
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].categoryId).toBe(sports);
    expect(res.body.totalPages).toBeGreaterThan(1);
  });

  it('withholds premium excerpts from anonymous and free users but not subscribers', async () => {
    const anonymous = await request(app()).get('/api/news').query({ q: 'premium analysis' });
    expect(anonymous.body.items[0]).toMatchObject({ id: ids.premiumId, isPremium: true, excerpt: null, locked: true });

    const standard = await loginAsNewUser(app(), pool, { plan: 'standard' });
    const subscribed = await standard.get('/api/news').query({ q: 'premium analysis' });
    expect(subscribed.body.items[0]).toMatchObject({ locked: false });
    expect(subscribed.body.items[0].excerpt).toContain('Secret premium body');
  });
});

describe('GET /news/:id', () => {
  it('shows a public article to anonymous visitors with category, keywords, author and date', async () => {
    const res = await request(app()).get(`/news/${ids.withMapId}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Festival on the map');
    expect(res.text).toContain('Open body for everybody with a location.');
    expect(res.text).toContain('Culture');
    expect(res.text).toContain('festival');
    expect(res.text).toContain('music');
    expect(res.text).toContain('GlobalNews Admin');
    expect(res.text).toContain(String(new Date().getFullYear()));
  });

  it('renders the Leaflet map with coordinates and a location fallback when they exist', async () => {
    const res = await request(app()).get(`/news/${ids.withMapId}`);
    expect(res.text).toContain('leaflet');
    expect(res.text).toContain('id="news-map"');
    expect(res.text).toContain('data-lat="40.4168"');
    expect(res.text).toContain('data-lng="-3.7038"');
    expect(res.text).toContain('id="news-map-fallback"');
    expect(res.text).toContain('Madrid, España');
  });

  it('omits the map when the news has no coordinates', async () => {
    const res = await request(app()).get(`/news/${ids.plainId}`);
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('id="news-map"');
  });

  it('shows the cover image when present and the category cover otherwise', async () => {
    const withCover = await request(app()).get(`/news/${ids.coverId}`);
    expect(withCover.text).toContain('/uploads/abcdefabcdefabcdefabcdefabcdefab.png');
    const without = await request(app()).get(`/news/${ids.plainId}`);
    expect(without.text).toContain('gn-cover gn-cover--');
    expect(without.text).not.toContain('/img/placeholder.svg');
  });

  it('answers 400 for malformed ids and 404 for unknown ones', async () => {
    expect((await request(app()).get('/news/abc')).status).toBe(400);
    expect((await request(app()).get('/news/0')).status).toBe(400);
    expect((await request(app()).get('/news/99999')).status).toBe(404);
  });
});

describe('premium gating', () => {
  const path = () => `/news/${ids.premiumId}`;

  it('redirects anonymous visitors to the login page', async () => {
    const res = await request(app()).get(path());
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login');
  });

  it('refuses free-plan users with a 403 page that links to the plans', async () => {
    const agent = await loginAsNewUser(app(), pool, { plan: 'free' });
    const res = await agent.get(path());
    expect(res.status).toBe(403);
    expect(res.text).toContain('href="/plans"');
    expect(res.text).not.toContain('Secret premium body');
  });

  it.each(['standard', 'premium'] as const)('lets %s-plan users read it', async (plan) => {
    const agent = await loginAsNewUser(app(), pool, { plan });
    const res = await agent.get(path());
    expect(res.status).toBe(200);
    expect(res.text).toContain('Secret premium body');
  });

  it('lets an admin read it even on the free plan', async () => {
    const agent = await loginAsNewUser(app(), pool, { role: 'admin', plan: 'free' });
    expect((await agent.get(path())).status).toBe(200);
  });
});
