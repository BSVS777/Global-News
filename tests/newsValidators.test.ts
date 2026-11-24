import { describe, expect, it } from 'vitest';
import { categorySchema } from '../src/validators/categoryValidators';
import { idParamsSchema, newsFormSchema, newsQuerySchema } from '../src/validators/newsValidators';
import { fieldErrors } from '../src/validators/authValidators';

const validNews = {
  title: 'A valid news title',
  content: 'This is a body that is comfortably longer than twenty characters.',
  category_id: '3',
};

describe('categorySchema', () => {
  it('trims the name and maps a blank description to null', () => {
    expect(categorySchema.parse({ name: '  Ciencia  ', description: '   ' })).toEqual({ name: 'Ciencia', description: null });
  });

  it('rejects names shorter than 2 or longer than 60 characters', () => {
    expect(categorySchema.safeParse({ name: 'A' }).success).toBe(false);
    expect(categorySchema.safeParse({ name: 'x'.repeat(61) }).success).toBe(false);
    expect(categorySchema.safeParse({ name: 'x'.repeat(60) }).success).toBe(true);
  });

  it('rejects a description over 255 characters', () => {
    expect(categorySchema.safeParse({ name: 'Ciencia', description: 'x'.repeat(256) }).success).toBe(false);
  });
});

describe('newsFormSchema', () => {
  it('accepts a minimal payload and applies defaults', () => {
    expect(newsFormSchema.parse(validNews)).toEqual({
      title: 'A valid news title',
      content: validNews.content,
      categoryId: 3,
      keywords: [],
      isPremium: false,
      latitude: null,
      longitude: null,
      locationName: null,
    });
  });

  it('rejects a title shorter than 5 or longer than 160 characters', () => {
    expect(newsFormSchema.safeParse({ ...validNews, title: 'abcd' }).success).toBe(false);
    expect(newsFormSchema.safeParse({ ...validNews, title: 'x'.repeat(161) }).success).toBe(false);
    expect(newsFormSchema.safeParse({ ...validNews, title: 'x'.repeat(160) }).success).toBe(true);
  });

  it('rejects content shorter than 20 characters', () => {
    expect(newsFormSchema.safeParse({ ...validNews, content: 'too short' }).success).toBe(false);
  });

  it('requires a numeric category id', () => {
    expect(newsFormSchema.safeParse({ ...validNews, category_id: '' }).success).toBe(false);
    expect(newsFormSchema.safeParse({ ...validNews, category_id: 'abc' }).success).toBe(false);
    expect(newsFormSchema.safeParse({ ...validNews, category_id: undefined }).success).toBe(false);
  });

  it('normalizes comma-separated keywords: trim, lowercase, dedupe, drop blanks', () => {
    const parsed = newsFormSchema.parse({ ...validNews, keywords: ' Economy, ,CLIMATE,economy ,  Open   Data ' });
    expect(parsed.keywords).toEqual(['economy', 'climate', 'open data']);
  });

  it('rejects more than 10 keywords or a keyword over 30 characters', () => {
    const many = Array.from({ length: 11 }, (_, i) => `kw${i}`).join(',');
    expect(newsFormSchema.safeParse({ ...validNews, keywords: many }).success).toBe(false);
    expect(newsFormSchema.safeParse({ ...validNews, keywords: 'x'.repeat(31) }).success).toBe(false);
    expect(newsFormSchema.safeParse({ ...validNews, keywords: 'x'.repeat(30) }).success).toBe(true);
  });

  it('reads the premium checkbox values', () => {
    expect(newsFormSchema.parse({ ...validNews, is_premium: 'on' }).isPremium).toBe(true);
    expect(newsFormSchema.parse({ ...validNews, is_premium: 'true' }).isPremium).toBe(true);
    expect(newsFormSchema.parse({ ...validNews, is_premium: 'false' }).isPremium).toBe(false);
  });

  it('accepts a coordinate pair inside range and a location name', () => {
    const parsed = newsFormSchema.parse({ ...validNews, latitude: '-12.5', longitude: '77.25', location_name: ' Lima ' });
    expect(parsed).toMatchObject({ latitude: -12.5, longitude: 77.25, locationName: 'Lima' });
  });

  it('rejects out-of-range or non-numeric coordinates', () => {
    expect(newsFormSchema.safeParse({ ...validNews, latitude: '91', longitude: '0' }).success).toBe(false);
    expect(newsFormSchema.safeParse({ ...validNews, latitude: '0', longitude: '-180.5' }).success).toBe(false);
    expect(newsFormSchema.safeParse({ ...validNews, latitude: 'north', longitude: '0' }).success).toBe(false);
  });

  it('requires latitude and longitude together', () => {
    const onlyLat = newsFormSchema.safeParse({ ...validNews, latitude: '10', longitude: '' });
    const onlyLng = newsFormSchema.safeParse({ ...validNews, latitude: '', longitude: '10' });
    expect(onlyLat.success).toBe(false);
    expect(onlyLng.success).toBe(false);
    if (!onlyLat.success) expect(fieldErrors(onlyLat.error)).toHaveProperty('longitude');
    if (!onlyLng.success) expect(fieldErrors(onlyLng.error)).toHaveProperty('latitude');
  });
});

describe('newsQuerySchema', () => {
  it('defaults to page 1, size 9 and no filters', () => {
    expect(newsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 9 });
  });

  it('parses valid filters and trims the search text', () => {
    expect(newsQuerySchema.parse({ q: '  clima ', category: '2', page: '3', pageSize: '12' })).toEqual({
      q: 'clima',
      categoryId: 2,
      page: 3,
      pageSize: 12,
    });
  });

  it('falls back to defaults for malformed values instead of failing', () => {
    expect(newsQuerySchema.parse({ q: ['a', 'b'], category: 'x', page: '-4', pageSize: '9999' })).toEqual({
      page: 1,
      pageSize: 9,
    });
  });

  it('treats a blank search as no search', () => {
    expect(newsQuerySchema.parse({ q: '   ' })).toEqual({ page: 1, pageSize: 9 });
  });
});

describe('idParamsSchema', () => {
  it('accepts positive integers and rejects everything else', () => {
    expect(idParamsSchema.parse({ id: '12' })).toEqual({ id: 12 });
    for (const bad of ['0', '-1', 'abc', '1.5', '']) expect(idParamsSchema.safeParse({ id: bad }).success).toBe(false);
  });
});
