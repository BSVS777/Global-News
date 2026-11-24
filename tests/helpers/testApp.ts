import type { Pool } from 'pg';
import { createApp, type AppOptions } from '../../src/app';
import type { AuthConfig } from '../../src/types/auth';
import { TEST_AUTH_CONFIG } from './authConfig';

export { TEST_AUTH_CONFIG };

/** App wired with a deterministic auth config so tests can forge or tamper with tokens. */
export function buildTestApp(pool: Pool, options: Omit<AppOptions, 'config'> & { config?: AuthConfig } = {}) {
  return createApp(pool, { ...options, config: options.config ?? TEST_AUTH_CONFIG });
}
