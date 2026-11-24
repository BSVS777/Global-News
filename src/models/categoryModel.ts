import type { Queryable } from '../db/transaction';
import type { Category, CategoryInput } from '../types/news';

type CategoryRow = { id: number; name: string; slug: string; description: string | null; news_count: string | number };

// COUNT(n.id) over a LEFT JOIN keeps categories without news at 0.
const SELECT_CATEGORY = `
  SELECT c.id, c.name, c.slug, c.description, COUNT(n.id) AS news_count
  FROM categories c
  LEFT JOIN news n ON n.category_id = c.id`;
const GROUP_CATEGORY = 'GROUP BY c.id, c.name, c.slug, c.description';

function toCategory(row: CategoryRow): Category {
  // COUNT is a bigint, which pg returns as a string.
  return { id: row.id, name: row.name, slug: row.slug, description: row.description, newsCount: Number(row.news_count) };
}

export async function listCategories(db: Queryable): Promise<Category[]> {
  const res = await db.query<CategoryRow>(`${SELECT_CATEGORY} ${GROUP_CATEGORY} ORDER BY c.name`);
  return res.rows.map(toCategory);
}

export async function findCategoryById(db: Queryable, id: number): Promise<Category | null> {
  const res = await db.query<CategoryRow>(`${SELECT_CATEGORY} WHERE c.id = $1 ${GROUP_CATEGORY}`, [id]);
  const row = res.rows[0];
  return row ? toCategory(row) : null;
}

/** Used to detect name clashes (the slug is unique and case/accent-insensitive) before writing. */
export async function findCategoryBySlug(db: Queryable, slug: string): Promise<{ id: number } | null> {
  const res = await db.query<{ id: number }>('SELECT id FROM categories WHERE slug = $1', [slug]);
  return res.rows[0] ?? null;
}

export async function insertCategory(db: Queryable, input: CategoryInput, slug: string): Promise<number> {
  const res = await db.query<{ id: number }>(
    'INSERT INTO categories (name, slug, description) VALUES ($1, $2, $3) RETURNING id',
    [input.name, slug, input.description],
  );
  const row = res.rows[0];
  if (!row) throw new Error('Category insert returned no row');
  return row.id;
}

export async function updateCategory(db: Queryable, id: number, input: CategoryInput, slug: string): Promise<boolean> {
  const res = await db.query('UPDATE categories SET name = $1, slug = $2, description = $3 WHERE id = $4', [
    input.name,
    slug,
    input.description,
    id,
  ]);
  return (res.rowCount ?? 0) > 0;
}

export async function deleteCategory(db: Queryable, id: number): Promise<boolean> {
  const res = await db.query('DELETE FROM categories WHERE id = $1', [id]);
  return (res.rowCount ?? 0) > 0;
}
