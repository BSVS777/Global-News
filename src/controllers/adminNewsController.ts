import type { RequestHandler, Response } from 'express';
import { asyncHandler } from '../middlewares/asyncHandler';
import { setFlash } from '../middlewares/flash';
import type { CategoryService } from '../services/categoryService';
import type { NewsService } from '../services/newsService';
import type { UploadService } from '../services/uploadService';
import type { NewsDetail } from '../types/news';
import { fieldErrors } from '../validators/authValidators';
import { newsFormSchema, newsQuerySchema } from '../validators/newsValidators';
import { type FormValues, isFormError, pickValues } from './formHelpers';
import { buildPageLinks } from './pagination';
import { validatedId } from './publicNewsController';
import { formatDate } from './viewModels';

const ADMIN_PAGE_SIZE = 20;
const FORM_FIELDS = ['title', 'content', 'category_id', 'keywords', 'is_premium', 'latitude', 'longitude', 'location_name'];

export interface AdminNewsDeps {
  newsService: NewsService;
  categoryService: CategoryService;
  uploads: UploadService;
}

interface NewsFormState {
  values: FormValues;
  errors?: Record<string, string>;
  error?: string | null;
  /** Present when editing: drives the form action and the current cover preview. */
  news?: NewsDetail;
}

function valuesFromNews(news: NewsDetail): FormValues {
  return {
    title: news.title,
    content: news.content,
    category_id: String(news.categoryId),
    keywords: news.keywords.join(', '),
    is_premium: news.isPremium ? 'on' : '',
    latitude: news.latitude === null ? '' : String(news.latitude),
    longitude: news.longitude === null ? '' : String(news.longitude),
    location_name: news.locationName ?? '',
  };
}

export function createAdminNewsController({ newsService, categoryService, uploads }: AdminNewsDeps) {
  async function renderForm(res: Response, status: number, state: NewsFormState): Promise<void> {
    const categories = await categoryService.list();
    res.status(status).render('admin/news-form', {
      title: state.news ? 'Editar noticia' : 'Nueva noticia',
      categories,
      values: state.values,
      errors: state.errors ?? {},
      error: state.error ?? null,
      news: state.news ?? null,
      action: state.news ? `/admin/news/${state.news.id}/edit` : '/admin/news/new',
    });
  }

  /** The file is already on disk when validation fails, so it must be removed again. */
  const discardUpload = (coverUrl: string | undefined): Promise<void> => uploads.remove(coverUrl ?? null);

  const list: RequestHandler = asyncHandler(async (req, res) => {
    const filters = { ...newsQuerySchema.parse(req.query), pageSize: ADMIN_PAGE_SIZE };
    const page = await newsService.list(filters);
    res.render('admin/news-list', {
      title: 'Noticias',
      items: page.items.map((item) => ({ ...item, dateLabel: formatDate(item.createdAt) })),
      total: page.total,
      q: filters.q ?? '',
      pageLinks: buildPageLinks('/admin/news', { q: filters.q }, page.page, page.totalPages),
    });
  });

  const showCreate: RequestHandler = asyncHandler(async (_req, res) => {
    await renderForm(res, 200, { values: { latitude: '', longitude: '' } });
  });

  const create: RequestHandler = asyncHandler(async (req, res) => {
    const values = pickValues(req.body, FORM_FIELDS);
    const parsed = newsFormSchema.safeParse(req.body);
    if (!parsed.success) {
      await discardUpload(req.coverUrl);
      return renderForm(res, 400, { values, errors: fieldErrors(parsed.error), error: 'Revisa los campos marcados.' });
    }
    if (!req.user) throw new Error('requireRole must run before this handler');

    try {
      await newsService.create(req.user.id, parsed.data, req.coverUrl ?? null);
    } catch (err) {
      await discardUpload(req.coverUrl);
      if (isFormError(err)) return renderForm(res, err.status, { values, error: err.message });
      throw err;
    }
    setFlash(res, 'success', 'Noticia creada correctamente.');
    res.redirect('/admin/news');
  });

  const showEdit: RequestHandler = asyncHandler(async (_req, res) => {
    const news = await newsService.get(validatedId(res));
    await renderForm(res, 200, { values: valuesFromNews(news), news });
  });

  const update: RequestHandler = asyncHandler(async (req, res) => {
    const id = validatedId(res);
    const values = pickValues(req.body, FORM_FIELDS);
    let current: NewsDetail;
    try {
      current = await newsService.get(id);
    } catch (err) {
      await discardUpload(req.coverUrl);
      throw err;
    }

    const parsed = newsFormSchema.safeParse(req.body);
    if (!parsed.success) {
      await discardUpload(req.coverUrl);
      return renderForm(res, 400, { values, errors: fieldErrors(parsed.error), error: 'Revisa los campos marcados.', news: current });
    }

    try {
      const { previousImageUrl } = await newsService.update(id, parsed.data, req.coverUrl ?? null);
      await uploads.remove(previousImageUrl);
    } catch (err) {
      await discardUpload(req.coverUrl);
      if (isFormError(err)) return renderForm(res, err.status, { values, error: err.message, news: current });
      throw err;
    }
    setFlash(res, 'success', 'Noticia actualizada correctamente.');
    res.redirect('/admin/news');
  });

  const remove: RequestHandler = asyncHandler(async (_req, res) => {
    const { previousImageUrl } = await newsService.remove(validatedId(res));
    await uploads.remove(previousImageUrl);
    setFlash(res, 'success', 'Noticia eliminada.');
    res.redirect('/admin/news');
  });

  return { list, showCreate, create, showEdit, update, remove };
}
