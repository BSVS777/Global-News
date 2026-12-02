import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listPlans } from '../src/models/planModel';
import { createNewsService } from '../src/services/newsService';
import { adminId, categoryIdBySlug, newsInput } from './helpers/fixtures';
import { loginAsNewUser } from './helpers/session';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

// ejs ships no type declarations and adding one is not worth a dependency: type the one call this file needs.
const ejs = createRequire(__filename)('ejs') as { renderFile(file: string, data: Record<string, unknown>): Promise<string> };
const VIEWS = path.resolve(__dirname, '..', 'src', 'views');
const CSS = readFileSync(path.resolve(__dirname, '..', 'src', 'public', 'css', 'theme.css'), 'utf8');

let pool: Pool;
let app: Express;
let plans: { id: number; name: string; priceUsd: number }[];
const ids: Record<'premium' | 'withMap' | 'plain' | 'cover', number> = { premium: 0, withMap: 0, plain: 0, cover: 0 };

beforeAll(async () => {
  pool = await createTestPool();
  app = buildTestApp(pool);
  plans = await listPlans(pool);
  const news = createNewsService(pool);
  const author = await adminId(pool);
  const culture = await categoryIdBySlug(pool, 'culture');
  const sports = await categoryIdBySlug(pool, 'sports');
  ids.premium = (await news.create(author, newsInput(culture, { title: 'Premium analysis for subscribers', content: 'Secret premium body that only subscribers may read.', isPremium: true }))).id;
  ids.withMap = (await news.create(author, newsInput(culture, { title: 'Festival on the map', content: 'Open body for everybody with a location.\n\nSecond paragraph.', keywords: ['music', 'festival'], latitude: 40.4168, longitude: -3.7038, locationName: 'Madrid, España' }))).id;
  ids.plain = (await news.create(author, newsInput(sports, { title: 'Plain story without place', content: 'Open body for everybody without any location.' }))).id;
  ids.cover = (await news.create(author, newsInput(sports, { title: 'Story with a cover image', content: 'Open body for everybody with a cover image.' }), '/uploads/abcdefabcdefabcdefabcdefabcdefab.png')).id;
});

afterAll(async () => {
  await pool.end();
});

const get = async (url: string): Promise<string> => (await request(app).get(url)).text;

/** The `<main>` block, so assertions cannot match the masthead or footer. */
function mainOf(html: string): string {
  const match = /<main[\s\S]*?<\/main>/.exec(html);
  if (!match) throw new Error('No <main> in the response');
  return match[0];
}

/** The first element of the given tag that carries the given class token, through its closing tag. */
function blockOf(html: string, tag: string, className: string): string {
  const re = new RegExp(`<${tag}[^>]*class="[^"]*\\b${className}\\b[^"]*"[\\s\\S]*?</${tag}>`);
  const match = re.exec(html);
  if (!match) throw new Error(`No <${tag} class="${className}"> in the response`);
  return match[0];
}

describe('partials/page-header', () => {
  const render = (locals: Record<string, unknown>): Promise<string> => ejs.renderFile(path.join(VIEWS, 'partials', 'page-header.ejs'), locals);

  it('renders eyebrow, one H1 linked to its id, an optional lead and the decorative stripe', async () => {
    const html = await render({ eyebrow: '02 / Suscripciones', heading: 'Planes', headingId: 'plans-title', lead: 'Elige cuánto leer.' });
    expect(html).toMatch(/<header class="gn-page-header">/);
    expect(html).toContain('class="gn-eyebrow"');
    expect(html).toContain('02 / Suscripciones');
    expect(html).toMatch(/<h1 id="plans-title">Planes<span class="gn-accent">\.<\/span><\/h1>/);
    expect(html).toContain('class="gn-page-lead"');
    expect(html).toMatch(/class="gn-stripe" aria-hidden="true"/);
  });

  it('escapes its text and omits the lead when none is given', async () => {
    const html = await render({ eyebrow: 'x', heading: '<b>Hola</b>' });
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b&gt;');
    expect(html).not.toContain('gn-page-lead');
  });
});

describe('news detail', () => {
  it('opens with category tag, a display headline, real meta and a hero image whose alt is the title', async () => {
    const html = mainOf(await get(`/news/${ids.cover}`));
    expect(html).toMatch(/<h1 id="article-title" class="gn-article-title">Story with a cover image<\/h1>/);
    expect(html).toMatch(/<a class="gn-tag gn-tag--[a-z]+" href="\/\?category=\d+">Sports<\/a>/);
    expect(html).toContain('GlobalNews Admin');
    expect(html).toMatch(/<time datetime="[^"]+">/);
    const media = blockOf(html, 'figure', 'gn-article-media');
    expect(media).toContain('src="/uploads/abcdefabcdefabcdefabcdefabcdefab.png"');
    expect(media).toContain('alt="Story with a cover image"');
    expect(media).not.toContain('loading="lazy"');
  });

  it('shows the typographic category cover instead of the placeholder when there is no photo', async () => {
    const html = mainOf(await get(`/news/${ids.plain}`));
    expect(blockOf(html, 'figure', 'gn-article-media')).toContain('gn-cover gn-cover--');
    expect(html).not.toContain('/img/placeholder.svg');
  });

  it('keeps the body in the reading column and lists keywords as rectangular tags that search', async () => {
    const html = mainOf(await get(`/news/${ids.withMap}`));
    expect(html).toMatch(/<div class="gn-article-body">[\s\S]*Open body for everybody with a location\./);
    const keywords = blockOf(html, 'ul', 'gn-keywords');
    expect(keywords).toContain('href="/?q=music"');
    expect(keywords).toContain('href="/?q=festival"');
    expect(html).toMatch(/aria-label="Palabras clave"/);
  });

  it('puts the Leaflet map in a bordered panel with a black title bar and keeps the map hooks', async () => {
    const raw = await get(`/news/${ids.withMap}`);
    const html = mainOf(raw);
    const panel = blockOf(html, 'section', 'gn-map-panel');
    expect(panel).toContain('gn-panel');
    expect(panel).toMatch(/class="gn-panel-title"[\s\S]*Ubicación[\s\S]*Madrid, España/);
    expect(panel).toMatch(/<div id="news-map"[^>]*class="gn-map"[^>]*data-lat="40\.4168"|<div id="news-map"[^>]*data-lat="40\.4168"[^>]*class="gn-map"/);
    expect(panel).toContain('data-lng="-3.7038"');
    expect(panel).toContain('id="news-map-fallback"');
    expect(raw).toContain('/js/news-map.js');
    expect(raw).toContain('leaflet@1.9.4');
  });

  it('shows no map panel without coordinates but keeps the place name when there is one', async () => {
    const html = mainOf(await get(`/news/${ids.plain}`));
    expect(html).not.toContain('gn-map-panel');
    expect(html).not.toContain('id="news-map"');
  });

  it('links back to the news list', async () => {
    const html = mainOf(await get(`/news/${ids.plain}`));
    expect(html).toMatch(/<a class="gn-btn gn-btn--outline gn-article-back" href="\/">/);
  });

  it('marks premium stories with the explicit tag for subscribers, who read the whole body', async () => {
    const agent = await loginAsNewUser(app, pool, { plan: 'standard' });
    const html = mainOf((await agent.get(`/news/${ids.premium}`)).text);
    expect(html).toContain('data-premium-badge');
    expect(html).toContain('Secret premium body that only subscribers may read.');
  });
});

describe('premium-required page', () => {
  it('is a bold ink block with the Premium tag, an explanation and a real CTA to the plans, and leaks no body', async () => {
    const agent = await loginAsNewUser(app, pool, { plan: 'free' });
    const res = await agent.get(`/news/${ids.premium}`);
    expect(res.status).toBe(403);
    const html = mainOf(res.text);
    const gate = blockOf(html, 'section', 'gn-gate');
    expect(gate).toContain('data-premium-badge');
    expect(gate).toMatch(/<h1 id="gate-title"/);
    expect(gate).toContain('Premium analysis for subscribers');
    expect(gate).toMatch(/<a class="gn-btn" href="\/plans">Ver planes/);
    expect(gate).toMatch(/<a [^>]*href="\/">Volver al inicio/);
    expect(res.text).not.toContain('Secret premium body');
    expect(res.text).not.toContain('class="gn-article-body"');
  });

  it('still redirects anonymous visitors to the login page', async () => {
    const res = await request(app).get(`/news/${ids.premium}`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login');
  });
});

describe('plans', () => {
  it('compares the real plans with their price and summary, with the page header and one CTA each', async () => {
    const html = mainOf(await get('/plans'));
    expect(html).toContain('class="gn-page-header"');
    expect(html).toMatch(/<h1 id="plans-title"/);
    const blocks = [...html.matchAll(/<article[^>]*class="gn-plan[^"]*"[\s\S]*?<\/article>/g)].map((m) => m[0]);
    expect(blocks).toHaveLength(3);
    for (const name of ['Gratis', 'Estándar', 'Premium']) expect(blocks.some((b) => b.includes(`>${name}</h2>`))).toBe(true);
    for (const plan of plans) {
      const label = plan.priceUsd === 0 ? 'Gratis' : `USD ${plan.priceUsd.toFixed(2)} / mes`;
      expect(blocks.join(''), label).toContain(label);
    }
    for (const block of blocks) {
      expect(block).toMatch(/class="gn-plan-price"/);
      expect(block).toMatch(/<a class="gn-btn[^"]*" href="\/register">Elegir /);
    }
    expect(html).not.toContain('Tu plan actual');
  });

  it('accents the premium plan with a text label and the yellow modifier', async () => {
    const html = mainOf(await get('/plans'));
    const premium = [...html.matchAll(/<article[^>]*class="gn-plan[^"]*"[\s\S]*?<\/article>/g)].map((m) => m[0]).find((b) => b.includes('>Premium</h2>'))!;
    expect(premium).toContain('gn-plan--featured');
    expect(premium).toContain('Recomendado');
  });

  it('labels the signed-in plan with text, exactly once, and offers no CTA on it', async () => {
    const agent = await loginAsNewUser(app, pool, { plan: 'standard' });
    const html = mainOf((await agent.get('/plans')).text);
    const blocks = [...html.matchAll(/<article[^>]*class="gn-plan[^"]*"[\s\S]*?<\/article>/g)].map((m) => m[0]);
    const current = blocks.filter((b) => b.includes('Tu plan actual'));
    expect(current).toHaveLength(1);
    expect(current[0]).toContain('>Estándar</h2>');
    expect(current[0]).toContain('gn-plan--current');
    expect(current[0]).toContain('aria-current="true"');
    expect(current[0]).not.toContain('href="/register"');
    expect(blocks.filter((b) => b.includes('href="/register"'))).toHaveLength(2);
  });
});

describe('login', () => {
  it('has the page header, a visible label per field and every original attribute', async () => {
    const html = mainOf(await get('/login'));
    expect(html).toContain('class="gn-page-header"');
    expect(html).toMatch(/<form[^>]*method="post"[^>]*action="\/login"|<form[^>]*action="\/login"[^>]*method="post"/);
    expect(html).toMatch(/<label for="email" class="form-label">Correo electrónico<\/label>/);
    expect(html).toMatch(/<label for="password" class="form-label">Contraseña<\/label>/);
    expect(html).toMatch(/<input type="email"[^>]*id="email" name="email"[^>]*autocomplete="username" required>/);
    expect(html).toMatch(/<input type="password"[^>]*id="password" name="password"[^>]*autocomplete="current-password" required>/);
    expect(html).toContain('href="/register"');
    expect(html).not.toContain('aria-invalid');
    expect(html).not.toContain('role="alert"');
  });

  it('shows the error inside the form, linked to both fields, and keeps the typed email', async () => {
    const res = await request(app).post('/login').type('form').send({ email: 'ghost@example.com', password: 'Secret123' });
    expect(res.status).toBe(401);
    const html = mainOf(res.text);
    const form = blockOf(html, 'form', 'gn-form');
    expect(form).toMatch(/<div class="gn-form-error" id="login-error" role="alert">[\s\S]*Credenciales inválidas/);
    expect((form.match(/aria-invalid="true"/g) ?? []).length).toBe(2);
    expect((form.match(/aria-describedby="login-error"/g) ?? []).length).toBe(2);
    expect(form).toContain('value="ghost@example.com"');
  });
});

describe('register', () => {
  const invalid = () => request(app).post('/register').type('form').send({ name: '', email: 'not-an-email', password: 'x', role: 'client', plan_id: String(plans[0]!.id) });

  it('keeps every field, role and plan control and shows a visible label for each', async () => {
    const html = mainOf(await get('/register'));
    expect(html).toContain('class="gn-page-header"');
    expect(html).toMatch(/action="\/register"/);
    for (const field of ['name', 'email', 'password']) expect(html).toMatch(new RegExp(`<label for="${field}" class="form-label">`));
    expect(html).toMatch(/<input[^>]*type="password"[^>]*id="password" name="password"[^>]*autocomplete="new-password" required>/);
    expect((html.match(/name="role"/g) ?? []).length).toBe(2);
    expect((html.match(/name="plan_id"/g) ?? []).length).toBe(3);
    expect(html).toContain('<legend');
    expect(html).toContain('Mínimo 8 caracteres, con al menos una letra y un número.');
    expect(html).not.toContain('aria-invalid');
  });

  it('puts each field error next to its field, associated with aria-describedby and aria-invalid', async () => {
    const res = await invalid();
    expect(res.status).toBe(400);
    const html = mainOf(res.text);
    expect(html).toMatch(/<div class="gn-form-error" id="register-error" role="alert">[\s\S]*Revisa los campos marcados\./);
    for (const field of ['name', 'email']) {
      expect(html, field).toMatch(new RegExp(`<input[^>]*id="${field}" name="${field}"[^>]*aria-invalid="true"[^>]*aria-describedby="${field}-error"`));
      expect(html, field).toMatch(new RegExp(`<div class="invalid-feedback d-block" id="${field}-error">`));
    }
    expect(html).toMatch(/<input[^>]*id="password" name="password"[^>]*aria-invalid="true"[^>]*aria-describedby="password-hint password-error"/);
    expect(html).toMatch(/id="password-hint"/);
    expect(html).toMatch(/id="password-error"/);
  });

  it('shows a service-level error (duplicate email) in the form alert without marking fields', async () => {
    const body = { name: 'Ana Perez', email: 'dup-r3@example.com', password: 'Secret123', role: 'client', plan_id: String(plans[0]!.id) };
    await request(app).post('/register').type('form').send(body);
    const res = await request(app).post('/register').type('form').send(body);
    expect(res.status).toBe(409);
    const html = mainOf(res.text);
    expect(html).toMatch(/id="register-error" role="alert"/);
    expect(html).not.toContain('aria-invalid');
    expect(html).toContain('value="dup-r3@example.com"');
  });
});

describe('error page', () => {
  it('shows the status as a display number on a flat colour block with the message and a home link', async () => {
    const res = await request(app).get('/does-not-exist').set('Accept', 'text/html');
    expect(res.status).toBe(404);
    const html = mainOf(res.text);
    const block = blockOf(html, 'section', 'gn-error');
    expect(block).toMatch(/<p class="gn-error-code" aria-hidden="true">404<\/p>/);
    expect(block).toMatch(/<h1 id="error-title"[^>]*>No encontramos esa página<\/h1>/);
    expect(block).toMatch(/<p class="gn-error-message">/);
    expect(block).toMatch(/<a class="gn-btn[^"]*" href="\/">Volver al inicio/);
    expect(block).toContain('aria-labelledby="error-title"');
    expect(html).toContain('Error 404');
  });
});

describe('theme.css content views', () => {
  it('defines a labelled section with the new components', () => {
    expect(CSS).toContain('Content views (R3)');
    for (const selector of ['.gn-page-header', '.gn-page-lead', '.gn-article-title', '.gn-article-media', '.gn-keywords', '.gn-map-panel', '.gn-gate', '.gn-plan', '.gn-plan--current', '.gn-plan--featured', '.gn-auth', '.gn-form-error', '.gn-error', '.gn-error-code']) {
      expect(CSS, selector).toContain(selector);
    }
  });

  it('drops the legacy plan, ribbon and auth card rules that no view uses any more', () => {
    for (const selector of ['.gn-auth-card', '.gn-plan-featured', '.gn-ribbon']) expect(CSS, selector).not.toContain(selector);
  });

  it('keeps the reading measure between 65 and 75 characters', () => {
    const rule = /\.gn-article-body[^{]*\{[^}]*max-width:\s*(\d+)ch/.exec(CSS);
    expect(rule).not.toBeNull();
    expect(Number(rule![1])).toBeGreaterThanOrEqual(65);
    expect(Number(rule![1])).toBeLessThanOrEqual(75);
  });

  it('never tilts a headline or a form', () => {
    expect(CSS).not.toMatch(/\.gn-(?:article-title|plan|auth|form|gate|error)[^{]*\{[^}]*rotate\(/);
  });
});
