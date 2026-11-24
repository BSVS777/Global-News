import type { Express } from 'express';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { loginAsAdmin, loginAsNewUser } from './helpers/session';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

let pool: Pool;
let app: Express;

beforeAll(async () => {
  pool = await createTestPool();
  app = buildTestApp(pool);
});

afterAll(async () => {
  await pool.end();
});

/** Returns only the <nav class="navbar"> block so assertions cannot match page content. */
function navbarOf(html: string): string {
  const match = /<nav[^>]*class="[^"]*navbar[^"]*"[\s\S]*?<\/nav>/.exec(html);
  if (!match) throw new Error('No navbar found in the response');
  return match[0];
}

function footerOf(html: string): string {
  const match = /<footer[\s\S]*?<\/footer>/.exec(html);
  if (!match) throw new Error('No footer found in the response');
  return match[0];
}

describe('shared layout', () => {
  it('sets a document title, viewport, favicon and a skip link on every page', async () => {
    const res = await request(app).get('/plans');
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/<title>[^<]*GlobalNews<\/title>/);
    expect(res.text).toContain('name="viewport"');
    expect(res.text).toMatch(/<link[^>]+rel="icon"[^>]+logo-mark\.svg/);
    expect(res.text).toMatch(/<a[^>]+class="[^"]*skip-link[^"]*"[^>]+href="#main"/);
    expect(res.text).toMatch(/<main[^>]+id="main"/);
    expect(res.text).toContain('/css/theme.css');
  });

  it('renders the logo with alt text in the navbar and the footer', async () => {
    const res = await request(app).get('/');
    expect(navbarOf(res.text)).toMatch(/<img[^>]+src="\/img\/logo\.svg"[^>]+alt="GlobalNews"/);
    expect(footerOf(res.text)).toMatch(/<img[^>]+src="\/img\/logo-light\.svg"[^>]+alt="GlobalNews"/);
    expect(navbarOf(res.text)).toMatch(/aria-label="GlobalNews, ir al inicio"/);
  });

  it('shows a search box and the plans link in the navbar for everyone', async () => {
    const nav = navbarOf((await request(app).get('/')).text);
    expect(nav).toMatch(/<form[^>]+action="\/"[^>]+role="search"/);
    expect(nav).toContain('name="q"');
    expect(nav).toContain('href="/plans"');
    expect(nav).toContain('navbar-toggler');
  });

  it('offers Ingresar and Registrarse to anonymous visitors only', async () => {
    const nav = navbarOf((await request(app).get('/')).text);
    expect(nav).toContain('href="/login"');
    expect(nav).toContain('href="/register"');
    expect(nav).not.toContain('action="/logout"');
    expect(nav).not.toContain('/ads/mine');
    expect(nav).not.toContain('href="/admin"');
  });

  it('shows Mi cuenta and Salir to a client', async () => {
    const agent = await loginAsNewUser(app, pool, { role: 'client' });
    const nav = navbarOf((await agent.get('/')).text);
    expect(nav).toContain('Mi cuenta');
    expect(nav).toContain('action="/logout"');
    expect(nav).not.toContain('href="/login"');
    expect(nav).not.toContain('/ads/mine');
  });

  it('shows Mis anuncios, Paquetes and Salir to an advertiser', async () => {
    const agent = await loginAsNewUser(app, pool, { role: 'advertiser' });
    const nav = navbarOf((await agent.get('/')).text);
    expect(nav).toContain('href="/ads/mine"');
    expect(nav).toContain('href="/ads/packages"');
    expect(nav).toContain('action="/logout"');
    expect(nav).not.toContain('href="/admin"');
  });

  it('shows Panel and Salir to an admin', async () => {
    const agent = await loginAsAdmin(app);
    const nav = navbarOf((await agent.get('/')).text);
    expect(nav).toContain('href="/admin"');
    expect(nav).toContain('action="/logout"');
    expect(nav).not.toContain('/ads/mine');
  });

  it('marks the current section as active', async () => {
    const nav = navbarOf((await request(app).get('/plans')).text);
    expect(nav).toMatch(/class="nav-link active"[^>]*href="\/plans"|href="\/plans"[^>]*class="nav-link active"/);
    expect(nav).toContain('aria-current="page"');
  });

  it('includes the weather and exchange-rate widgets on the home page only', async () => {
    const home = (await request(app).get('/')).text;
    expect(home).toContain('data-widget="weather"');
    expect(home).toContain('data-widget="fx"');
    expect(home).toMatch(/<script[^>]+type="module"[^>]+src="\/js\/widgets\.js"/);
    expect(home).toContain('Usar mi ubicación');
    expect((await request(app).get('/plans')).text).not.toContain('data-widget=');
  });

  it('renders the error page inside the shared layout', async () => {
    const res = await request(app).get('/does-not-exist').set('Accept', 'text/html');
    expect(res.status).toBe(404);
    expect(res.text).toMatch(/<title>[^<]*404[^<]*GlobalNews<\/title>/);
    expect(navbarOf(res.text)).toContain('navbar-brand');
    expect(footerOf(res.text)).toContain('logo-light.svg');
  });
});
