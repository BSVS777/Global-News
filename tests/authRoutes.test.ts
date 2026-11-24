import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { listPlans } from '../src/models/planModel';
import { findUserByEmail } from '../src/models/userModel';
import { SEED_ADMIN } from '../src/db/init';
import { createTestPool } from './helpers/testDb';
import { setCookieHeader } from './helpers/cookies';
import { buildTestApp, TEST_AUTH_CONFIG } from './helpers/testApp';

let pool: Pool;
let plans: { id: number; name: string }[];

const app = () => buildTestApp(pool);
const setCookie = setCookieHeader;

const registerBody = (overrides: Record<string, string> = {}) => ({
  name: 'Ana Perez',
  email: 'ana@example.com',
  password: 'Secret123',
  role: 'client',
  plan_id: String(plans[0]!.id),
  ...overrides,
});

beforeAll(async () => {
  pool = await createTestPool();
  plans = await listPlans(pool);
});

afterAll(async () => {
  await pool.end();
});

describe('GET /plans', () => {
  it('lists the three plans publicly', async () => {
    const res = await request(app()).get('/plans');
    expect(res.status).toBe(200);
    for (const name of ['Gratis', 'Estándar', 'Premium']) expect(res.text).toContain(name);
  });
});

describe('layout header', () => {
  it('shows the user name and a logout form once signed in, and login links otherwise', async () => {
    const anonymous = await request(app()).get('/plans');
    expect(anonymous.text).toContain('href="/login"');
    expect(anonymous.text).not.toContain('action="/logout"');

    const agent = request.agent(app());
    await agent.post('/register').type('form').send(registerBody({ email: 'header@example.com', name: 'Hilda Header' }));
    const res = await agent.get('/plans');
    expect(res.text).toContain('Hilda Header');
    expect(res.text).toContain('action="/logout"');
  });
});

describe('GET /register and /login', () => {
  it('render the forms', async () => {
    const reg = await request(app()).get('/register');
    expect(reg.status).toBe(200);
    expect(reg.text).toContain('name="password"');
    expect((reg.text.match(/name="plan_id"/g) ?? []).length).toBe(3);
    expect(reg.text).not.toContain('value="admin"');

    const login = await request(app()).get('/login');
    expect(login.status).toBe(200);
    expect(login.text).toContain('name="email"');
  });
});

describe('POST /register', () => {
  it('creates the account, hashes the password and signs the user in', async () => {
    const res = await request(app()).post('/register').type('form').send(registerBody());
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/dashboard');
    expect(setCookie(res)).toMatch(/token=[\w-]+\.[\w-]+\.[\w-]+/);

    const stored = await findUserByEmail(pool, 'ana@example.com');
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$10\$/);
    expect(stored?.passwordHash).not.toBe('Secret123');
  });

  it('answers 409 and keeps the typed values on a duplicate email', async () => {
    await request(app()).post('/register').type('form').send(registerBody({ email: 'dup@example.com' }));
    const res = await request(app())
      .post('/register')
      .type('form')
      .send(registerBody({ email: 'dup@example.com', name: 'Otro Nombre' }));
    expect(res.status).toBe(409);
    expect(res.text).toContain('ya está registrado');
    expect(res.text).toContain('Otro Nombre');
    expect(res.text).not.toContain('Secret123');
  });

  it.each([
    ['a weak password (no digit)', { password: 'onlyletters' }],
    ['a short password', { password: 'a1' }],
    ['an invalid email', { email: 'not-an-email' }],
    ['a missing name', { name: '' }],
    ['an unknown plan', { plan_id: '9999' }],
    ['a non-numeric plan', { plan_id: 'abc' }],
  ])('rejects %s with 400 and re-renders the form', async (_label, overrides) => {
    const res = await request(app())
      .post('/register')
      .type('form')
      .send(registerBody({ email: 'bad@example.com', ...overrides }));
    expect(res.status).toBe(400);
    expect(res.text).toContain('<form');
    expect(setCookie(res)).not.toContain('token=');
    expect(await findUserByEmail(pool, 'bad@example.com')).toBeNull();
  });

  it('refuses to create an admin through mass assignment', async () => {
    const res = await request(app())
      .post('/register')
      .type('form')
      .send(registerBody({ email: 'root@example.com', role: 'admin' }));
    expect(res.status).toBe(400);
    expect(await findUserByEmail(pool, 'root@example.com')).toBeNull();

    // Extra, unknown fields are ignored rather than trusted.
    const extra = await request(app())
      .post('/register')
      .type('form')
      .send({ ...registerBody({ email: 'extra@example.com' }), role_id: '3', isAdmin: 'true' });
    expect(extra.status).toBe(302);
    expect((await findUserByEmail(pool, 'extra@example.com'))?.role).toBe('client');
  });
});

describe('POST /login', () => {
  it('sets an httpOnly, SameSite=Lax cookie and redirects', async () => {
    await request(app()).post('/register').type('form').send(registerBody({ email: 'log@example.com' }));
    const res = await request(app()).post('/login').type('form').send({ email: 'log@example.com', password: 'Secret123' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/dashboard');
    const cookie = setCookie(res);
    expect(cookie).toContain('token=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).not.toContain('Secure');
  });

  it('marks the cookie Secure in production only', async () => {
    const prod = buildTestApp(pool, { config: { ...TEST_AUTH_CONFIG, nodeEnv: 'production' } });
    const res = await request(prod).post('/login').type('form').send({ email: SEED_ADMIN.email, password: SEED_ADMIN.password });
    expect(setCookie(res)).toContain('Secure');
  });

  it('answers wrong password and unknown email identically with 401', async () => {
    const wrong = await request(app()).post('/login').type('form').send({ email: 'log@example.com', password: 'Wrong12345' });
    const unknown = await request(app()).post('/login').type('form').send({ email: 'ghost@example.com', password: 'Secret123' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.text).toContain('Credenciales inválidas');
    expect(unknown.text).toContain('Credenciales inválidas');
    expect(setCookie(wrong)).not.toContain('token=');
    // The typed email is kept so the user does not retype it.
    expect(wrong.text).toContain('log@example.com');
  });

  it('rejects an empty body with 400', async () => {
    const res = await request(app()).post('/login').type('form').send({});
    expect(res.status).toBe(400);
  });
});

describe('POST /logout', () => {
  it('clears the cookie and redirects home', async () => {
    const res = await request(app()).post('/logout');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/');
    expect(setCookie(res)).toMatch(/token=;/);
    expect(setCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

describe('GET /dashboard', () => {
  it('redirects anonymous visitors to /login', async () => {
    const res = await request(app()).get('/dashboard').set('Accept', 'text/html');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login');
  });

  it.each([
    ['client', 'client@example.com', '/'],
    ['advertiser', 'advertiser@example.com', '/ads/mine'],
  ])('sends a %s to %s', async (role, email, destination) => {
    const agent = request.agent(app());
    await agent.post('/register').type('form').send(registerBody({ email, role }));
    const res = await agent.get('/dashboard');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(destination);
  });

  it('sends the admin to /admin', async () => {
    const agent = request.agent(app());
    await agent.post('/login').type('form').send({ email: SEED_ADMIN.email, password: SEED_ADMIN.password });
    const res = await agent.get('/dashboard');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin');
  });
});
