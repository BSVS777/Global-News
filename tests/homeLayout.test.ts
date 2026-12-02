import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAdService } from '../src/services/adService';
import { createNewsService, type NewsService } from '../src/services/newsService';
import { adContent, card, createAdvertiser, packageIdByName } from './helpers/ads';
import { adminId, categoryIdBySlug, newsInput } from './helpers/fixtures';
import { loginAsNewUser } from './helpers/session';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

const CSS = readFileSync(path.resolve(__dirname, '..', 'src', 'public', 'css', 'theme.css'), 'utf8');

let pool: Pool;
let app: Express;
let news: NewsService;
let author: number;
const category: Record<string, number> = {};

const IMAGE = '/uploads/abcdefabcdefabcdefabcdefabcdefab.png';
// Created in this order, so the listing (newest first) is Story 14 ... Story 01: 9 on page 1, 5 on page 2.
const PLAN = [
  { n: 1, slug: 'world' },
  { n: 2, slug: 'technology' },
  { n: 3, slug: 'sports' },
  { n: 4, slug: 'economy' },
  { n: 5, slug: 'culture' },
  { n: 6, slug: 'world' },
  { n: 7, slug: 'technology' },
  { n: 8, slug: 'sports' },
  { n: 9, slug: 'economy' },
  { n: 10, slug: 'culture' },
  { n: 11, slug: 'world' },
  { n: 12, slug: 'culture', premium: true },
  { n: 13, slug: 'sports', image: true },
  { n: 14, slug: 'technology' },
] as const;
const title = (n: number): string => `Story ${String(n).padStart(2, '0')}`;
const ids = new Map<number, number>();

beforeAll(async () => {
  pool = await createTestPool();
  app = buildTestApp(pool);
  news = createNewsService(pool);
  author = await adminId(pool);
  await pool.query('DELETE FROM news');
  for (const slug of ['world', 'technology', 'sports', 'economy', 'culture']) category[slug] = await categoryIdBySlug(pool, slug);
  for (const entry of PLAN) {
    const created = await news.create(
      author,
      newsInput(category[entry.slug]!, {
        title: title(entry.n),
        content: `Open body of ${title(entry.n)} that is comfortably long enough.`,
        isPremium: 'premium' in entry,
      }),
      'image' in entry ? IMAGE : undefined,
    );
    ids.set(entry.n, created.id);
  }
});

afterAll(async () => {
  await pool.end();
});

const home = async (query: Record<string, string> = {}): Promise<string> => (await request(app).get('/').query(query)).text;

type Block = 'feature' | 'secondary' | 'grid';
interface Story { block: Block; id: number; html: string }

/** Every news article on the page with the block it belongs to. */
function stories(html: string): Story[] {
  const found: Story[] = [];
  const re = /<article[^>]*data-news-block="(feature|secondary|grid)"[^>]*data-news-id="(\d+)"[\s\S]*?<\/article>/g;
  for (const m of html.matchAll(re)) found.push({ block: m[1] as Block, id: Number(m[2]), html: m[0] });
  return found;
}
const idsOf = (list: Story[], block: Block): number[] => list.filter((s) => s.block === block).map((s) => s.id);

describe('home lead block (feature + two secondary)', () => {
  it('shows 1 feature, 2 secondary and the rest in the grid on the unfiltered first page, with no duplicates', async () => {
    const list = stories(await home());
    expect(idsOf(list, 'feature')).toEqual([ids.get(14)]);
    expect(idsOf(list, 'secondary')).toEqual([ids.get(13), ids.get(12)]);
    expect(idsOf(list, 'grid')).toEqual([11, 10, 9, 8, 7, 6].map((n) => ids.get(n)));
    const all = list.map((s) => s.id);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(9);
  });

  it('is absent with a search, a category filter or page 2, listing every result in the grid', async () => {
    const queries: Record<string, string>[] = [{ q: 'story' }, { category: String(category.sports) }, { page: '2' }];
    for (const query of queries) {
      const html = await home(query);
      const list = stories(html);
      expect(list.length, JSON.stringify(query)).toBeGreaterThan(0);
      expect(list.every((s) => s.block === 'grid'), JSON.stringify(query)).toBe(true);
      expect(html).not.toContain('data-news-lead');
    }
  });

  it('keeps every story reachable across pages: nothing is lost or repeated', async () => {
    const first = stories(await home());
    const second = stories(await home({ page: '2' }));
    const all = [...first, ...second].map((s) => s.id);
    expect(new Set(all).size).toBe(14);
    expect(all).toHaveLength(14);
  });

  it('titles the grid "En el radar." with a decorative stripe, and "Resultados." when filtering or paging', async () => {
    const plain = await home();
    expect(plain).toContain('En el radar.');
    expect(plain).toContain('gn-stripe');
    expect(plain).not.toContain('Resultados.');
    const queries: Record<string, string>[] = [{ q: 'story' }, { page: '2' }];
    for (const query of queries) {
      const html = await home(query);
      expect(html).toContain('Resultados.');
      expect(html).not.toContain('En el radar.');
    }
  });

  it('does not show the lead for a home without news', async () => {
    const html = await home({ q: 'nothing matches this' });
    expect(html).not.toContain('data-news-lead');
    expect(html).toContain('No se encontraron noticias');
  });
});

describe('news cards', () => {
  it('uses a lazy image with alt text for stories with a photo', async () => {
    const secondary = stories(await home()).find((s) => s.id === ids.get(13))!;
    expect(secondary.html).toMatch(/<img[^>]+src="\/uploads\/abcdefabcdefabcdefabcdefabcdefab\.png"[^>]+alt="Story 13"[^>]+loading="lazy"/);
    const grid = stories(await home({ q: 'Story 13' }))[0]!;
    expect(grid.block).toBe('grid');
    expect(grid.html).toMatch(/<img[^>]+alt="Story 13"[^>]+loading="lazy"/);
  });

  it('never lazy-loads the feature image', async () => {
    await pool.query('UPDATE news SET image_url = $1 WHERE id = $2', [IMAGE, ids.get(14)]);
    try {
      const feature = stories(await home()).find((s) => s.block === 'feature')!;
      expect(feature.html).toMatch(/<img[^>]+src="\/uploads\//);
      expect(feature.html).not.toContain('loading="lazy"');
      expect(feature.html).toContain('alt="Story 14"');
    } finally {
      await pool.query('UPDATE news SET image_url = NULL WHERE id = $1', [ids.get(14)]);
    }
  });

  it('renders a typographic category cover instead of a broken or placeholder image when there is no photo', async () => {
    const html = await home();
    expect(html).not.toContain('/img/placeholder.svg');
    const gridStory = stories(html).find((s) => s.id === ids.get(10))!;
    expect(gridStory.html).not.toContain('<img');
    expect(gridStory.html).toMatch(/class="gn-cover gn-cover--pink"[^>]*aria-hidden="true"/);
    expect(gridStory.html).toContain('Culture');
    const feature = stories(html).find((s) => s.block === 'feature')!;
    expect(feature.html).toMatch(/gn-cover gn-cover--blue/);
  });

  it('colours the category tag from the category and keeps it stable', async () => {
    const html = await home();
    const tone = (n: number): string => /gn-tag--(\w+)/.exec(stories(html).find((s) => s.id === ids.get(n))!.html)![1]!;
    expect(tone(10)).toBe('pink'); // culture
    expect(tone(8)).toBe('orange'); // sports
    expect(tone(9)).toBe('green'); // economy
    expect(tone(7)).toBe('blue'); // technology
    expect(tone(11)).toBe('yellow'); // world
    expect(tone(10)).toBe(/gn-tag--(\w+)/.exec(stories(await home()).find((s) => s.id === ids.get(10))!.html)![1]);
  });

  it('gives a category outside the known set a stable palette colour', async () => {
    const inserted = await pool.query<{ id: number }>("INSERT INTO categories (name, slug) VALUES ('Salud', 'salud') RETURNING id");
    const created = await news.create(author, newsInput(inserted.rows[0]!.id, { title: 'Unmapped category story' }));
    const grab = async (): Promise<string> =>
      /gn-tag--(blue|green|orange|pink|yellow)/.exec((await home({ q: 'Unmapped category' })).match(new RegExp(`data-news-id="${created.id}"[\\s\\S]*?</article>`))![0])![1]!;
    expect(await grab()).toBe(await grab());
    await pool.query('DELETE FROM news WHERE id = $1', [created.id]);
  });

  it('marks premium stories with an explicit tag and keeps the paywall: no restricted text in the HTML', async () => {
    const html = await home();
    const premium = stories(html).find((s) => s.id === ids.get(12))!;
    expect(premium.html).toContain('data-premium-badge');
    expect(premium.html).toMatch(/>\s*Premium\s*</);
    expect(premium.html).toContain('href="/plans"');
    expect(html).not.toContain('Open body of Story 12');
    const standard = await loginAsNewUser(app, pool, { plan: 'standard' });
    const subscribed = await standard.get('/');
    expect(stories(subscribed.text).find((s) => s.id === ids.get(12))!.html).not.toContain('href="/plans"');
  });

  it('escapes markup in the title inside the feature block', async () => {
    const created = await news.create(author, newsInput(category.world!, { title: '<b>bold</b> headline' }));
    try {
      const feature = stories(await home()).find((s) => s.block === 'feature')!;
      expect(feature.html).not.toContain('<b>bold</b>');
      expect(feature.html).toContain('&lt;b&gt;bold&lt;/b&gt; headline');
    } finally {
      await pool.query('DELETE FROM news WHERE id = $1', [created.id]);
    }
  });
});

describe('intro, search and category bar', () => {
  it('has an editorial H1 with an accent full stop and the search form contract intact', async () => {
    const html = await home({ q: 'story', category: String(category.sports) });
    expect(html).toMatch(/<h1[^>]*>Últimas noticias<span class="gn-accent">\.<\/span><\/h1>/);
    expect(html).toContain('01 /');
    const form = /<form[^>]*class="gn-search"[\s\S]*?<\/form>/.exec(html)![0];
    expect(form).toMatch(/method="get"/);
    expect(form).toMatch(/action="\/"/);
    expect(form).toMatch(/name="q"[^>]*value="story"[^>]*maxlength="100"/);
    expect(form).toContain('aria-label="Buscar noticias"');
    expect(form).toContain(`<input type="hidden" name="category" value="${category.sports}">`);
  });

  it('renders the category strip with real hrefs, aria-current on the selected one and the live total', async () => {
    const html = await home({ q: 'story', category: String(category.sports) });
    const bar = /<div class="gn-categories"[\s\S]*?<\/div>/.exec(html)?.[0] ?? '';
    expect(bar).toContain('id="categorias"');
    expect(bar).toMatch(/<a class="gn-category is-active" href="[^"]*category=\d+[^"]*" aria-current="true">\s*Sports/);
    expect(bar).toMatch(/<a class="gn-category" href="\/\?q=story">\s*Todas/);
    expect(bar).toMatch(/role="status"[^>]*>\s*3 noticias/);
  });

  it('counts the real total, singular and plural', async () => {
    expect(await home()).toMatch(/role="status"[^>]*>\s*14 noticias/);
    expect(await home({ q: 'Story 13' })).toMatch(/role="status"[^>]*>\s*1 noticia\s*</);
  });

  it('shows a dashed empty state with a link back to everything', async () => {
    const html = await home({ q: 'zzzz no match' });
    expect(html).toMatch(/<div class="gn-empty"[^>]*role="status"/);
    expect(html).toMatch(/<a href="\/"[^>]*>Ver todas<\/a>/);
  });
});

describe('pagination', () => {
  it('uses a labelled nav, aria-current on the current page and disabled previous/next at the ends', async () => {
    const first = await home();
    expect(first).toContain('<nav aria-label="Paginación de noticias"');
    expect(first).toMatch(/<span class="gn-page gn-page--disabled" aria-disabled="true">Anterior<\/span>/);
    const second = await home({ page: '2' });
    expect(second).toMatch(/<a class="gn-page is-current" href="[^"]*page=2" aria-current="page">2<\/a>/);
    expect(second).toMatch(/<span class="gn-page gn-page--disabled" aria-disabled="true">Siguiente<\/span>/);
    expect(second).toMatch(/<a class="gn-page" href="\/">Anterior<\/a>/);
  });
});

describe('sidebar and mobile order', () => {
  it('keeps the widget DOM contract and drops inline styles from the page', async () => {
    const html = await home();
    for (const hook of [
      'data-widget="weather"', 'data-widget="fx"', 'id="widget-weather-title"', 'id="widget-fx-title"',
      'data-widget-place', 'data-widget-body', 'data-widget-geolocate', 'data-widget-note', 'src="/js/widgets.js"',
    ]) expect(html, hook).toContain(hook);
    expect(html).toContain('San José, Costa Rica');
    expect(html).toMatch(/class="gn-panel-title"/);
    const main = /<main[\s\S]*?<\/main>/.exec(html)![0];
    expect(main).not.toMatch(/\sstyle="/);
  });

  it('places the sidebar after the feed in the DOM and stacks it below the feed on mobile', async () => {
    const html = await home();
    expect(html.indexOf('class="gn-feed"')).toBeGreaterThan(0);
    expect(html.indexOf('class="gn-sidebar"')).toBeGreaterThan(html.indexOf('class="gn-feed"'));
    expect(CSS).toMatch(/@media \(max-width: 900px\)[\s\S]*\.gn-below \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(CSS).toMatch(/@media \(max-width: 1050px\)[\s\S]*\.gn-below \{ grid-template-columns: minmax\(0, 1fr\) 260px;/);
  });

  it('offers the GlobalNews+ panel to anonymous and free readers, linking to /plans, and hides it for paying plans and admins', async () => {
    const anonymous = await home();
    expect(anonymous).toMatch(/class="gn-premium-panel"[\s\S]*GlobalNews\+[\s\S]*href="\/plans"/);
    const free = await loginAsNewUser(app, pool, { plan: 'free' });
    expect((await free.get('/')).text).toContain('gn-premium-panel');
    for (const options of [{ plan: 'standard' }, { plan: 'premium' }, { role: 'admin', plan: 'free' }] as const) {
      const agent = await loginAsNewUser(app, pool, options);
      expect((await agent.get('/')).text, JSON.stringify(options)).not.toContain('gn-premium-panel');
    }
  });
});

describe('advertising block', () => {
  it('labels ads "Publicidad" in a block separate from the news', async () => {
    const ads = createAdService(pool);
    const owner = await createAdvertiser(pool);
    const basic = await packageIdByName(pool, 'Basic');
    const ad = await ads.submit(owner, basic, adContent({ title: 'Mountain boots', body: 'Boots for every trail.', linkUrl: 'https://boots.test/x' }), '/uploads/0123456789abcdef0123456789abcdef.png');
    await ads.pay(owner, ad.id, card());
    await ads.approve(author, ad.id);
    const html = await home();
    const block = /<article[^>]*data-ad-card[\s\S]*?<\/article>/.exec(html)![0];
    expect(block).toMatch(/class="gn-eyebrow gn-ad-label"[^>]*>Publicidad</);
    expect(block).toContain('Mountain boots');
    expect(block).toContain('href="https://boots.test/x"');
    expect(block).toContain('rel="sponsored noopener noreferrer"');
    expect(block).not.toContain('data-news-card');
    expect(block).not.toMatch(/\sstyle="/);
    await pool.query('DELETE FROM ad_submissions');
  });
});
