import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { contrast, cssWithoutTokens, readThemeCss, resolveTokens, THEME_JS_PATH } from './helpers/designTokens';

const css = readThemeCss();

describe('theme.css as the single source of truth', () => {
  it('keeps every colour literal inside the token block', () => {
    const outside = cssWithoutTokens(css).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(outside.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
    expect(outside).not.toMatch(/\brgba?\(\s*\d/);
  });

  it('defines the Bold Editorial tokens for the light and the dark theme', () => {
    const light = resolveTokens(css, 'light');
    const dark = resolveTokens(css, 'dark');
    expect(light).toMatchObject({ ink: '#111111', paper: '#f7f5ef', yellow: '#f6db29', blue: '#3b49eb', orange: '#ff623b', green: '#14754c', pink: '#f47aba' });
    expect(light.surface).toBe('#f7f5ef');
    expect(dark).toMatchObject({ surface: '#141414', panel: '#202020', text: '#f7f5ef', link: '#a9b3ff', focus: '#f6db29' });
    expect(light.radius).toBe('0px');
    expect(css).toMatch(/--gn-container:\s*1320px/);
  });

  it('maps Bootstrap variables to the tokens and squares every corner', () => {
    const outside = cssWithoutTokens(css);
    expect(outside).toMatch(/--bs-body-bg:\s*var\(--gn-surface\)/);
    expect(outside).toMatch(/--bs-body-color:\s*var\(--gn-text\)/);
    expect(outside).toMatch(/--bs-border-radius:\s*0/);
    expect(outside).toMatch(/--bs-link-color:\s*var\(--gn-link\)/);
    expect(outside).not.toMatch(/border-radius:(?!\s*(?:0\b|var\(--gn-radius\)))[^;]*\d/);
    expect(outside).not.toMatch(/box-shadow:(?!\s*none)[^;]*\d/);
  });

  it('uses no gradients except the decorative stripe and the flat-colour category covers, and only system fonts', () => {
    const withoutDecor = cssWithoutTokens(css).replace(/\.gn-(?:stripe|cover)[^{]*\{[^}]*\}/g, '');
    expect(withoutDecor).not.toContain('gradient(');
    expect(css).not.toMatch(/Source Serif|Inter\b|fonts\.googleapis/);
    expect(css).toContain("'Arial Black'");
    expect(css).toContain('Georgia');
  });

  it('ships the shared components later tasks reuse', () => {
    for (const selector of ['.gn-tag', '.gn-tag--blue', '.gn-tag--green', '.gn-tag--orange', '.gn-tag--pink', '.gn-tag--yellow', '.gn-eyebrow', '.gn-stripe', '.gn-section-title', '.gn-panel', '.gn-panel-title', '.gn-btn', '.gn-article-body', '.skip-link', '.gn-edition', '.gn-masthead']) {
      expect(css, selector).toContain(selector);
    }
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    expect(css).toMatch(/:focus-visible\s*\{[^}]*3px solid/);
    for (const breakpoint of ['900px', '410px']) expect(css).toContain(`max-width: ${breakpoint}`);
  });
});

describe('colour contrast (WCAG 2.x AA) computed from the tokens', () => {
  const themes = ['light', 'dark'] as const;

  it.each(themes)('body text, muted text and links are readable on surface and panel (%s)', (theme) => {
    const t = resolveTokens(css, theme);
    for (const background of [t.surface, t.panel] as string[]) {
      for (const foreground of [t.text, t.muted, t.link] as string[]) {
        expect(contrast(foreground, background), `${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each(themes)('tag colours pair with AA-safe text (%s)', (theme) => {
    const t = resolveTokens(css, theme);
    for (const colour of ['yellow', 'blue', 'green', 'orange', 'pink', 'red']) {
      expect(contrast(t[`on-${colour}`] as string, t[colour] as string), `${colour} tag`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(themes)('masthead and footer text is readable on the black bar (%s)', (theme) => {
    const t = resolveTokens(css, theme);
    for (const foreground of [t['on-bar'], t['on-bar-soft'], t.yellow] as string[]) {
      expect(contrast(foreground, t.bar as string), foreground).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(themes)('focus ring and form borders reach 3:1 on their surface (%s)', (theme) => {
    const t = resolveTokens(css, theme);
    expect(contrast(t.focus as string, t.surface as string)).toBeGreaterThanOrEqual(3);
    expect(contrast(t['line-strong'] as string, t.panel as string)).toBeGreaterThanOrEqual(3);
    expect(contrast(t['line-strong'] as string, t.surface as string)).toBeGreaterThanOrEqual(3);
  });

  it.each(themes)('status text colours are readable on the panel (%s)', (theme) => {
    const t = resolveTokens(css, theme);
    for (const name of ['success-text', 'danger-text']) {
      expect(contrast(t[name] as string, t.panel as string), name).toBeGreaterThanOrEqual(4.5);
    }
  });
});

interface FakeElement {
  attrs: Record<string, string>;
  listeners: Record<string, () => void>;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  addEventListener(type: string, listener: () => void): void;
  textContent: string;
}

function fakeElement(initial: Record<string, string> = {}): FakeElement {
  const el: FakeElement = {
    attrs: { ...initial },
    listeners: {},
    textContent: '',
    setAttribute(name, value) {
      el.attrs[name] = value;
    },
    getAttribute(name) {
      return el.attrs[name] ?? null;
    },
    addEventListener(type, listener) {
      el.listeners[type] = listener;
    },
  };
  return el;
}

/** Runs public/js/theme.js against a minimal fake DOM and returns the pieces to assert on. */
function runThemeScript({ stored, prefersDark, storageThrows = false }: { stored?: string; prefersDark: boolean; storageThrows?: boolean }) {
  const html = fakeElement();
  const button = fakeElement({ 'aria-pressed': 'false', 'aria-label': 'Activar modo oscuro' });
  const store: Record<string, string> = stored ? { 'gn-theme': stored } : {};
  const sandbox = {
    document: {
      readyState: 'complete',
      documentElement: html,
      getElementById: (id: string) => (id === 'theme-toggle' ? button : null),
      addEventListener: () => undefined,
    },
    window: {
      matchMedia: () => ({ matches: prefersDark }),
    },
    localStorage: {
      getItem: (key: string) => {
        if (storageThrows) throw new Error('blocked');
        return store[key] ?? null;
      },
      setItem: (key: string, value: string) => {
        if (storageThrows) throw new Error('blocked');
        store[key] = value;
      },
    },
  };
  vm.runInNewContext(readFileSync(THEME_JS_PATH, 'utf8'), { ...sandbox, matchMedia: sandbox.window.matchMedia });
  return { html, button, store };
}

describe('public/js/theme.js', () => {
  it('follows prefers-color-scheme when nothing is stored', () => {
    expect(runThemeScript({ prefersDark: true }).html.attrs['data-theme']).toBe('dark');
    expect(runThemeScript({ prefersDark: false }).html.attrs['data-theme']).toBe('light');
  });

  it('prefers the stored choice over the system and syncs data-bs-theme and the toggle', () => {
    const { html, button } = runThemeScript({ stored: 'dark', prefersDark: false });
    expect(html.attrs['data-theme']).toBe('dark');
    expect(html.attrs['data-bs-theme']).toBe('dark');
    expect(button.attrs['aria-pressed']).toBe('true');
    expect(button.attrs['aria-label']).toBe('Activar modo claro');
  });

  it('ignores an unknown stored value', () => {
    expect(runThemeScript({ stored: 'sepia', prefersDark: false }).html.attrs['data-theme']).toBe('light');
  });

  it('toggles, flips the label and persists the choice', () => {
    const { html, button, store } = runThemeScript({ prefersDark: false });
    button.listeners.click?.();
    expect(html.attrs['data-theme']).toBe('dark');
    expect(html.attrs['data-bs-theme']).toBe('dark');
    expect(button.attrs['aria-pressed']).toBe('true');
    expect(button.attrs['aria-label']).toBe('Activar modo claro');
    expect(store['gn-theme']).toBe('dark');
    button.listeners.click?.();
    expect(html.attrs['data-theme']).toBe('light');
    expect(button.attrs['aria-pressed']).toBe('false');
    expect(button.attrs['aria-label']).toBe('Activar modo oscuro');
    expect(store['gn-theme']).toBe('light');
  });

  it('still works when localStorage is blocked', () => {
    const { html, button } = runThemeScript({ prefersDark: false, storageThrows: true });
    expect(html.attrs['data-theme']).toBe('light');
    button.listeners.click?.();
    expect(html.attrs['data-theme']).toBe('dark');
  });
});
