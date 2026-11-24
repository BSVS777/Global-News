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
