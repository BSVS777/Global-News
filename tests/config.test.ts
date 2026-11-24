import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env';

const valid = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  JWT_SECRET: 'a'.repeat(32),
};

describe('loadConfig', () => {
  it('applies defaults and coerces the port', () => {
    const config = loadConfig({ ...valid, PORT: '4100' });
    expect(config.port).toBe(4100);
    expect(config.nodeEnv).toBe('development');
    expect(config.jwtExpiresIn).toBe('2h');
  });

  it('fails fast when a required variable is missing', () => {
    expect(() => loadConfig({ JWT_SECRET: valid.JWT_SECRET })).toThrow(/DATABASE_URL/);
  });

  it('rejects a weak JWT secret', () => {
    expect(() => loadConfig({ ...valid, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });
});
