import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Regression guards for defects found while verifying the Bold Editorial redesign in a real browser.
 * They pin stable CSS invariants (the visual result itself was checked with screenshots).
 */
const CSS = readFileSync(path.resolve(__dirname, '..', 'src', 'public', 'css', 'theme.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Declaration blocks of every rule whose selector list contains `selector` verbatim. */
const bodiesOf = (selector: string): string[] => {
  const bodies: string[] = [];
  for (const match of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = match[1]!.split(',').map((part) => part.trim());
    if (selectors.includes(selector)) bodies.push(match[2]!);
  }
  return bodies;
};
const declares = (selector: string, declaration: RegExp): boolean => bodiesOf(selector).some((body) => declaration.test(body));

describe('long unbroken words never get clipped or force horizontal scrolling', () => {
  it('uses overflow-wrap: anywhere, because break-word does not shrink the min-content width of flex and table boxes', () => {
    expect(CSS).not.toMatch(/overflow-wrap:\s*break-word/);
  });

  it.each(['.gn-feature-title', '.gn-feature-excerpt', '.gn-mini-title', '.gn-news-title', '.gn-news-excerpt', '.gn-table-title', '.gn-article-title'])(
    '%s breaks long words',
    (selector) => {
      expect(declares(selector, /overflow-wrap:\s*anywhere/)).toBe(true);
    },
  );
});

describe('focus ring stays visible on every surface', () => {
  it('uses the yellow ring on the black footer (the blue ring is 2.3:1 there in the light theme)', () => {
    expect(declares('.gn-footer :focus-visible', /outline-color:\s*var\(--gn-yellow\)/)).toBe(true);
  });

  it('draws the ring of the active (yellow) category chip in the on-yellow colour, not yellow on yellow in the dark theme', () => {
    expect(declares('.gn-category.is-active:focus-visible', /outline-color:\s*var\(--gn-on-yellow\)/)).toBe(true);
  });

  it('keeps the ring of the Leaflet map controls dark so it shows on the white map in the dark theme', () => {
    expect(declares('.leaflet-container :focus-visible', /outline-color:\s*var\(--gn-ink\)/)).toBe(true);
  });
});
