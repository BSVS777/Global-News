import bcrypt from 'bcryptjs';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initDatabase } from '../src/db/init';
import { createTestPool } from './helpers/testDb';

let pool: Pool;

async function idOf(table: string, column: string, value: string): Promise<number> {
  const res = await pool.query<{ id: number }>(`SELECT id FROM ${table} WHERE ${column} = $1`, [value]);
  const row = res.rows[0];
  if (!row) throw new Error(`${table}.${column}=${value} not found`);
  return row.id;
}

async function firstId(table: string): Promise<number> {
  const res = await pool.query<{ id: number }>(`SELECT id FROM ${table} ORDER BY id LIMIT 1`);
  const row = res.rows[0];
  if (!row) throw new Error(`${table} is empty`);
  return row.id;
}

async function insertUser(email: string, roleId: number, planId: number): Promise<number> {
  const res = await pool.query<{ id: number }>(
    'INSERT INTO users (name, email, password_hash, role_id, plan_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    ['Test User', email, 'hash', roleId, planId],
  );
  return res.rows[0]!.id;
}

beforeAll(async () => {
  pool = await createTestPool();
});

afterAll(async () => {
  await pool.end();
});

describe('seed data', () => {
  it('creates the three roles and three plans', async () => {
    const roles = await pool.query<{ name: string }>('SELECT name FROM roles ORDER BY name');
    expect(roles.rows.map((r) => r.name)).toEqual(['admin', 'advertiser', 'client']);

    const plans = await pool.query<{ name: string; price_usd: string }>(
      'SELECT name, price_usd FROM plans ORDER BY price_usd',
    );
    expect(plans.rows.map((p) => p.name)).toEqual(['free', 'standard', 'premium']);
    expect(Number(plans.rows[0]!.price_usd)).toBe(0);
  });

  it('seeds categories, three ad packages and sample news', async () => {
    const count = async (table: string): Promise<number> => {
      const res = await pool.query<{ n: string }>(`SELECT COUNT(*) AS n FROM ${table}`);
      return Number(res.rows[0]!.n);
    };
    expect(await count('categories')).toBeGreaterThanOrEqual(3);
    expect(await count('ad_packages')).toBe(3);
    expect(await count('news')).toBeGreaterThanOrEqual(3);
  });

  it('seeds an admin whose password is stored as a bcrypt hash', async () => {
    const res = await pool.query<{ password_hash: string; role: string }>(
      `SELECT u.password_hash, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.email = $1`,
      ['admin@globalnews.test'],
    );
    const admin = res.rows[0];
    expect(admin?.role).toBe('admin');
    expect(admin?.password_hash).not.toBe('Admin123!');
    expect(await bcrypt.compare('Admin123!', admin!.password_hash)).toBe(true);
  });

  it('is idempotent when applied twice', async () => {
    const fresh = await createTestPool();
    await expect(initDatabase(fresh, { seed: true })).resolves.toBeUndefined();
    const roles = await fresh.query<{ n: string }>('SELECT COUNT(*) AS n FROM roles');
    expect(Number(roles.rows[0]!.n)).toBe(3);
    const admins = await fresh.query<{ n: string }>('SELECT COUNT(*) AS n FROM users');
    expect(Number(admins.rows[0]!.n)).toBe(1);
    await fresh.end();
  });
});

describe('referential integrity', () => {
  it('rejects a user pointing to a non-existent role (FK)', async () => {
    const planId = await idOf('plans', 'name', 'free');
    await expect(insertUser('ghost-role@test.dev', 9999, planId)).rejects.toThrow();
  });

  it('rejects duplicate emails (UNIQUE)', async () => {
    const roleId = await idOf('roles', 'name', 'client');
    const planId = await idOf('plans', 'name', 'free');
    await insertUser('dup@test.dev', roleId, planId);
    await expect(insertUser('dup@test.dev', roleId, planId)).rejects.toThrow();
  });

  it('rejects news with a non-existent category (FK)', async () => {
    const authorId = await idOf('users', 'email', 'admin@globalnews.test');
    await expect(
      pool.query('INSERT INTO news (title, body, category_id, author_id) VALUES ($1, $2, $3, $4)', [
        'Orphan',
        'Body',
        9999,
        authorId,
      ]),
    ).rejects.toThrow();
  });

  it('rejects out-of-range coordinates (CHECK)', async () => {
    const authorId = await idOf('users', 'email', 'admin@globalnews.test');
    const categoryId = await firstId('categories');
    await expect(
      pool.query(
        'INSERT INTO news (title, body, category_id, author_id, latitude, longitude) VALUES ($1, $2, $3, $4, $5, $6)',
        ['Bad geo', 'Body', categoryId, authorId, 123.4, 10],
      ),
    ).rejects.toThrow();
  });

  it('rejects an ad submission with an unknown type (CHECK)', async () => {
    const roleId = await idOf('roles', 'name', 'advertiser');
    const planId = await idOf('plans', 'name', 'free');
    const advertiserId = await insertUser('adv-check@test.dev', roleId, planId);
    const packageId = await firstId('ad_packages');
    await expect(
      pool.query('INSERT INTO ad_submissions (advertiser_id, package_id, type, title) VALUES ($1, $2, $3, $4)', [
        advertiserId,
        packageId,
        'banner',
        'Nope',
      ]),
    ).rejects.toThrow();
  });

  it('defaults new ad submissions to pending/unpaid', async () => {
    const roleId = await idOf('roles', 'name', 'advertiser');
    const planId = await idOf('plans', 'name', 'free');
    const advertiserId = await insertUser('adv-default@test.dev', roleId, planId);
    const packageId = await firstId('ad_packages');
    const res = await pool.query<{ status: string; payment_status: string }>(
      `INSERT INTO ad_submissions (advertiser_id, package_id, type, title)
       VALUES ($1, $2, 'business', 'My shop') RETURNING status, payment_status`,
      [advertiserId, packageId],
    );
    expect(res.rows[0]).toEqual({ status: 'pending', payment_status: 'unpaid' });
  });

  it('cascades news_keywords when a news item is deleted', async () => {
    const authorId = await idOf('users', 'email', 'admin@globalnews.test');
    const categoryId = await firstId('categories');
    const news = await pool.query<{ id: number }>(
      'INSERT INTO news (title, body, category_id, author_id) VALUES ($1, $2, $3, $4) RETURNING id',
      ['Tagged', 'Body', categoryId, authorId],
    );
    const newsId = news.rows[0]!.id;
    const kw = await pool.query<{ id: number }>('INSERT INTO keywords (name) VALUES ($1) RETURNING id', ['cascade-kw']);
    await pool.query('INSERT INTO news_keywords (news_id, keyword_id) VALUES ($1, $2)', [newsId, kw.rows[0]!.id]);

    await pool.query('DELETE FROM news WHERE id = $1', [newsId]);
    const left = await pool.query('SELECT 1 FROM news_keywords WHERE news_id = $1', [newsId]);
    expect(left.rowCount).toBe(0);
  });

  it('blocks deleting a category that still has news (RESTRICT)', async () => {
    const res = await pool.query<{ category_id: number }>('SELECT category_id FROM news LIMIT 1');
    await expect(pool.query('DELETE FROM categories WHERE id = $1', [res.rows[0]!.category_id])).rejects.toThrow();
  });
});
