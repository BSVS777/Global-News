/**
 * DEMO MODE - for demos and screenshots only. NEVER use this in production.
 *
 * Boots the real application (`createApp`) on top of an in-memory PostgreSQL emulation (pg-mem),
 * so the portal can be shown on a machine without PostgreSQL or Docker. All data is lost when the
 * process stops, the JWT secret below is public, and the credentials printed on start are well known.
 * pg-mem is a devDependency and this file is excluded from the production build (tsconfig.build.json).
 *
 * Run with: npm run demo
 */
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { DataType, newDb } from 'pg-mem';
import type { Pool } from 'pg';
import { createApp } from './app';
import { initDatabase, SEED_ADMIN } from './db/init';

const PORT = Number(process.env.PORT ?? 3000);
// Public, fixed secret (>= 32 chars): acceptable only because this process never holds real data.
const DEMO_JWT_SECRET = 'demo-only-secret-do-not-use-in-production-0123456789';
const UPLOADS_DIR = path.resolve(__dirname, 'public', 'uploads');

const DEMO_USERS = {
  client: { name: 'Lucía Lectora', email: 'lector@globalnews.test', password: 'Lector123!', plan: 'standard' },
  advertiser: { name: 'Café Montaña', email: 'anunciante@globalnews.test', password: 'Anunciante123!', plan: 'free' },
} as const;

function createDemoPool(): Pool {
  const db = newDb();
  // pg-mem lacks strpos, which the news search relies on; same semantics as PostgreSQL.
  db.public.registerFunction({
    name: 'strpos',
    args: [DataType.text, DataType.text],
    returns: DataType.integer,
    implementation: (haystack: string, needle: string) => haystack.indexOf(needle) + 1,
  });
  const { Pool: MemPool } = db.adapters.createPg();
  return new MemPool() as Pool;
}

async function insertUser(pool: Pool, user: { name: string; email: string; password: string }, role: string, plan: string): Promise<number> {
  const res = await pool.query<{ id: number }>(
    `INSERT INTO users (name, email, password_hash, role_id, plan_id)
     VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = $4), (SELECT id FROM plans WHERE name = $5))
     RETURNING id`,
    [user.name, user.email, await bcrypt.hash(user.password, 8), role, plan],
  );
  return res.rows[0]!.id;
}

const DEMO_NEWS: ReadonlyArray<{ title: string; body: string; slug: string; premium: boolean; place?: [number, number, string] }> = [
  {
    title: 'Costa Rica estrena su primera red de buses eléctricos interurbanos',
    body: 'La nueva red conectará San José con las principales ciudades del país y reducirá las emisiones del transporte público.\n\nLas autoridades estiman que el sistema transportará más de 40 mil personas al día durante el primer año.',
    slug: 'world',
    premium: false,
    place: [9.9281, -84.0907, 'San José, Costa Rica'],
  },
  {
    title: 'Cumbre regional acuerda un plan conjunto de energías renovables',
    body: 'Ocho países firmaron un compromiso para duplicar la capacidad solar y eólica antes de 2035, con financiamiento compartido.',
    slug: 'world',
    premium: false,
  },
  {
    title: 'Informe especial: las rutas comerciales que cambiarán la economía de la región',
    body: 'Un análisis a fondo de los corredores logísticos, los puertos en expansión y los costos de transporte que definirán los próximos diez años.\n\nContenido exclusivo para suscriptores.',
    slug: 'world',
    premium: true,
  },
  {
    title: 'Una nueva herramienta de código abierto acelera el desarrollo web',
    body: 'El proyecto promete compilaciones hasta tres veces más rápidas y una configuración mínima para equipos pequeños.',
    slug: 'technology',
    premium: false,
    place: [37.7749, -122.4194, 'San Francisco, EE. UU.'],
  },
  {
    title: 'Inteligencia artificial en las aulas: lo que dicen los primeros resultados',
    body: 'Un estudio con 12 mil estudiantes muestra mejoras en comprensión lectora cuando los docentes combinan tutorías humanas y asistentes digitales.',
    slug: 'technology',
    premium: false,
  },
  {
    title: 'Análisis premium: el futuro de los chips y la cadena de suministro',
    body: 'Fabricantes, gobiernos y startups compiten por una industria clave. Revisamos escenarios, riesgos y oportunidades.',
    slug: 'technology',
    premium: true,
  },
  {
    title: 'El equipo local gana el campeonato en tiempo extra',
    body: 'Un gol en el último minuto selló el título tras una final que mantuvo a miles de aficionados de pie hasta el pitazo final.',
    slug: 'sports',
    premium: false,
  },
];

async function seedDemoContent(pool: Pool): Promise<void> {
  const adminId = (await pool.query<{ id: number }>('SELECT id FROM users WHERE email = $1', [SEED_ADMIN.email])).rows[0]!.id;
  const clientId = await insertUser(pool, DEMO_USERS.client, 'client', DEMO_USERS.client.plan);
  void clientId;
  const advertiserId = await insertUser(pool, DEMO_USERS.advertiser, 'advertiser', DEMO_USERS.advertiser.plan);

  for (const item of DEMO_NEWS) {
    await pool.query(
      `INSERT INTO news (title, body, latitude, longitude, location_name, is_premium, category_id, author_id)
       VALUES ($1, $2, $3, $4, $5, $6, (SELECT id FROM categories WHERE slug = $7), $8)`,
      [item.title, item.body, item.place?.[0] ?? null, item.place?.[1] ?? null, item.place?.[2] ?? null, item.premium, item.slug, adminId],
    );
  }

  const packageId = async (name: string): Promise<number> =>
    (await pool.query<{ id: number }>('SELECT id FROM ad_packages WHERE name = $1', [name])).rows[0]!.id;

  // One ad waiting for review (paid, so the admin can approve it) and one already live on the home page.
  await pool.query(
    `INSERT INTO ad_submissions (advertiser_id, package_id, type, title, description, contact_email, contact_phone,
                                 status, payment_status, card_last4, amount_usd, paid_at)
     VALUES ($1, $2, 'business', 'Café Montaña: tostado artesanal', 'Café de altura tostado cada semana. Visítanos en Heredia o pide a domicilio.',
             'hola@cafemontana.test', '+506 2222 3333', 'pending', 'paid', '4242', 39.99, now())`,
    [advertiserId, await packageId('Plus')],
  );
  await pool.query(
    `INSERT INTO ad_submissions (advertiser_id, package_id, type, title, description, link_url, product_price_usd,
                                 status, payment_status, card_last4, amount_usd, paid_at, ends_at, reviewed_by, reviewed_at)
     VALUES ($1, $2, 'product', 'Molino manual de café', 'Molino de acero inoxidable con ajuste de grosor para espresso y filtrado.',
             'https://example.com/molino', 54.9, 'approved', 'paid', '4242', 69.99, now(), now() + interval '30 days', $3, now())`,
    [advertiserId, await packageId('Pro'), adminId],
  );
}

async function main(): Promise<void> {
  const pool = createDemoPool();
  await initDatabase(pool, { seed: true });
  await seedDemoContent(pool);

  const app = createApp(pool, {
    config: { jwtSecret: DEMO_JWT_SECRET, jwtExpiresIn: '8h', nodeEnv: 'development' },
    uploadsDir: UPLOADS_DIR,
  });

  const server = app.listen(PORT, () => {
    console.log('\n=== GlobalNews DEMO MODE (in-memory data, demos and screenshots only) ===');
    console.log(`Open http://localhost:${PORT}\n`);
    console.log('Demo credentials:');
    console.log(`  admin        ${SEED_ADMIN.email} / ${SEED_ADMIN.password}`);
    console.log(`  client       ${DEMO_USERS.client.email} / ${DEMO_USERS.client.password}  (plan Estándar)`);
    console.log(`  advertiser   ${DEMO_USERS.advertiser.email} / ${DEMO_USERS.advertiser.password}\n`);
  });

  const shutdown = (): void => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error: unknown) => {
  console.error('Demo failed to start', error);
  process.exit(1);
});
