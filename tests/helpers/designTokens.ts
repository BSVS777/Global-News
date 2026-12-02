import { readFileSync } from 'node:fs';
import path from 'node:path';

export const THEME_CSS_PATH = path.resolve(__dirname, '../../src/public/css/theme.css');
export const THEME_JS_PATH = path.resolve(__dirname, '../../src/public/js/theme.js');

const TOKENS_START = '/* ==== TOKENS START ==== */';
const TOKENS_END = '/* ==== TOKENS END ==== */';

export function readThemeCss(): string {
  return readFileSync(THEME_CSS_PATH, 'utf8');
}

/** The single token block (light + dark) at the top of theme.css. */
export function tokenBlock(css: string): string {
  const start = css.indexOf(TOKENS_START);
  const end = css.indexOf(TOKENS_END);
  if (start === -1 || end === -1 || end < start) throw new Error('theme.css has no TOKENS START/END markers');
  return css.slice(start, end + TOKENS_END.length);
}

export function cssWithoutTokens(css: string): string {
  const block = tokenBlock(css);
  return css.replace(block, '');
}

export type TokenMap = Record<string, string>;

function declarations(body: string): TokenMap {
  const map: TokenMap = {};
  for (const match of body.matchAll(/--gn-([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    const [, name, value] = match;
    if (name && value) map[name] = value.trim();
  }
  return map;
}

/** Resolved token values (var() references followed) for the light or the dark theme. */
export function resolveTokens(css: string, theme: 'light' | 'dark'): TokenMap {
  const block = tokenBlock(css);
  const darkStart = block.indexOf('[data-theme="dark"]');
  if (darkStart === -1) throw new Error('theme.css has no dark token block');
  const light = declarations(block.slice(0, darkStart));
  const merged = theme === 'dark' ? { ...light, ...declarations(block.slice(darkStart)) } : light;
  const resolve = (value: string, depth = 0): string => {
    if (depth > 8) throw new Error(`Circular token reference: ${value}`);
    const ref = /^var\(--gn-([a-z0-9-]+)\)$/.exec(value);
    if (!ref || !ref[1]) return value;
    const next = merged[ref[1]];
    if (next === undefined) throw new Error(`Unknown token --gn-${ref[1]}`);
    return resolve(next, depth + 1);
  };
  return Object.fromEntries(Object.entries(merged).map(([name, value]) => [name, resolve(value)]));
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match || !match[1]) throw new Error(`Expected a 6-digit hex colour, got "${hex}"`);
  const n = parseInt(match[1], 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** WCAG 2.x contrast ratio between two 6-digit hex colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
