import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createAuthService, type AuthService } from '../src/services/authService';
import { listPlans } from '../src/models/planModel';
import { findUserByEmail } from '../src/models/userModel';
import { SEED_ADMIN } from '../src/db/init';
import { createTestPool } from './helpers/testDb';
import { TEST_AUTH_CONFIG } from './helpers/authConfig';

let pool: Pool;
let service: AuthService;
let freePlanId: number;

beforeAll(async () => {
  pool = await createTestPool();
  service = createAuthService(pool, TEST_AUTH_CONFIG);
  const plans = await listPlans(pool);
  freePlanId = plans.find((p) => p.name === 'free')!.id;
});

afterAll(async () => {
  await pool.end();
});

const baseInput = () => ({
  name: 'Ana Perez',
  email: 'ana@example.com',
  password: 'Secret123',
  role: 'client' as const,
  planId: freePlanId,
});

describe('plan model', () => {
  it('lists the three seeded plans ordered by price', async () => {
    const plans = await listPlans(pool);
    expect(plans.map((p) => p.name)).toEqual(['free', 'standard', 'premium']);
    expect(plans[1]?.priceUsd).toBeCloseTo(4.99);
  });
});

describe('authService.register', () => {
  it('stores a bcrypt hash and returns the user with role and plan', async () => {
    const user = await service.register(baseInput());
    expect(user).toMatchObject({ name: 'Ana Perez', email: 'ana@example.com', role: 'client', plan: 'free' });
    expect(JSON.stringify(user)).not.toContain('Secret123');

    const stored = await findUserByEmail(pool, 'ana@example.com');
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$10\$/);
    expect(stored?.passwordHash).not.toContain('Secret123');
  });

  it('rejects a duplicate email regardless of case with a 409', async () => {
    await service.register({ ...baseInput(), email: 'dup@example.com' });
    await expect(service.register({ ...baseInput(), email: 'DUP@example.com' })).rejects.toMatchObject({
      status: 409,
    });
  });

  it('rejects the admin role even if the caller bypassed validation', async () => {
    await expect(
      service.register({ ...baseInput(), email: 'evil@example.com', role: 'admin' as never }),
    ).rejects.toMatchObject({ status: 400 });
    expect(await findUserByEmail(pool, 'evil@example.com')).toBeNull();
  });

  it('rejects an unknown plan', async () => {
    await expect(service.register({ ...baseInput(), email: 'noplan@example.com', planId: 9999 })).rejects.toMatchObject({
      status: 400,
    });
  });
});

describe('authService.login', () => {
  it('returns the user and a verifiable token for valid credentials', async () => {
    await service.register({ ...baseInput(), email: 'login@example.com' });
    const { user, token } = await service.login('login@example.com', 'Secret123');
    expect(user.email).toBe('login@example.com');
    expect(service.verifyToken(token)).toBe(user.id);
  });

  it('logs in the seeded admin', async () => {
    const { user } = await service.login(SEED_ADMIN.email, SEED_ADMIN.password);
    expect(user.role).toBe('admin');
  });

  it('gives the same 401 error for a wrong password and an unknown email', async () => {
    await service.register({ ...baseInput(), email: 'known@example.com' });
    const wrongPassword = await service.login('known@example.com', 'Wrong12345').catch((e: unknown) => e);
    const unknownEmail = await service.login('nobody@example.com', 'Secret123').catch((e: unknown) => e);
    expect(wrongPassword).toMatchObject({ status: 401 });
    expect(unknownEmail).toMatchObject({ status: 401 });
    expect((wrongPassword as Error).message).toBe((unknownEmail as Error).message);
  });
});

describe('authService.verifyToken', () => {
  it('returns null for tampered, expired, foreign-secret and malformed tokens', async () => {
    const user = await service.register({ ...baseInput(), email: 'tok@example.com' });
    const good = service.issueToken(user.id);
    expect(service.verifyToken(good)).toBe(user.id);

    const tampered = `${good.slice(0, -2)}${good.endsWith('AA') ? 'BB' : 'AA'}`;
    const expired = jwt.sign({ sub: String(user.id) }, TEST_AUTH_CONFIG.jwtSecret, { expiresIn: -10 });
    const foreign = jwt.sign({ sub: String(user.id) }, 'another-secret-another-secret-12345');
    const unsigned = jwt.sign({ sub: String(user.id) }, '', { algorithm: 'none' });

    for (const bad of [tampered, expired, foreign, unsigned, 'not-a-token', '']) {
      expect(service.verifyToken(bad)).toBeNull();
    }
  });
});
