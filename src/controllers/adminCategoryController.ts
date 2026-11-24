import type { RequestHandler, Response } from 'express';
import { asyncHandler } from '../middlewares/asyncHandler';
import { setFlash } from '../middlewares/flash';
import type { CategoryService } from '../services/categoryService';
import type { Category } from '../types/news';
import { fieldErrors } from '../validators/authValidators';
import { categorySchema } from '../validators/categoryValidators';
import { type FormValues, isFormError, pickValues } from './formHelpers';
import { validatedId } from './publicNewsController';

const FORM_FIELDS = ['name', 'description'];

interface CategoryFormState {
  values: FormValues;
  errors?: Record<string, string>;
  error?: string | null;
  category?: Category;
}

export function createAdminCategoryController(categoryService: CategoryService) {
  function renderForm(res: Response, status: number, state: CategoryFormState): void {
    res.status(status).render('admin/category-form', {
      title: state.category ? 'Editar categoría' : 'Nueva categoría',
      values: state.values,
      errors: state.errors ?? {},
      error: state.error ?? null,
      action: state.category ? `/admin/categories/${state.category.id}/edit` : '/admin/categories/new',
    });
  }

  const list: RequestHandler = asyncHandler(async (_req, res) => {
    res.render('admin/categories-list', { title: 'Categorías', categories: await categoryService.list() });
  });

  const showCreate: RequestHandler = (_req, res) => renderForm(res, 200, { values: {} });

  const create: RequestHandler = asyncHandler(async (req, res) => {
    const values = pickValues(req.body, FORM_FIELDS);
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) {
      return renderForm(res, 400, { values, errors: fieldErrors(parsed.error), error: 'Revisa los campos marcados.' });
    }
    try {
      await categoryService.create(parsed.data);
    } catch (err) {
      if (isFormError(err)) return renderForm(res, err.status, { values, error: err.message });
      throw err;
    }
    setFlash(res, 'success', 'Categoría creada correctamente.');
    res.redirect('/admin/categories');
  });

  const showEdit: RequestHandler = asyncHandler(async (_req, res) => {
    const category = await categoryService.get(validatedId(res));
    renderForm(res, 200, { values: { name: category.name, description: category.description ?? '' }, category });
  });

  const update: RequestHandler = asyncHandler(async (req, res) => {
    const category = await categoryService.get(validatedId(res));
    const values = pickValues(req.body, FORM_FIELDS);
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) {
      return renderForm(res, 400, { values, errors: fieldErrors(parsed.error), error: 'Revisa los campos marcados.', category });
    }
    try {
      await categoryService.update(category.id, parsed.data);
    } catch (err) {
      if (isFormError(err)) return renderForm(res, err.status, { values, error: err.message, category });
      throw err;
    }
    setFlash(res, 'success', 'Categoría actualizada correctamente.');
    res.redirect('/admin/categories');
  });

  /** A category that still has news yields the service's 409, rendered by the central error handler. */
  const remove: RequestHandler = asyncHandler(async (_req, res) => {
    await categoryService.remove(validatedId(res));
    setFlash(res, 'success', 'Categoría eliminada.');
    res.redirect('/admin/categories');
  });

  return { list, showCreate, create, showEdit, update, remove };
}
