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
    // The masthead is black, so it uses the light variant of the official logo.
    expect(navbarOf(res.text)).toMatch(/<img[^>]+src="\/img\/logo-light\.svg"[^>]+alt="GlobalNews"/);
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

/** Everything between <body> and the first element after the skip link, to check ordering. */
function bodyOf(html: string): string {
  const match = /<body[^>]*>([\s\S]*)<\/body>/.exec(html);
  if (!match || !match[1]) throw new Error('No body found in the response');
  return match[1];
}

describe('Bold Editorial shell', () => {
  it('does not load web fonts from a CDN and keeps Bootstrap with its integrity hash', async () => {
    const html = (await request(app).get('/')).text;
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
    expect(html).toMatch(/<link[^>]+bootstrap@5\.3\.3[^>]+integrity="sha384-/);
  });

  it('uses the ink colour as the browser theme colour', async () => {
    expect((await request(app).get('/plans')).text).toMatch(/<meta name="theme-color" content="#111111">/);
  });

  it('keeps the skip link as the first focusable element and the stylesheet link', async () => {
    const body = bodyOf((await request(app).get('/plans')).text);
    const firstFocusable = /<(a|button|input)\b[^>]*>/.exec(body);
    expect(firstFocusable?.[0]).toMatch(/class="[^"]*skip-link[^"]*"[^>]+href="#main"/);
  });

  it.each(['/', '/plans', '/login', '/register'])('renders the edition bar with a real date on %s', async (path) => {
    const html = (await request(app).get(path)).text;
    const bar = /<div class="gn-edition"[\s\S]*?<\/div>\s*<\/div>/.exec(html);
    expect(bar, 'edition bar').not.toBeNull();
    expect(bar?.[0]).toContain('INFORMACIÓN SIN RUIDO');
    const date = /<time datetime="(\d{4})-(\d{2})-(\d{2})">([^<]+)<\/time>/.exec(bar?.[0] ?? '');
    expect(date, 'dated <time>').not.toBeNull();
    const today = new Date();
    expect(Math.abs(Date.UTC(Number(date?.[1]), Number(date?.[2]) - 1, Number(date?.[3])) - today.getTime())).toBeLessThan(2 * 24 * 3600 * 1000);
    expect(date?.[4]).toContain(String(date?.[1]));
    expect(bar?.[0]).not.toMatch(/prototipo|demo|muestra/i);
    // After the masthead, before the page content.
    expect(html.indexOf('gn-edition')).toBeGreaterThan(html.indexOf('</nav>'));
    expect(html.indexOf('gn-edition')).toBeLessThan(html.indexOf('<main'));
  });

  it('renders the edition bar on the error page too', async () => {
    const res = await request(app).get('/does-not-exist').set('Accept', 'text/html');
    expect(res.text).toContain('gn-edition');
  });

  it('puts an accessible theme toggle in the masthead and loads theme.js', async () => {
    const html = (await request(app).get('/')).text;
    const toggle = /<button[^>]*id="theme-toggle"[^>]*>/.exec(navbarOf(html));
    expect(toggle, 'toggle button in navbar').not.toBeNull();
    expect(toggle?.[0]).toMatch(/aria-pressed="false"/);
    expect(toggle?.[0]).toMatch(/aria-label="Activar modo oscuro"/);
    expect(toggle?.[0]).toMatch(/type="button"/);
    expect(html).toMatch(/<script[^>]+src="\/js\/theme\.js"/);
  });

  it('sets the theme before first paint with an inline script in <head>', async () => {
    const html = (await request(app).get('/')).text;
    const head = /<head>([\s\S]*?)<\/head>/.exec(html)?.[1] ?? '';
    const inline = /<script>([\s\S]*?)<\/script>/.exec(head)?.[1] ?? '';
    expect(inline).toContain('gn-theme');
    expect(inline).toContain('data-theme');
    expect(inline).toContain('prefers-color-scheme');
    expect(head.indexOf('<script>')).toBeLessThan(head.indexOf('/css/theme.css'));
    expect(html).toMatch(/<html lang="es" data-theme="light" data-bs-theme="light">/);
  });

  it('serves theme.js as JavaScript', async () => {
    const res = await request(app).get('/js/theme.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect(res.text).toContain('gn-theme');
  });

  it('shows the role-specific account links in the footer', async () => {
    const anon = footerOf((await request(app).get('/')).text);
    expect(anon).toContain('href="/login"');
    expect(anon).toContain('href="/register"');
    expect(anon).toContain('Proyecto académico');

    const client = footerOf((await (await loginAsNewUser(app, pool, { role: 'client' })).get('/')).text);
    expect(client).toContain('href="/dashboard"');
    expect(client).not.toContain('href="/login"');

    const advertiser = footerOf((await (await loginAsNewUser(app, pool, { role: 'advertiser' })).get('/')).text);
    expect(advertiser).toContain('href="/ads/mine"');
    expect(advertiser).toContain('href="/ads/packages"');

    const admin = footerOf((await (await loginAsAdmin(app)).get('/')).text);
    expect(admin).toContain('href="/admin"');
  });

  it('keeps the footer and masthead brand links with an accessible name', async () => {
    const html = (await request(app).get('/')).text;
    expect(footerOf(html)).toMatch(/aria-label="GlobalNews, ir al inicio"/);
    expect(footerOf(html)).toMatch(/<h2[^>]*>Explorar<\/h2>/);
  });

  it('always lists the login link for visitors, outside the collapsible menu', async () => {
    const nav = navbarOf((await request(app).get('/')).text);
    const collapse = /<div class="[^"]*navbar-collapse[^"]*"[\s\S]*?<\/form>/.exec(nav)?.[0] ?? '';
    expect(nav).toContain('href="/login"');
    expect(collapse).not.toContain('href="/login"');
    expect(collapse).not.toContain('href="/register"');
  });
});

describe('flash alerts', () => {
  const flashCookie = (type: string, message: string) => `flash=${encodeURIComponent(JSON.stringify({ type, message }))}`;

  it.each([
    ['success', 'Éxito'],
    ['danger', 'Error'],
  ])('labels a %s message with text, not only colour', async (type, label) => {
    const html = (await request(app).get('/plans').set('Cookie', flashCookie(type, 'Mensaje de prueba'))).text;
    const alert = /<div class="alert [^"]*"[\s\S]*?<button[\s\S]*?<\/div>/.exec(html)?.[0] ?? '';
    expect(alert).toContain(`alert-${type}`);
    expect(alert).toMatch(/role="alert"/);
    expect(alert).toMatch(new RegExp(`<strong class="gn-alert-label">${label}</strong>`));
    expect(alert).toContain('Mensaje de prueba');
    expect(alert).toMatch(/aria-label="Cerrar"/);
  });
});
