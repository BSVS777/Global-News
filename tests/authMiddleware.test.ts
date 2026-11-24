import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createAuthService, type AuthService } from '../src/services/authService';
import { listPlans } from '../src/models/planModel';
import { SEED_ADMIN } from '../src/db/init';
import { createTestPool } from './helpers/testDb';
import { setCookieHeader } from './helpers/cookies';
import { buildTestApp, TEST_AUTH_CONFIG } from './helpers/testApp';
import { mountAccessControlFixture } from './helpers/accessControlFixture';

let pool: Pool;
let service: AuthService;
let clientToken: string;
let advertiserToken: string;
let adminToken: string;
let clientId: number;

const app = () => buildTestApp(pool, { mountRoutes: mountAccessControlFixture });
const cookie = (token: string) => `token=${token}`;

beforeAll(async () => {
  pool = await createTestPool();
  service = createAuthService(pool, TEST_AUTH_CONFIG);
  const freePlan = (await listPlans(pool))[0]!;
  const base = { password: 'Secret123', planId: freePlan.id };
  const client = await service.register({ ...base, name: 'Cliente', email: 'client@example.com', role: 'client' });
  const advertiser = await service.register({ ...base, name: 'Anunciante', email: 'adv@example.com', role: 'advertiser' });
  clientId = client.id;
  clientToken = service.issueToken(client.id);
  advertiserToken = service.issueToken(advertiser.id);
  adminToken = (await service.login(SEED_ADMIN.email, SEED_ADMIN.password)).token;
});

afterAll(async () => {
  await pool.end();
});

describe('authenticate', () => {
  it('lets anonymous visitors through to public routes', async () => {
    const res = await request(app()).get('/api/_t/whoami');
    expect(res.status).toBe(200);
    expect(res.body.name).toBeNull();
  });

  it('exposes the logged-in user on res.locals', async () => {
    const res = await request(app()).get('/api/_t/whoami').set('Cookie', cookie(clientToken));
    expect(res.body.name).toBe('Cliente');
  });

  it.each([
    ['tampered', () => `${clientToken.slice(0, -2)}${clientToken.endsWith('AA') ? 'BB' : 'AA'}`],
    ['expired', () => jwt.sign({ sub: String(clientId) }, TEST_AUTH_CONFIG.jwtSecret, { expiresIn: -10 })],
    ['signed with another secret', () => jwt.sign({ sub: String(clientId) }, 'another-secret-another-secret-12345')],
    ['for a user that no longer exists', () => service.issueToken(987654)],
  ])('treats a %s token as anonymous and clears the cookie', async (_label, makeToken) => {
    const page = await request(app()).get('/api/_t/whoami').set('Cookie', cookie(makeToken()));
    expect(page.status).toBe(200);
    expect(page.body.name).toBeNull();
    const setCookie = setCookieHeader(page);
    expect(setCookie).toMatch(/token=;/);
    expect(setCookie).toMatch(/Expires=Thu, 01 Jan 1970/);

    const protectedRes = await request(app()).get('/api/_t/private').set('Cookie', cookie(makeToken()));
    expect(protectedRes.status).toBe(401);
  });
});

describe('requireAuth', () => {
  it('returns 401 JSON for anonymous /api requests', async () => {
    const res = await request(app()).get('/api/_t/private');
    expect(res.status).toBe(401);
    expect(res.body.error.status).toBe(401);
  });

  it('allows an authenticated user', async () => {
    const res = await request(app()).get('/api/_t/private').set('Cookie', cookie(clientToken));
    expect(res.status).toBe(200);
    expect(res.body.user).toBe('client@example.com');
  });
});

describe('requireRole', () => {
  it('returns 401 for anonymous /api requests', async () => {
    const res = await request(app()).get('/api/_t/admin-only');
    expect(res.status).toBe(401);
  });

  it('redirects anonymous browsers to /login', async () => {
    const res = await request(app()).get('/_t/admin-only').set('Accept', 'text/html');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login');
  });

  it('returns 403 when the role is not allowed', async () => {
    const api = await request(app()).get('/api/_t/admin-only').set('Cookie', cookie(clientToken));
    expect(api.status).toBe(403);
    const page = await request(app()).get('/_t/admin-only').set('Accept', 'text/html').set('Cookie', cookie(clientToken));
    expect(page.status).toBe(403);
  });

  it('returns 200 when the role is allowed', async () => {
    const admin = await request(app()).get('/api/_t/admin-only').set('Cookie', cookie(adminToken));
    expect(admin.status).toBe(200);
    const advertiser = await request(app()).get('/api/_t/staff').set('Cookie', cookie(advertiserToken));
    expect(advertiser.status).toBe(200);
    const client = await request(app()).get('/api/_t/staff').set('Cookie', cookie(clientToken));
    expect(client.status).toBe(403);
  });
});
