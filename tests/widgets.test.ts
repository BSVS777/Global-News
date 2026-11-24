import { describe, expect, it, vi } from 'vitest';
import {
  buildFxUrl,
  buildWeatherUrl,
  buildWidgetState,
  fetchJson,
  formatRate,
  formatTemperature,
  formatUpdatedAt,
  mapWeatherCode,
  parseRates,
  parseWeather,
  readCache,
  writeCache,
  type CacheStorage,
} from '../src/public/js/widgets.js';

describe('mapWeatherCode', () => {
  it.each([
    [0, 'Despejado'],
    [2, 'Parcialmente nublado'],
    [45, 'Niebla'],
    [61, 'Lluvia'],
    [95, 'Tormenta'],
  ])('maps WMO code %i to "%s"', (code, label) => {
    const result = mapWeatherCode(code);
    expect(result.label).toBe(label);
    expect(result.icon.length).toBeGreaterThan(0);
  });

  it('falls back to a neutral entry for unknown or invalid codes', () => {
    expect(mapWeatherCode(12345).label).toBe('Condición desconocida');
    expect(mapWeatherCode(Number.NaN).label).toBe('Condición desconocida');
    expect(mapWeatherCode(null).label).toBe('Condición desconocida');
  });
});

describe('formatTemperature', () => {
  it('rounds to a whole degree with the unit', () => {
    expect(formatTemperature(24.4)).toBe('24 °C');
    expect(formatTemperature(24.6)).toBe('25 °C');
    expect(formatTemperature(-3.2)).toBe('-3 °C');
  });

  it('avoids "-0 °C" and handles missing values', () => {
    expect(formatTemperature(-0.2)).toBe('0 °C');
    expect(formatTemperature(undefined)).toBe('-- °C');
    expect(formatTemperature(Number.NaN)).toBe('-- °C');
    expect(formatTemperature('21')).toBe('-- °C');
  });
});

describe('parseWeather', () => {
  it('extracts the current temperature and weather code', () => {
    expect(parseWeather({ current: { temperature_2m: 27.3, weather_code: 3 } })).toEqual({ temperature: 27.3, weatherCode: 3 });
  });

  it('rejects payloads without current conditions', () => {
    expect(() => parseWeather({})).toThrow();
    expect(() => parseWeather(null)).toThrow();
    expect(() => parseWeather({ current: { temperature_2m: 'x', weather_code: 3 } })).toThrow();
  });
});

describe('buildWeatherUrl / buildFxUrl', () => {
  it('builds the Open-Meteo request without an API key', () => {
    const url = new URL(buildWeatherUrl(9.93, -84.08));
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(url.searchParams.get('latitude')).toBe('9.93');
    expect(url.searchParams.get('longitude')).toBe('-84.08');
    expect(url.searchParams.get('current')).toBe('temperature_2m,weather_code');
  });

  it('uses the open ExchangeRate-API endpoint with USD as base', () => {
    expect(buildFxUrl()).toBe('https://open.er-api.com/v6/latest/USD');
  });
});

describe('parseRates', () => {
  const payload = {
    result: 'success',
    time_last_update_unix: 1_767_225_600,
    rates: { USD: 1, CRC: 505.25, EUR: 0.92, MXN: 17.1, JPY: 150 },
  };

  it('keeps only the requested currencies, in the requested order', () => {
    const parsed = parseRates(payload, ['CRC', 'EUR', 'MXN']);
    expect(parsed.rates).toEqual([
      { code: 'CRC', value: 505.25 },
      { code: 'EUR', value: 0.92 },
      { code: 'MXN', value: 17.1 },
    ]);
    expect(parsed.updatedAt?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('defaults to CRC, EUR and MXN', () => {
    expect(parseRates(payload).rates.map((r) => r.code)).toEqual(['CRC', 'EUR', 'MXN']);
  });

  it('tolerates a missing update time', () => {
    expect(parseRates({ result: 'success', rates: { CRC: 500, EUR: 1, MXN: 2 } }).updatedAt).toBeNull();
  });

  it('throws on an unsuccessful result or a missing currency', () => {
    expect(() => parseRates({ result: 'error', 'error-type': 'quota-reached' })).toThrow();
    expect(() => parseRates({ result: 'success', rates: { CRC: 500 } })).toThrow(/EUR/);
    expect(() => parseRates({ result: 'success', rates: { CRC: 'x', EUR: 1, MXN: 1 } })).toThrow();
    expect(() => parseRates(undefined)).toThrow();
  });
});

describe('formatRate / formatUpdatedAt', () => {
  it('formats rates with locale grouping and a code-specific precision', () => {
    expect(formatRate('CRC', 505.254)).toBe('505,25');
    expect(formatRate('EUR', 0.9234)).toBe('0,9234');
  });

  it('formats the update time and tolerates null', () => {
    expect(formatUpdatedAt(null)).toBe('Actualización no disponible');
    expect(formatUpdatedAt(new Date('2026-01-01T15:30:00Z'), 'UTC')).toMatch(/15:30/);
  });
});

describe('buildWidgetState', () => {
  it('describes a loading widget without data', () => {
    expect(buildWidgetState({ status: 'loading' })).toEqual({ status: 'loading', data: null, message: null });
  });

  it('describes a ready widget with its data', () => {
    expect(buildWidgetState({ status: 'ready', data: { a: 1 } })).toEqual({ status: 'ready', data: { a: 1 }, message: null });
  });

  it('turns an error into a friendly Spanish message', () => {
    const state = buildWidgetState({ status: 'error', error: new Error('boom') });
    expect(state.status).toBe('error');
    expect(state.data).toBeNull();
    expect(state.message).toBe('No se pudo cargar la información.');
  });

  it('reports timeouts distinctly', () => {
    const timeout = Object.assign(new Error('aborted'), { name: 'TimeoutError' });
    expect(buildWidgetState({ status: 'error', error: timeout }).message).toBe('El servicio tardó demasiado en responder.');
  });

  it('treats ready without data, or an unknown status, as an error', () => {
    expect(buildWidgetState({ status: 'ready', data: null }).status).toBe('error');
    expect(buildWidgetState({ status: 'nonsense' as never }).status).toBe('error');
  });
});

describe('fetchJson', () => {
  it('returns parsed JSON for a successful response', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ hello: 'world' }) });
    await expect(fetchJson('https://example.test/a', { fetchImpl })).resolves.toEqual({ hello: 'world' });
    expect(fetchImpl).toHaveBeenCalledWith('https://example.test/a', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('rejects on a non-2xx response', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 503, json: () => Promise.resolve({}) });
    await expect(fetchJson('https://example.test/a', { fetchImpl })).rejects.toThrow(/503/);
  });

  it('aborts after the timeout and rejects with a TimeoutError', async () => {
    const fetchImpl = vi.fn((_url: string, init: { signal: AbortSignal }) =>
      new Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      }),
    );
    const error = await fetchJson('https://example.test/slow', { fetchImpl, timeoutMs: 20 }).catch((e: unknown) => e);
    expect((error as Error).name).toBe('TimeoutError');
  });

  it('propagates network failures', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(fetchJson('https://example.test/a', { fetchImpl })).rejects.toThrow('Failed to fetch');
  });
});

describe('session cache', () => {
  function memoryStorage(): CacheStorage & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
    };
  }

  it('returns a value within the TTL and nothing after it', () => {
    const storage = memoryStorage();
    writeCache(storage, 'k', { v: 1 }, 1_000);
    expect(readCache(storage, 'k', 1_000 + 9 * 60_000)).toEqual({ v: 1 });
    expect(readCache(storage, 'k', 1_000 + 10 * 60_000 + 1)).toBeNull();
  });

  it('ignores corrupted entries and missing storage', () => {
    const storage = memoryStorage();
    storage.data.set('k', '{not json');
    expect(readCache(storage, 'k', 0)).toBeNull();
    expect(readCache(null, 'k', 0)).toBeNull();
    expect(() => writeCache(null, 'k', 1, 0)).not.toThrow();
  });

  it('never throws when the storage itself throws', () => {
    const broken: CacheStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readCache(broken, 'k', 0)).toBeNull();
    expect(() => writeCache(broken, 'k', 1, 0)).not.toThrow();
  });
});
