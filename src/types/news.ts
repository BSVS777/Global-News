export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  /** Number of news that belong to the category (used to explain why deletion is blocked). */
  newsCount: number;
}

export interface CategoryInput {
  name: string;
  description: string | null;
}

/** Validated news form data; coordinates are both set or both null. */
export interface NewsInput {
  title: string;
  content: string;
  categoryId: number;
  keywords: string[];
  isPremium: boolean;
  latitude: number | null;
  longitude: number | null;
  locationName: string | null;
}

/** Card-sized view of a news item; never carries the full body. */
export interface NewsSummary {
  id: number;
  title: string;
  excerpt: string;
  imageUrl: string | null;
  isPremium: boolean;
  categoryId: number;
  categoryName: string;
  createdAt: Date;
}

export interface NewsDetail extends NewsSummary {
  content: string;
  latitude: number | null;
  longitude: number | null;
  locationName: string | null;
  authorId: number;
  authorName: string;
  keywords: string[];
  updatedAt: Date;
}

export interface NewsFilters {
  /** Free text matched against title, content and keyword names. */
  q?: string;
  categoryId?: number;
  page: number;
  pageSize: number;
}

export interface NewsPage {
  items: NewsSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const DEFAULT_PAGE_SIZE = 9;
export const MAX_PAGE_SIZE = 50;
