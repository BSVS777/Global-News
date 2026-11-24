export type QueryParams = Record<string, string | number | undefined>;

/** `/path?a=1&b=2`, skipping empty values so links stay short and clean. */
export function buildHref(basePath: string, params: QueryParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export interface PageLink {
  label: string;
  href: string;
  active: boolean;
  disabled: boolean;
}

const PAGE_WINDOW = 2;

/** Previous / numbered window / next links, each preserving the other query parameters. */
export function buildPageLinks(basePath: string, params: QueryParams, page: number, totalPages: number): PageLink[] {
  if (totalPages <= 1) return [];
  const hrefFor = (target: number): string => buildHref(basePath, { ...params, page: target > 1 ? target : undefined });

  const links: PageLink[] = [
    { label: 'Anterior', href: hrefFor(page - 1), active: false, disabled: page <= 1 },
  ];
  const first = Math.max(1, page - PAGE_WINDOW);
  const last = Math.min(totalPages, page + PAGE_WINDOW);
  for (let n = first; n <= last; n += 1) {
    links.push({ label: String(n), href: hrefFor(n), active: n === page, disabled: false });
  }
  links.push({ label: 'Siguiente', href: hrefFor(page + 1), active: false, disabled: page >= totalPages });
  return links;
}
