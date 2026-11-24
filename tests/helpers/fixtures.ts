import type { Pool } from 'pg';
import { SEED_ADMIN } from '../../src/db/init';
import type { NewsInput } from '../../src/types/news';

export async function adminId(pool: Pool): Promise<number> {
  const res = await pool.query<{ id: number }>('SELECT id FROM users WHERE email = $1', [SEED_ADMIN.email]);
  return res.rows[0]!.id;
}

export async function categoryIdBySlug(pool: Pool, slug: string): Promise<number> {
  const res = await pool.query<{ id: number }>('SELECT id FROM categories WHERE slug = $1', [slug]);
  return res.rows[0]!.id;
}

export function newsInput(categoryId: number, overrides: Partial<NewsInput> = {}): NewsInput {
  return {
    title: 'A valid news title',
    content: 'This is a body that is comfortably longer than twenty characters.',
    categoryId,
    keywords: [],
    isPremium: false,
    latitude: null,
    longitude: null,
    locationName: null,
    ...overrides,
  };
}
