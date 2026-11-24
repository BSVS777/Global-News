// Generates the screenshots used by docs/manual-usuario.md.
//
// It starts nothing by itself: run `npm run demo` first (http://localhost:3000) and then
//   node scripts/screenshots.mjs
// It drives the installed Microsoft Edge (headless) through playwright-core, logs in with the
// demo credentials of each role and saves PNG files into docs/screenshots/.
//
// Environment overrides: BASE_URL (default http://localhost:3000), EDGE_PATH.
// It registers a throw-away client, creates one news item and one ad in the in-memory demo data,
// so run it against a freshly started `npm run demo`.
import { mkdir, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const EDGE_PATH = process.env.EDGE_PATH ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'screenshots');

const DESKTOP = { width: 1366, height: 850 };
const MOBILE = { width: 390, height: 844 };

const ADMIN = { email: 'admin@globalnews.test', password: 'Admin123!' };
const READER = { email: 'lector@globalnews.test', password: 'Lector123!' };
const ADVERTISER = { email: 'anunciante@globalnews.test', password: 'Anunciante123!' };

const report = { weather: 'not checked', fx: 'not checked', mapTiles: 'not checked', problems: [] };

function watch(page, label) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') report.problems.push(`[${label}] console: ${msg.text().slice(0, 160)}`);
  });
  page.on('requestfailed', (request) => {
    report.problems.push(`[${label}] request failed: ${request.url().slice(0, 120)} (${request.failure()?.errorText ?? '?'})`);
  });
}

async function settle(page, ms = 600) {
  await page.waitForLoadState('load').catch(() => {});
  await page.waitForTimeout(ms);
}

async function shot(page, name, { full = true } = {}) {
  await settle(page, 300);
  await page.screenshot({ path: path.join(OUT_DIR, `${name}.png`), fullPage: full });
  console.log(`saved ${name}.png`);
}

async function login(page, { email, password }) {
  await page.goto('/login');
  await page.fill('#email', email);
  await page.fill('#password', password);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== '/login'),
    page.click('form[action="/login"] button[type="submit"]'),
  ]);
}

/** Waits until both home widgets left the loading skeleton and records what they ended up showing. */
async function waitForWidgets(page) {
  await page.waitForFunction(() => document.querySelectorAll('[data-widget] .gn-skeleton').length === 0, null, { timeout: 12000 }).catch(() => {});
  const states = await page.$$eval('[data-widget]', (roots) =>
    roots.map((root) => ({
      name: root.getAttribute('data-widget'),
      state: root.querySelector('.gn-widget-error') ? 'ERROR' : root.querySelector('.gn-skeleton') ? 'LOADING' : 'DATA',
      text: (root.querySelector('[data-widget-body]')?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120),
    })),
  );
  for (const widget of states) report[widget.name] = `${widget.state}: ${widget.text}`;
}

async function waitForMap(page) {
  const loaded = await page.waitForSelector('.leaflet-tile-loaded', { timeout: 10000 }).then(() => true).catch(() => false);
  report.mapTiles = loaded ? 'OpenStreetMap tiles loaded' : 'tiles NOT loaded (offline or blocked?)';
  await page.waitForTimeout(400);
}

async function makeCoverImage(browser) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(
    '<body style="margin:0;width:1200px;height:630px;background:linear-gradient(135deg,#0B3A5C,#B93C0A);color:#fff;' +
      'font:700 72px Georgia,serif;display:flex;align-items:center;justify-content:center;text-align:center">' +
      'GlobalNews<br>Portada de ejemplo</body>',
  );
  const buffer = await page.screenshot({ type: 'png' });
  await page.close();
  return buffer;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  for (const file of await readdir(OUT_DIR)) if (file.endsWith('.png')) await unlink(path.join(OUT_DIR, file));

  const browser = await chromium.launch({ executablePath: EDGE_PATH, headless: true });
  const desktop = { baseURL: BASE_URL, viewport: DESKTOP, locale: 'es-CR', timezoneId: 'America/Costa_Rica' };
  const cover = await makeCoverImage(browser);

  // ------------------------------------------------------------------ visitor / client
  {
    const ctx = await browser.newContext(desktop);
    const page = await ctx.newPage();
    watch(page, 'visitor');

    await page.goto('/');
    await waitForWidgets(page);
    await shot(page, '01-inicio-widgets');

    await page.goto('/?q=energ');
    await shot(page, '02-busqueda');

    await page.goto('/');
    await page.click('.gn-chips a:has-text("Technology")');
    await shot(page, '03-filtro-categoria');

    // A public news item with a location, found through the JSON API.
    const list = await (await ctx.request.get('/api/news?pageSize=50')).json();
    let mapId = null;
    let premiumId = null;
    for (const item of list.items) {
      if (item.isPremium && premiumId === null) premiumId = item.id;
      if (!item.isPremium && mapId === null) {
        const html = await (await ctx.request.get(`/news/${item.id}`)).text();
        if (html.includes('id="news-map"')) mapId = item.id;
      }
    }
    if (mapId === null) throw new Error('No public news item with a map was found');
    await page.goto(`/news/${mapId}`);
    await waitForMap(page);
    await shot(page, '04-detalle-mapa');

    // Registration: show the plan selection, then register on the free plan.
    await page.goto('/register');
    await page.fill('#name', 'Ana Lectora');
    await page.fill('#email', `ana.lectora@example.com`);
    await page.fill('#password', 'Lectura2026');
    await page.check('#plan-2');
    await shot(page, '05-registro-plan');
    await page.check('#plan-1');
    await Promise.all([page.waitForURL((url) => url.pathname !== '/register'), page.click('form[action="/register"] button[type="submit"]')]);

    // The new client (free plan) is signed in: home with locked premium items, then the 403 page and a 404.
    await page.goto('/');
    await shot(page, '08-inicio-premium-bloqueado');
    if (premiumId !== null) {
      await page.goto(`/news/${premiumId}`);
      await shot(page, '09-premium-requerido', { full: false });
    }
    await page.goto('/news/999999');
    await shot(page, '10-error-404', { full: false });

    await ctx.clearCookies();
    await page.goto('/login');
    await shot(page, '06-login', { full: false });
    await page.goto('/plans');
    await shot(page, '07-planes');
    await ctx.close();

    // Subscriber (plan Estandar) reads the premium article.
    const readerCtx = await browser.newContext(desktop);
    const reader = await readerCtx.newPage();
    watch(reader, 'reader');
    await login(reader, READER);
    if (premiumId !== null) {
      await reader.goto(`/news/${premiumId}`);
      await shot(reader, '11-premium-acceso');
    }
    await readerCtx.close();
  }

  // ------------------------------------------------------------------ mobile
  {
    const ctx = await browser.newContext({ ...desktop, viewport: MOBILE, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    watch(page, 'mobile');
    await page.goto('/');
    await waitForWidgets(page);
    await shot(page, 'm01-inicio-movil', { full: false });
    await page.click('.navbar-toggler');
    await page.waitForTimeout(500);
    await shot(page, 'm02-menu-movil', { full: false });
    const list = await (await ctx.request.get('/api/news?pageSize=50')).json();
    const first = list.items.find((item) => !item.isPremium);
    await page.goto(`/news/${first.id}`);
    await shot(page, 'm03-detalle-movil', { full: false });
    await ctx.close();
  }

  // ------------------------------------------------------------------ advertiser: create + pay
  const adv = await browser.newContext(desktop);
  const advPage = await adv.newPage();
  watch(advPage, 'advertiser');
  await login(advPage, ADVERTISER);
  await advPage.goto('/ads/packages');
  await shot(advPage, '20-paquetes');
  await advPage.locator('[data-ad-package]').nth(1).getByRole('link', { name: 'Elegir este paquete' }).click();
  await advPage.waitForURL(/\/ads\/new/);
  await advPage.fill('#title', 'Panadería La Espiga');
  await advPage.fill('#body', 'Pan artesanal y repostería fresca todos los días. Pedidos especiales para eventos y entrega a domicilio.');
  await advPage.fill('#contact_email', 'pedidos@laespiga.example.com');
  await advPage.fill('#contact_phone', '+506 2255 1100');
  await advPage.fill('#website', 'https://laespiga.example.com');
  await shot(advPage, '21-anuncio-formulario');
  await Promise.all([advPage.waitForURL(/\/ads\/\d+\/pay/), advPage.click('form[action="/ads/new"] button[type="submit"]')]);
  const adId = advPage.url().match(/\/ads\/(\d+)\/pay/)[1];
  await shot(advPage, '22-pago');
  await advPage.fill('#card_holder', 'ROSA MORA');
  await advPage.fill('#card_number', '4000 0000 0000 0002');
  await advPage.fill('#expiry', '12/30');
  await advPage.fill('#cvc', '123');
  await advPage.click('form[action$="/pay"] button[type="submit"]');
  await settle(advPage);
  await shot(advPage, '23-pago-rechazado');
  await advPage.fill('#card_number', '4242 4242 4242 4242');
  await advPage.fill('#cvc', '123');
  await Promise.all([advPage.waitForURL(new RegExp(`/ads/${adId}$`)), advPage.click('form[action$="/pay"] button[type="submit"]')]);
  await shot(advPage, '24-anuncio-pagado');
  await advPage.goto('/ads/mine');
  await shot(advPage, '25-mis-anuncios');

  // ------------------------------------------------------------------ administrator
  const adm = await browser.newContext(desktop);
  const admin = await adm.newPage();
  watch(admin, 'admin');
  await login(admin, ADMIN);
  await shot(admin, '30-admin-panel');

  await admin.goto('/admin/news');
  await shot(admin, '31-admin-noticias');

  await admin.goto('/admin/news/new');
  await admin.fill('#title', 'Nuevo parque solar abastece a 20 mil hogares');
  await admin.fill(
    '#content',
    'La planta, ubicada en la provincia de Guanacaste, producirá energía limpia para más de veinte mil hogares.\n\nEl proyecto generó 300 empleos durante su construcción.',
  );
  await admin.selectOption('#category_id', { label: 'Economy' });
  await admin.fill('#keywords', 'energía, solar, empleo');
  await admin.setInputFiles('#cover', { name: 'portada.png', mimeType: 'image/png', buffer: cover });
  await admin.fill('#latitude', '10.6345');
  await admin.fill('#longitude', '-85.4377');
  await admin.dispatchEvent('#longitude', 'change');
  await admin.fill('#location_name', 'Liberia, Guanacaste');
  await waitForMap(admin);
  await shot(admin, '32-admin-noticia-formulario');
  await Promise.all([admin.waitForURL((url) => url.pathname === '/admin/news'), admin.click('form[action="/admin/news/new"] button[type="submit"]')]);
  await shot(admin, '33-admin-noticia-creada');

  await admin.goto('/admin/categories');
  await shot(admin, '34-admin-categorias');
  await admin.goto('/admin/categories/new');
  await admin.fill('#name', 'Salud');
  await admin.fill('#description', 'Bienestar, medicina y salud pública');
  await shot(admin, '35-admin-categoria-formulario', { full: false });

  await admin.goto('/admin/ads');
  await shot(admin, '36-admin-anuncios');
  await admin.goto(`/admin/ads/${adId}`);
  await admin.fill('#review_note', 'Falta indicar el horario de atención. Corrige el texto y vuelve a enviarlo.');
  await shot(admin, '37-admin-anuncio-revision');
  await admin.click('form[action$="/reject"] button[type="submit"]');
  await admin.waitForSelector('.alert-success');
  await shot(admin, '38-admin-anuncio-rechazado');
  // Approve the demo ad that was already paid (id 1) so the home page shows it.
  await admin.goto('/admin/ads/1');
  await admin.click('form[action$="/approve"] button[type="submit"]');
  await admin.waitForSelector('.alert-success');
  await shot(admin, '39-admin-anuncio-aprobado');
  await adm.close();

  // ------------------------------------------------------------------ advertiser: rejected, edit
  await advPage.goto(`/ads/${adId}`);
  await shot(advPage, '26-anuncio-rechazado');
  await advPage.goto(`/ads/${adId}/edit`);
  await advPage.fill('#body', 'Pan artesanal y repostería fresca todos los días, de 6:00 a 19:00. Pedidos especiales para eventos y entrega a domicilio.');
  await shot(advPage, '27-anuncio-editar');
  await Promise.all([advPage.waitForURL(new RegExp(`/ads/${adId}$`)), advPage.click('form[action$="/edit"] button[type="submit"]')]);
  await shot(advPage, '28-anuncio-reenviado');
  await adv.close();

  await browser.close();

  console.log('\n--- environment report ---');
  console.log(`weather widget : ${report.weather}`);
  console.log(`exchange widget: ${report.fx}`);
  console.log(`map            : ${report.mapTiles}`);
  const unique = [...new Set(report.problems)];
  console.log(`console/network problems (${unique.length}):`);
  for (const line of unique.slice(0, 25)) console.log(`  ${line}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
