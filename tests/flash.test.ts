import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setCookieHeader } from './helpers/cookies';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

let pool: Pool;

beforeAll(async () => {
  pool = await createTestPool();
});

afterAll(async () => {
  await pool.end();
});

const flashCookie = (value: string) => `flash=${encodeURIComponent(value)}`;

describe('flash messages', () => {
  it('renders a valid flash once and clears the cookie', async () => {
    const res = await request(buildTestApp(pool)).get('/plans').set('Cookie', flashCookie(JSON.stringify({ type: 'success', message: 'Todo listo' })));
    expect(res.text).toContain('Todo listo');
    expect(res.text).toContain('alert-success');
    expect(setCookieHeader(res)).toMatch(/flash=;/);
  });

  it('escapes markup carried by a forged cookie', async () => {
    const res = await request(buildTestApp(pool)).get('/plans').set('Cookie', flashCookie(JSON.stringify({ type: 'danger', message: '<script>alert(1)</script>' })));
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).toContain('&lt;script&gt;');
  });

  it.each([
    ['not json', 'garbage'],
    ['an unknown type', JSON.stringify({ type: 'fancy', message: 'x' })],
    ['a non-string message', JSON.stringify({ type: 'success', message: 42 })],
  ])('ignores a malformed cookie (%s)', async (_label, value) => {
    const res = await request(buildTestApp(pool)).get('/plans').set('Cookie', flashCookie(value));
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('alert-success');
    expect(res.text).not.toContain('alert-fancy');
  });
});
