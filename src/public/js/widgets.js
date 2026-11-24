// Home page widgets: weather (Open-Meteo) and exchange rates (open.er-api.com).
// Both services are public and need no API key. Each widget loads on its own, shows a
// loading skeleton, and degrades to an error state with a "Reintentar" button, so one
// failing service never affects the other widget or the page.
//
// The first half of this file is pure (no DOM, no globals) and is unit-tested from Node.
// The DOM glue at the bottom only runs in a browser.

export const REQUEST_TIMEOUT_MS = 6000;
export const CACHE_TTL_MS = 10 * 60 * 1000;
export const DEFAULT_LOCATION = Object.freeze({ name: 'San José, Costa Rica', latitude: 9.93, longitude: -84.08 });
export const FX_CURRENCIES = Object.freeze(['CRC', 'EUR', 'MXN']);

const UNKNOWN_WEATHER = Object.freeze({ label: 'Condición desconocida', icon: '\u{1F321}️' });

// WMO weather interpretation codes, grouped as documented by Open-Meteo.
const WEATHER_CODES = new Map([
  [0, { label: 'Despejado', icon: '☀️' }],
  [1, { label: 'Mayormente despejado', icon: '\u{1F324}️' }],
  [2, { label: 'Parcialmente nublado', icon: '⛅' }],
  [3, { label: 'Nublado', icon: '☁️' }],
  [45, { label: 'Niebla', icon: '\u{1F32B}️' }],
  [48, { label: 'Niebla con escarcha', icon: '\u{1F32B}️' }],
  [51, { label: 'Llovizna ligera', icon: '\u{1F326}️' }],
  [53, { label: 'Llovizna', icon: '\u{1F326}️' }],
  [55, { label: 'Llovizna intensa', icon: '\u{1F326}️' }],
  [56, { label: 'Llovizna helada', icon: '\u{1F327}️' }],
  [57, { label: 'Llovizna helada intensa', icon: '\u{1F327}️' }],
  [61, { label: 'Lluvia', icon: '\u{1F327}️' }],
  [63, { label: 'Lluvia moderada', icon: '\u{1F327}️' }],
  [65, { label: 'Lluvia fuerte', icon: '\u{1F327}️' }],
  [66, { label: 'Lluvia helada', icon: '\u{1F327}️' }],
  [67, { label: 'Lluvia helada fuerte', icon: '\u{1F327}️' }],
  [71, { label: 'Nevada ligera', icon: '\u{1F328}️' }],
  [73, { label: 'Nevada', icon: '\u{1F328}️' }],
  [75, { label: 'Nevada fuerte', icon: '❄️' }],
  [77, { label: 'Granizo fino', icon: '\u{1F328}️' }],
  [80, { label: 'Chubascos ligeros', icon: '\u{1F326}️' }],
  [81, { label: 'Chubascos', icon: '\u{1F327}️' }],
  [82, { label: 'Chubascos violentos', icon: '⛈️' }],
  [85, { label: 'Chubascos de nieve', icon: '\u{1F328}️' }],
  [86, { label: 'Chubascos de nieve fuertes', icon: '❄️' }],
  [95, { label: 'Tormenta', icon: '⛈️' }],
  [96, { label: 'Tormenta con granizo', icon: '⛈️' }],
  [99, { label: 'Tormenta con granizo fuerte', icon: '⛈️' }],
]);

/** Maps a WMO weather code to a Spanish label and an emoji; unknown codes get a neutral entry. */
export function mapWeatherCode(code) {
  if (typeof code !== 'number') return UNKNOWN_WEATHER;
  return WEATHER_CODES.get(code) ?? UNKNOWN_WEATHER;
}

/** "24 °C" rounded to a whole degree; "-- °C" when the value is not a finite number. */
export function formatTemperature(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-- °C';
  const rounded = Math.round(value);
  return `${rounded === 0 ? 0 : rounded} °C`;
}

export function buildWeatherUrl(latitude, longitude) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'temperature_2m,weather_code',
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

export function buildFxUrl() {
  return 'https://open.er-api.com/v6/latest/USD';
}

/** Validates an Open-Meteo response and returns only what the widget needs. */
export function parseWeather(json) {
  const current = json && typeof json === 'object' ? json.current : undefined;
  if (!current || typeof current.temperature_2m !== 'number' || typeof current.weather_code !== 'number') {
    throw new Error('Unexpected weather response');
  }
  return { temperature: current.temperature_2m, weatherCode: current.weather_code };
}

/** Validates an ExchangeRate-API (USD base) response and keeps the requested currencies in order. */
export function parseRates(json, codes = FX_CURRENCIES) {
  if (!json || typeof json !== 'object' || json.result !== 'success' || typeof json.rates !== 'object' || json.rates === null) {
    throw new Error('Unexpected exchange-rate response');
  }
  const rates = codes.map((code) => {
    const value = json.rates[code];
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`Missing rate for ${code}`);
    return { code, value };
  });
  const unix = json.time_last_update_unix;
  const updatedAt = typeof unix === 'number' && Number.isFinite(unix) ? new Date(unix * 1000) : null;
  return { updatedAt, rates };
}

/** Colon and CRC rates read better with 2 decimals; small-value currencies keep 4. */
export function formatRate(code, value) {
  const digits = value >= 10 ? 2 : 4;
  return new Intl.NumberFormat('es', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

export function formatUpdatedAt(date, timeZone) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return 'Actualización no disponible';
  const options = { dateStyle: 'medium', timeStyle: 'short' };
  if (timeZone) options.timeZone = timeZone;
  return new Intl.DateTimeFormat('es', options).format(date);
}

/** Single place that decides what a widget shows: loading, ready (with data) or error (with a message). */
export function buildWidgetState({ status, data = null, error = null }) {
  if (status === 'loading') return { status: 'loading', data: null, message: null };
  if (status === 'ready' && data !== null && data !== undefined) return { status: 'ready', data, message: null };
  const message = error && error.name === 'TimeoutError'
    ? 'El servicio tardó demasiado en responder.'
    : 'No se pudo cargar la información.';
  return { status: 'error', data: null, message };
}

/** GET + JSON with a hard timeout. Rejects with a TimeoutError when the request is aborted by the timer. */
export async function fetchJson(url, { timeoutMs = REQUEST_TIMEOUT_MS, fetchImpl } = {}) {
  const doFetch = fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await doFetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    if (timedOut) throw Object.assign(new Error('Request timed out'), { name: 'TimeoutError' });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Reads a fresh entry (younger than the TTL) from a sessionStorage-like object; never throws. */
export function readCache(storage, key, now = Date.now()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || typeof entry.savedAt !== 'number' || now - entry.savedAt > CACHE_TTL_MS) return null;
    return entry.value ?? null;
  } catch {
    return null;
  }
}

export function writeCache(storage, key, value, now = Date.now()) {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify({ savedAt: now, value }));
  } catch {
    // Storage may be full or blocked; the cache is only an optimisation.
  }
}

// ---------------------------------------------------------------------------
// DOM glue (browser only)
// ---------------------------------------------------------------------------

function safeStorage() {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function skeleton(widthClass, height) {
  const bar = el('span', `gn-skeleton ${widthClass}`);
  bar.style.height = height;
  return bar;
}

function renderLoading(body) {
  body.replaceChildren();
  body.setAttribute('aria-busy', 'true');
  const wrap = el('div', 'd-grid gap-2');
  wrap.setAttribute('role', 'status');
  wrap.append(skeleton('w-50', '2.5rem'), skeleton('w-75', '1rem'), skeleton('w-100', '1rem'));
  const hidden = el('span', 'visually-hidden', 'Cargando...');
  wrap.append(hidden);
  body.append(wrap);
}

function renderError(body, message, onRetry) {
  body.replaceChildren();
  body.setAttribute('aria-busy', 'false');
  const wrap = el('div', 'gn-widget-error');
  wrap.setAttribute('role', 'alert');
  wrap.append(el('p', 'mb-2 small', message));
  const retry = el('button', 'btn btn-outline-primary btn-sm', 'Reintentar');
  retry.type = 'button';
  retry.setAttribute('data-widget-retry', '');
  retry.addEventListener('click', onRetry);
  wrap.append(retry);
  body.append(wrap);
}

function renderWeather(body, data) {
  const condition = mapWeatherCode(data.weatherCode);
  body.replaceChildren();
  body.setAttribute('aria-busy', 'false');
  const row = el('div', 'd-flex align-items-center gap-3');
  const icon = el('span', 'gn-widget-icon', condition.icon);
  icon.setAttribute('aria-hidden', 'true');
  const info = el('div');
  info.append(el('div', 'gn-widget-temp', formatTemperature(data.temperature)), el('div', 'text-muted small', condition.label));
  row.append(icon, info);
  body.append(row);
}

function renderRates(body, data) {
  body.replaceChildren();
  body.setAttribute('aria-busy', 'false');
  body.append(el('p', 'small text-muted mb-2', '1 USD equivale a:'));
  for (const rate of data.rates) {
    const row = el('div', 'gn-rate-row');
    row.append(el('span', null, rate.code), el('strong', null, formatRate(rate.code, rate.value)));
    body.append(row);
  }
  body.append(el('p', 'small text-muted mt-2 mb-0', `Actualizado: ${formatUpdatedAt(data.updatedAt)}`));
}

function render(body, state, renderReady, retry) {
  if (state.status === 'loading') renderLoading(body);
  else if (state.status === 'ready') renderReady(body, state.data);
  else renderError(body, state.message, retry);
}

/**
 * Generic loader: shows the skeleton, serves a fresh cached value when there is one,
 * otherwise fetches. Every failure is turned into the error state; nothing is re-thrown.
 */
async function loadInto(body, { cacheKey, fetchData, renderReady }) {
  const retry = () => void loadInto(body, { cacheKey, fetchData, renderReady });
  const storage = safeStorage();
  const cached = readCache(storage, cacheKey);
  if (cached) {
    render(body, buildWidgetState({ status: 'ready', data: reviveCached(cached) }), renderReady, retry);
    return;
  }
  render(body, buildWidgetState({ status: 'loading' }), renderReady, retry);
  try {
    const data = await fetchData();
    writeCache(storage, cacheKey, data);
    render(body, buildWidgetState({ status: 'ready', data }), renderReady, retry);
  } catch (error) {
    render(body, buildWidgetState({ status: 'error', error }), renderReady, retry);
  }
}

// JSON turns Date into a string; the FX widget needs a Date again.
function reviveCached(value) {
  if (value && typeof value === 'object' && typeof value.updatedAt === 'string') {
    return { ...value, updatedAt: new Date(value.updatedAt) };
  }
  return value;
}

function initWeather(root) {
  const body = root.querySelector('[data-widget-body]');
  const place = root.querySelector('[data-widget-place]');
  const note = root.querySelector('[data-widget-note]');
  const button = root.querySelector('[data-widget-geolocate]');
  if (!body) return;
  let location = { ...DEFAULT_LOCATION };

  const load = () => {
    if (place) place.textContent = location.name;
    return loadInto(body, {
      cacheKey: `gn:weather:${location.latitude.toFixed(2)},${location.longitude.toFixed(2)}`,
      fetchData: async () => parseWeather(await fetchJson(buildWeatherUrl(location.latitude, location.longitude))),
      renderReady: renderWeather,
    });
  };

  if (button) {
    if (!('geolocation' in navigator)) {
      button.hidden = true;
    } else {
      button.addEventListener('click', () => {
        if (note) note.textContent = '';
        button.disabled = true;
        navigator.geolocation.getCurrentPosition(
          (position) => {
            location = { name: 'Tu ubicación', latitude: position.coords.latitude, longitude: position.coords.longitude };
            button.disabled = false;
            void load();
          },
          () => {
            button.disabled = false;
            if (note) note.textContent = 'No pudimos acceder a tu ubicación. Mostramos San José.';
          },
          { timeout: 8000, maximumAge: 600000 },
        );
      });
    }
  }
  void load();
}

function initFx(root) {
  const body = root.querySelector('[data-widget-body]');
  if (!body) return;
  void loadInto(body, {
    cacheKey: 'gn:fx:usd',
    fetchData: async () => parseRates(await fetchJson(buildFxUrl())),
    renderReady: renderRates,
  });
}

const INITIALIZERS = { weather: initWeather, fx: initFx };

export function initWidgets(doc = globalThis.document) {
  if (!doc) return;
  doc.querySelectorAll('[data-widget]').forEach((root) => {
    const init = INITIALIZERS[root.getAttribute('data-widget')];
    if (!init) return;
    try {
      init(root);
    } catch (error) {
      // A broken widget must never break the page or its sibling widgets.
      console.error('Widget failed to start', error);
    }
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initWidgets());
  else initWidgets();
}
