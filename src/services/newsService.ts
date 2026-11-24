import type { Pool } from 'pg';
import { withTransaction } from '../db/transaction';
import { BadRequestError, NotFoundError } from '../errors/AppError';
import { findCategoryById } from '../models/categoryModel';
import {
  deleteNewsRow,
  findNewsById,
  insertNews,
  listNewsRows,
  replaceKeywords,
  updateNewsRow,
} from '../models/newsModel';
import type { NewsDetail, NewsFilters, NewsInput, NewsPage } from '../types/news';

export interface NewsService {
  list(filters: NewsFilters): Promise<NewsPage>;
  get(id: number): Promise<NewsDetail>;
  create(authorId: number, input: NewsInput, imageUrl?: string | null): Promise<NewsDetail>;
  /** `previousImageUrl` is set only when a new cover replaced an old one, so the caller can delete the file. */
  update(
    id: number,
    input: NewsInput,
    imageUrl?: string | null,
  ): Promise<{ news: NewsDetail; previousImageUrl: string | null }>;
  remove(id: number): Promise<{ previousImageUrl: string | null }>;
}

export function createNewsService(pool: Pool): NewsService {
  async function get(id: number): Promise<NewsDetail> {
    const news = await findNewsById(pool, id);
    if (!news) throw new NotFoundError('Noticia no encontrada');
    return news;
  }

  async function assertCategory(categoryId: number): Promise<void> {
    if (!(await findCategoryById(pool, categoryId))) throw new BadRequestError('La categoría seleccionada no existe');
  }

  async function list(filters: NewsFilters): Promise<NewsPage> {
    const { items, total } = await listNewsRows(pool, filters);
    return {
      items,
      total,
      page: filters.page,
      pageSize: filters.pageSize,
      totalPages: Math.ceil(total / filters.pageSize),
    };
  }

  async function create(authorId: number, input: NewsInput, imageUrl: string | null = null): Promise<NewsDetail> {
    await assertCategory(input.categoryId);
    const id = await withTransaction(pool, async (client) => {
      const newsId = await insertNews(client, authorId, input, imageUrl);
      await replaceKeywords(client, newsId, input.keywords);
      return newsId;
    });
    return get(id);
  }

  async function update(id: number, input: NewsInput, imageUrl: string | null = null) {
    const existing = await get(id);
    await assertCategory(input.categoryId);
    await withTransaction(pool, async (client) => {
      await updateNewsRow(client, id, input, imageUrl);
      await replaceKeywords(client, id, input.keywords);
    });
    return { news: await get(id), previousImageUrl: imageUrl ? existing.imageUrl : null };
  }

  async function remove(id: number): Promise<{ previousImageUrl: string | null }> {
    const existing = await get(id);
    await deleteNewsRow(pool, id);
    return { previousImageUrl: existing.imageUrl };
  }

  return { list, get, create, update, remove };
}
