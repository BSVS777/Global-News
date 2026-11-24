import type { RequestHandler, Response } from 'express';
import { asyncHandler } from '../middlewares/asyncHandler';
import { canReadPremium } from '../services/accessPolicy';
import type { AdService } from '../services/adService';
import type { CategoryService } from '../services/categoryService';
import type { NewsService } from '../services/newsService';
import { newsQuerySchema } from '../validators/newsValidators';
import { toAdView, type AdView } from './adViewModels';
import { buildHref, buildPageLinks } from './pagination';
import { formatDate, PLACEHOLDER_IMAGE, toNewsCardView, toNewsItemView } from './viewModels';

export interface PublicNewsDeps {
  newsService: NewsService;
  categoryService: CategoryService;
  adService: AdService;
}

const HOME_AD_LIMIT = 3;

/** The validated id is stored by the `validate(idParamsSchema, 'params')` middleware. */
export function validatedId(res: Response): number {
  const params = (res.locals.validated as { params?: { id?: number } } | undefined)?.params;
  if (typeof params?.id !== 'number') throw new Error('validate(idParamsSchema, "params") must run before this handler');
  return params.id;
}

export function createPublicNewsController({ newsService, categoryService, adService }: PublicNewsDeps) {
  /** Ads are secondary: if loading them fails the news page must still render. */
  async function liveAds(): Promise<AdView[]> {
    try {
      return (await adService.listPublic(HOME_AD_LIMIT)).map(toAdView);
    } catch (err) {
      console.error('Could not load ads', err);
      return [];
    }
  }

  const home: RequestHandler = asyncHandler(async (req, res) => {
    const filters = newsQuerySchema.parse(req.query);
    const [page, categories, ads] = await Promise.all([newsService.list(filters), categoryService.list(), liveAds()]);
    const entitled = canReadPremium(req.user);

    // Filters other than the page itself, reused by every link on the page.
    const keep = { q: filters.q, category: filters.categoryId };
    res.render('home', {
      title: 'Últimas noticias',
      items: page.items.map((item) => toNewsCardView(item, entitled)),
      total: page.total,
      q: filters.q ?? '',
      selectedCategoryId: filters.categoryId ?? null,
      chips: [
        { label: 'Todas', href: buildHref('/', { q: filters.q }), active: filters.categoryId === undefined },
        ...categories.map((c) => ({
          label: c.name,
          href: buildHref('/', { q: filters.q, category: c.id }),
          active: c.id === filters.categoryId,
        })),
      ],
      pageLinks: buildPageLinks('/', keep, page.page, page.totalPages),
      clearHref: '/',
      ads,
    });
  });

  const list: RequestHandler = asyncHandler(async (req, res) => {
    const filters = newsQuerySchema.parse(req.query);
    const page = await newsService.list(filters);
    const entitled = canReadPremium(req.user);
    res.json({ ...page, items: page.items.map((item) => toNewsItemView(item, entitled)) });
  });

  const detail: RequestHandler = asyncHandler(async (req, res) => {
    const news = await newsService.get(validatedId(res));

    if (news.isPremium && !canReadPremium(req.user)) {
      // Anonymous visitors can fix this by signing in; signed-in free users need a plan upgrade.
      if (!req.user) return res.redirect('/login');
      return res.status(403).render('premium-required', { title: 'Contenido premium', newsTitle: news.title });
    }

    res.render('news-detail', {
      title: news.title,
      news,
      cover: news.imageUrl ?? PLACEHOLDER_IMAGE,
      dateLabel: formatDate(news.createdAt),
      hasLocation: news.latitude !== null && news.longitude !== null,
    });
  });

  return { home, list, detail };
}
