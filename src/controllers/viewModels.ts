import type { NewsSummary } from '../types/news';
import type { Plan, PlanName, RoleName } from '../types/auth';

// UI copy lives in the presentation layer; the database keeps stable English identifiers.
const PLAN_COPY: Record<PlanName, { label: string; summary: string }> = {
  free: { label: 'Gratis', summary: 'Acceso a todas las noticias gratuitas.' },
  standard: { label: 'Estándar', summary: 'Noticias gratuitas y cobertura estándar.' },
  premium: { label: 'Premium', summary: 'Acceso ilimitado, incluidas las noticias premium.' },
};

export const ROLE_LABELS: Record<RoleName, string> = {
  client: 'Lector',
  advertiser: 'Anunciante',
  admin: 'Administrador',
};

export interface PlanView extends Plan {
  label: string;
  summary: string;
  priceLabel: string;
}

export function toPlanView(plan: Plan): PlanView {
  const copy = PLAN_COPY[plan.name];
  return {
    ...plan,
    label: copy.label,
    summary: copy.summary,
    priceLabel: plan.priceUsd === 0 ? 'Gratis' : `USD ${plan.priceUsd.toFixed(2)} / mes`,
  };
}

export const PLACEHOLDER_IMAGE = '/img/placeholder.svg';

const dateFormatter = new Intl.DateTimeFormat('es', { dateStyle: 'long' });
export const formatDate = (date: Date): string => dateFormatter.format(date);

/** What a list needs per news item; premium excerpts are withheld from readers without access. */
export interface NewsItemView {
  id: number;
  title: string;
  excerpt: string | null;
  imageUrl: string | null;
  isPremium: boolean;
  locked: boolean;
  categoryId: number;
  categoryName: string;
  createdAt: Date;
}

export function toNewsItemView(item: NewsSummary, canReadPremium: boolean): NewsItemView {
  const locked = item.isPremium && !canReadPremium;
  return { ...item, excerpt: locked ? null : item.excerpt, locked };
}

/** Extra presentation fields used only by the HTML cards. */
export interface NewsCardView extends NewsItemView {
  href: string;
  cover: string;
  dateLabel: string;
}

export function toNewsCardView(item: NewsSummary, canReadPremium: boolean): NewsCardView {
  const base = toNewsItemView(item, canReadPremium);
  return {
    ...base,
    href: `/news/${item.id}`,
    cover: item.imageUrl ?? PLACEHOLDER_IMAGE,
    dateLabel: formatDate(item.createdAt),
  };
}
