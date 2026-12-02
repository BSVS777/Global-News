import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '..', 'src');
const CSS = readFileSync(path.join(SRC, 'public', 'css', 'theme.css'), 'utf8');

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

/** Everything that can reference a class: views, browser scripts and the code that builds class names. */
const consumers = [...walk(path.join(SRC, 'views')), ...walk(path.join(SRC, 'public', 'js')), ...walk(path.join(SRC, 'controllers'))]
  .filter((f) => /\.(ejs|js|ts)$/.test(f))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');

const selectorsOf = (css: string): Set<string> => new Set([...css.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1]!));
const used = (name: string): boolean => new RegExp(String.raw`(?<![\w-])${name}(?![\w-])`).test(consumers);

describe('theme.css carries no dead rules from the old design system', () => {
  it.each([
    'gn-chips',
    'gn-empty-icon',
    'gn-page-head',
    'gn-card-hover',
    'gn-section-aside',
    'gn-article-text',
    'badge-category',
    'badge-premium',
    'nav-pills',
    'img-thumbnail',
    'text-bg-primary',
    'text-bg-light',
    'text-bg-dark',
    'card-header',
    'card-footer',
    'list-group',
    'dropdown-menu',
    'input-group',
    'btn-accent',
    'btn-danger',
    'btn-lg',
  ])('has no .%s rule because no view uses it', (name) => {
    expect(used(name), `${name} is still used by a view`).toBe(false);
    expect(selectorsOf(CSS).has(name), `${name} is still defined`).toBe(false);
  });

  it('keeps no gn-* class that nothing renders (variants built from a template are exempt)', () => {
    // These families are assembled in the views (`gn-tag--<tone>`, `gn-cover--<tone>`, `gn-status--<state>`).
    const dynamic = /^gn-(tag|cover|status)--/;
    const dead = [...selectorsOf(CSS)].filter((c) => c.startsWith('gn-') && !dynamic.test(c) && !used(c));
    expect(dead).toEqual([]);
  });

  it('only defines the template-built variants that a view can actually produce', () => {
    for (const state of ['pending', 'approved', 'rejected', 'paid', 'unpaid', 'premium', 'free']) expect(CSS).toContain(`.gn-status--${state}`);
    expect(CSS).not.toContain('.badge');
  });
});
