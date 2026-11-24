// Type declarations for the browser ES module widgets.js (plain JavaScript, no build step).

export interface WeatherCondition {
  label: string;
  icon: string;
}
export interface WeatherData {
  temperature: number;
  weatherCode: number;
}
export interface FxRate {
  code: string;
  value: number;
}
export interface FxData {
  updatedAt: Date | null;
  rates: FxRate[];
}
export type WidgetStatus = 'loading' | 'ready' | 'error';
export interface WidgetState<T = unknown> {
  status: WidgetStatus;
  data: T | null;
  message: string | null;
}
export interface CacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface FetchJsonOptions {
  timeoutMs?: number;
  fetchImpl?: (
    url: string,
    init: { signal: AbortSignal; headers?: Record<string, string> },
  ) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
}

export const REQUEST_TIMEOUT_MS: number;
export const CACHE_TTL_MS: number;
export const DEFAULT_LOCATION: Readonly<{ name: string; latitude: number; longitude: number }>;
export const FX_CURRENCIES: readonly string[];

export function mapWeatherCode(code: unknown): WeatherCondition;
export function formatTemperature(value: unknown): string;
export function buildWeatherUrl(latitude: number, longitude: number): string;
export function buildFxUrl(): string;
export function parseWeather(json: unknown): WeatherData;
export function parseRates(json: unknown, codes?: readonly string[]): FxData;
export function formatRate(code: string, value: number): string;
export function formatUpdatedAt(date: Date | null, timeZone?: string): string;
export function buildWidgetState<T>(input: {
  status: WidgetStatus;
  data?: T | null;
  error?: { name?: string } | null;
}): WidgetState<T>;
export function fetchJson(url: string, options?: FetchJsonOptions): Promise<unknown>;
export function readCache(storage: CacheStorage | null, key: string, now?: number): unknown;
export function writeCache(storage: CacheStorage | null, key: string, value: unknown, now?: number): void;
export function initWidgets(doc?: unknown): void;
