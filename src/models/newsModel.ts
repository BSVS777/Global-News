import type { Queryable } from '../db/transaction';
import type { NewsDetail, NewsFilters, NewsInput, NewsSummary } from '../types/news';

/** Excerpts are cut one character past the limit so the service can tell whether the body was truncated. */
export const EXCERPT_LENGTH = 240;

type SummaryRow = {
  id: number;
  title: string;
  excerpt: string;
  image_url: string | null;
  is_premium: boolean;
  category_id: number;
  category_name: string;
  created_at: Date;
};

type DetailRow = SummaryRow & {
  content: string;
  latitude: string | number | null;
  longitude: string | number | null;
  location_name: string | null;
  author_id: number;
  author_name: string;
  updated_at: Date;
};

const toNumberOrNull = (value: string | number | null): number | null => (value === null ? null : Number(value));

function toExcerpt(raw: string): string {
  return raw.length > EXCERPT_LENGTH ? `${raw.slice(0, EXCERPT_LENGTH).trimEnd()}…` : raw;
}

function toSummary(row: SummaryRow): NewsSummary {
  return {
    id: row.id,
    title: row.title,
    excerpt: toExcerpt(row.excerpt),
    imageUrl: row.image_url,
    isPremium: row.is_premium,
    categoryId: row.category_id,
    categoryName: row.category_name,
    createdAt: row.created_at,
  };
}

const SUMMARY_COLUMNS = `
  n.id, n.title, substring(n.body from 1 for ${EXCERPT_LENGTH + 1}) AS excerpt, n.image_url,
  n.is_premium, n.category_id, c.name AS category_name, n.created_at`;

export async function insertNews(
  db: Queryable,
  authorId: number,
  input: NewsInput,
  imageUrl: string | null,
): Promise<number> {
  const res = await db.query<{ id: number }>(
    `INSERT INTO news (title, body, image_url, latitude, longitude, location_name, is_premium, category_id, author_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [
      input.title,
      input.content,
      imageUrl,
      input.latitude,
      input.longitude,
      input.locationName,
      input.isPremium,
      input.categoryId,
      authorId,
    ],
  );
  const row = res.rows[0];
  if (!row) throw new Error('News insert returned no row');
  return row.id;
}

/** `imageUrl` null keeps the stored cover; coordinates and location are always overwritten. */
export async function updateNewsRow(db: Queryable, id: number, input: NewsInput, imageUrl: string | null): Promise<void> {
  await db.query(
    `UPDATE news
     SET title = $1, body = $2, latitude = $3, longitude = $4, location_name = $5,
         is_premium = $6, category_id = $7, image_url = COALESCE($8, image_url), updated_at = now()
     WHERE id = $9`,
    [
      input.title,
      input.content,
      input.latitude,
      input.longitude,
      input.locationName,
      input.isPremium,
      input.categoryId,
      imageUrl,
      id,
    ],
  );
}

export async function deleteNewsRow(db: Queryable, id: number): Promise<void> {
  // news_keywords rows go away through ON DELETE CASCADE.
  await db.query('DELETE FROM news WHERE id = $1', [id]);
}

/** Replaces the keyword set of a news item; names are upserted so each keyword row exists once. */
export async function replaceKeywords(db: Queryable, newsId: number, names: string[]): Promise<void> {
  await db.query('DELETE FROM news_keywords WHERE news_id = $1', [newsId]);
  for (const name of new Set(names)) {
    const keyword = await db.query<{ id: number }>(
      `INSERT INTO keywords (name) VALUES ($1)
       ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [name],
    );
    const keywordId = keyword.rows[0]?.id;
    if (keywordId === undefined) throw new Error('Keyword upsert returned no row');
    await db.query('INSERT INTO news_keywords (news_id, keyword_id) VALUES ($1, $2)', [newsId, keywordId]);
  }
}

export async function findNewsById(db: Queryable, id: number): Promise<NewsDetail | null> {
  const res = await db.query<DetailRow>(
    `SELECT n.id, n.title, n.body AS content, n.body AS excerpt, n.image_url, n.is_premium,
            n.latitude, n.longitude, n.location_name, n.category_id, c.name AS category_name,
            n.author_id, u.name AS author_name, n.created_at, n.updated_at
     FROM news n
     JOIN categories c ON c.id = n.category_id
     JOIN users u ON u.id = n.author_id
     WHERE n.id = $1`,
    [id],
  );
  const row = res.rows[0];
  if (!row) return null;

  const keywords = await db.query<{ name: string }>(
    `SELECT k.name FROM news_keywords nk JOIN keywords k ON k.id = nk.keyword_id
     WHERE nk.news_id = $1 ORDER BY k.name`,
    [id],
  );
  return {
    ...toSummary(row),
    content: row.content,
    latitude: toNumberOrNull(row.latitude),
    longitude: toNumberOrNull(row.longitude),
    locationName: row.location_name,
    authorId: row.author_id,
    authorName: row.author_name,
    keywords: keywords.rows.map((k) => k.name),
    updatedAt: row.updated_at,
  };
}

/**
 * WHERE clause shared by the page query and the count query.
 * Matching uses strpos(lower(..)) instead of LIKE/ILIKE so `%`, `_` and `\` in the
 * search text are plain characters and need no escaping.
 */
function buildFilter(filters: Pick<NewsFilters, 'q' | 'categoryId'>): { where: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.q) {
    params.push(filters.q);
    const term = `lower($${params.length})`;
    // The keyword match is an uncorrelated IN (…) subquery: it is equivalent to EXISTS and also runs on pg-mem.
    conditions.push(
      `(strpos(lower(n.title), ${term}) > 0
        OR strpos(lower(n.body), ${term}) > 0
        OR n.id IN (SELECT nk.news_id FROM news_keywords nk JOIN keywords k ON k.id = nk.keyword_id
                    WHERE strpos(lower(k.name), ${term}) > 0))`,
    );
  }
  if (filters.categoryId !== undefined) {
    params.push(filters.categoryId);
    conditions.push(`n.category_id = $${params.length}`);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
}

export async function listNewsRows(db: Queryable, filters: NewsFilters): Promise<{ items: NewsSummary[]; total: number }> {
  const { where, params } = buildFilter(filters);

  const count = await db.query<{ total: string | number }>(`SELECT COUNT(*) AS total FROM news n ${where}`, params);
  const total = Number(count.rows[0]?.total ?? 0);

  const limit = params.length + 1;
  const offset = params.length + 2;
  const rows = await db.query<SummaryRow>(
    `SELECT ${SUMMARY_COLUMNS}
     FROM news n JOIN categories c ON c.id = n.category_id
     ${where}
     ORDER BY n.created_at DESC, n.id DESC
     LIMIT $${limit} OFFSET $${offset}`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );
  return { items: rows.rows.map(toSummary), total };
}
