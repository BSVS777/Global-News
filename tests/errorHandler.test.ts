import request from 'supertest';
import { z } from 'zod';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { createApp } from '../src/app';
import { asyncHandler } from '../src/middlewares/asyncHandler';
import { validate } from '../src/middlewares/validate';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../src/errors/AppError';
import { createTestPool } from './helpers/testDb';

let pool: Pool;

const echoSchema = z.object({ name: z.string().min(2), age: z.coerce.number().int().min(0) });

function buildApp() {
  return createApp(pool, {
    mountRoutes: (app) => {
      app.post('/api/echo', validate(echoSchema), (req, res) => {
        res.json({ received: req.body });
      });
      app.get('/api/boom', () => {
        throw new Error('db password is hunter2');
      });
      app.get(
        '/api/async-boom',
        asyncHandler(async () => {
          await Promise.resolve();
          throw new Error('async secret');
        }),
      );
      app.get('/api/not-found', () => {
        throw new NotFoundError('News not found');
      });
      app.get('/api/unauthorized', () => {
        throw new UnauthorizedError();
      });
      app.get('/api/forbidden', () => {
        throw new ForbiddenError('Premium only');
      });
      app.get('/page-boom', () => {
        throw new Error('internal html secret');
      });
      app.get('/page-forbidden', () => {
        throw new ForbiddenError('Premium only');
      });
    },
  });
}

beforeAll(async () => {
  pool = await createTestPool();
});

afterAll(async () => {
  await pool.end();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('validate middleware', () => {
  it('returns 400 with field details for an invalid body', async () => {
    const res = await request(buildApp()).post('/api/echo').send({ name: 'x', age: -3 });
    expect(res.status).toBe(400);
    expect(res.body.error.status).toBe(400);
    const fields = (res.body.error.details as { path: string }[]).map((d) => d.path).sort();
    expect(fields).toEqual(['age', 'name']);
  });

  it('passes the parsed (coerced) body to the handler when valid', async () => {
    const res = await request(buildApp()).post('/api/echo').send({ name: 'Ana', age: '30' });
    expect(res.status).toBe(200);
    expect(res.body.received).toEqual({ name: 'Ana', age: 30 });
  });

  it('returns 400 for malformed JSON instead of a 500', async () => {
    const res = await request(buildApp()).post('/api/echo').set('Content-Type', 'application/json').send('{"name": ');
    expect(res.status).toBe(400);
    expect(res.body.error.status).toBe(400);
  });
});

describe('typed application errors', () => {
  it.each([
    ['/api/not-found', 404, 'News not found'],
    ['/api/unauthorized', 401, 'Unauthorized'],
    ['/api/forbidden', 403, 'Premium only'],
  ])('%s maps to %i', async (path, status, message) => {
    const res = await request(buildApp()).get(path);
    expect(res.status).toBe(status);
    expect(res.body.error.message).toBe(message);
  });
});

describe('404 handling', () => {
  it('returns JSON for unknown /api routes', async () => {
    const res = await request(buildApp()).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body.error.status).toBe(404);
  });

  it('renders the HTML error view for unknown pages', async () => {
    const res = await request(buildApp()).get('/does-not-exist').set('Accept', 'text/html');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.text).toContain('404');
  });

  it('renders the HTML error view for typed errors on pages', async () => {
    const res = await request(buildApp()).get('/page-forbidden').set('Accept', 'text/html');
    expect(res.status).toBe(403);
    expect(res.text).toContain('Premium only');
  });
});

describe('500 handling', () => {
  it('hides internals in JSON and keeps the server alive', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const app = buildApp();

    const res = await request(app).get('/api/boom');
    expect(res.status).toBe(500);
    expect(res.body.error.message).toBe('Internal server error');
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
    expect(JSON.stringify(res.body)).not.toContain('stack');

    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
  });

  it('catches rejections from async handlers', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await request(buildApp()).get('/api/async-boom');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('async secret');
  });

  it('hides internals in the HTML view', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await request(buildApp()).get('/page-boom').set('Accept', 'text/html');
    expect(res.status).toBe(500);
    expect(res.text).not.toContain('internal html secret');
  });

  it('logs the original error server-side', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await request(buildApp()).get('/api/boom');
    expect(spy).toHaveBeenCalled();
  });
});
