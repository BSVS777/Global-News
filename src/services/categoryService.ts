import type { Pool } from 'pg';
import { hasPgCode, PG_FOREIGN_KEY_VIOLATION, PG_UNIQUE_VIOLATION } from '../db/pgErrors';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/AppError';
import {
  deleteCategory,
  findCategoryById,
  findCategoryBySlug,
  insertCategory,
  listCategories,
  updateCategory,
} from '../models/categoryModel';
import type { Category, CategoryInput } from '../types/news';
import { slugify } from '../utils/slugify';

export const CATEGORY_EXISTS = 'Ya existe una categoría con ese nombre';

export interface CategoryService {
  list(): Promise<Category[]>;
  get(id: number): Promise<Category>;
  create(input: CategoryInput): Promise<Category>;
  update(id: number, input: CategoryInput): Promise<Category>;
  remove(id: number): Promise<void>;
}

export function createCategoryService(pool: Pool): CategoryService {
  /** The slug is unique, so comparing slugs also catches names that differ only by case or accents. */
  async function slugFor(name: string, exceptId?: number): Promise<string> {
    const slug = slugify(name);
    if (!slug) throw new BadRequestError('El nombre debe contener letras o números');
    const clash = await findCategoryBySlug(pool, slug);
    if (clash && clash.id !== exceptId) throw new ConflictError(CATEGORY_EXISTS);
    return slug;
  }

  async function get(id: number): Promise<Category> {
    const category = await findCategoryById(pool, id);
    if (!category) throw new NotFoundError('Categoría no encontrada');
    return category;
  }

  async function create(input: CategoryInput): Promise<Category> {
    const slug = await slugFor(input.name);
    try {
      return await get(await insertCategory(pool, input, slug));
    } catch (err) {
      // A concurrent request can win the race between the lookup and the insert.
      if (hasPgCode(err, PG_UNIQUE_VIOLATION)) throw new ConflictError(CATEGORY_EXISTS);
      throw err;
    }
  }

  async function update(id: number, input: CategoryInput): Promise<Category> {
    await get(id);
    const slug = await slugFor(input.name, id);
    try {
      await updateCategory(pool, id, input, slug);
    } catch (err) {
      if (hasPgCode(err, PG_UNIQUE_VIOLATION)) throw new ConflictError(CATEGORY_EXISTS);
      throw err;
    }
    return get(id);
  }

  async function remove(id: number): Promise<void> {
    const category = await get(id);
    if (category.newsCount > 0) {
      throw new ConflictError(
        `No se puede eliminar "${category.name}": tiene noticias asociadas (${category.newsCount}). Elimínalas o muévelas a otra categoría primero.`,
      );
    }
    try {
      await deleteCategory(pool, id);
    } catch (err) {
      // News created after the check above are still protected by the RESTRICT foreign key.
      if (hasPgCode(err, PG_FOREIGN_KEY_VIOLATION)) {
        throw new ConflictError(`No se puede eliminar "${category.name}": tiene noticias asociadas.`);
      }
      throw err;
    }
  }

  return { list: () => listCategories(pool), get, create, update, remove };
}
