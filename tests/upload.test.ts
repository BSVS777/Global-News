import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createUploadService, MAX_COVER_BYTES, type UploadService } from '../src/services/uploadService';
import { GIF_BYTES, HTML_BYTES, JPEG_BYTES, PNG_1X1, WEBP_BYTES } from './helpers/images';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

let pool: Pool;
let dir: string;
let uploads: UploadService;

beforeAll(async () => {
  pool = await createTestPool();
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'globalnews-upload-'));
  uploads = createUploadService(dir);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const app = () =>
  buildTestApp(pool, {
    uploadsDir: dir,
    mountRoutes: (a) => {
      a.post('/api/_t/upload', ...uploads.coverUpload, (req, res) => {
        res.json({ url: req.coverUrl ?? null, title: (req.body as { title?: string }).title ?? null });
      });
    },
  });

const files = async () => readdir(dir);

describe('cover upload', () => {
  it('accepts a valid PNG, stores it under a random name and serves it from /uploads', async () => {
    const res = await request(app()).post('/api/_t/upload').field('title', 'hello').attach('cover', PNG_1X1, { filename: 'my photo.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('hello');
    expect(res.body.url).toMatch(/^\/uploads\/[a-f0-9]{32}\.png$/);
    expect(res.body.url).not.toContain('photo');

    expect(await files()).toEqual([path.basename(res.body.url as string)]);
    const served = await request(app()).get(res.body.url as string);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toContain('image/png');
  });

  it('accepts JPEG and WEBP', async () => {
    const jpeg = await request(app()).post('/api/_t/upload').attach('cover', JPEG_BYTES, { filename: 'a.jpg', contentType: 'image/jpeg' });
    const webp = await request(app()).post('/api/_t/upload').attach('cover', WEBP_BYTES, { filename: 'a.webp', contentType: 'image/webp' });
    expect(jpeg.body.url).toMatch(/\.jpg$/);
    expect(webp.body.url).toMatch(/\.webp$/);
  });

  it('continues without a url when no file is sent', async () => {
    const res = await request(app()).post('/api/_t/upload').field('title', 'no cover');
    expect(res.status).toBe(200);
    expect(res.body.url).toBeNull();
  });

  it('rejects a disallowed mime type with a 400 and stores nothing', async () => {
    const res = await request(app()).post('/api/_t/upload').attach('cover', Buffer.from('plain text'), { filename: 'notes.txt', contentType: 'text/plain' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/JPG, PNG o WEBP/);
    expect(await files()).toEqual([]);
  });

  it('rejects a spoofed file: image extension and mime type but HTML content', async () => {
    const res = await request(app()).post('/api/_t/upload').attach('cover', HTML_BYTES, { filename: 'evil.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(await files()).toEqual([]);
  });

  it('rejects a GIF disguised as a PNG', async () => {
    const res = await request(app()).post('/api/_t/upload').attach('cover', GIF_BYTES, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(await files()).toEqual([]);
  });

  it('rejects content whose real type differs from the declared one', async () => {
    const res = await request(app()).post('/api/_t/upload').attach('cover', PNG_1X1, { filename: 'a.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(400);
    expect(await files()).toEqual([]);
  });

  it('rejects files over 2 MB with a 400', async () => {
    const big = Buffer.concat([PNG_1X1, Buffer.alloc(MAX_COVER_BYTES)]);
    const res = await request(app()).post('/api/_t/upload').attach('cover', big, { filename: 'big.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/2 MB/);
    expect(await files()).toEqual([]);
  });

  it('rejects files sent under an unexpected field name', async () => {
    const res = await request(app()).post('/api/_t/upload').attach('avatar', PNG_1X1, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(await files()).toEqual([]);
  });
});

describe('remove', () => {
  it('deletes a stored cover by its public url', async () => {
    await writeFile(path.join(dir, 'a'.repeat(32) + '.png'), PNG_1X1);
    await uploads.remove(`/uploads/${'a'.repeat(32)}.png`);
    expect(await files()).toEqual([]);
  });

  it('ignores null, missing files and urls outside the uploads folder', async () => {
    await writeFile(path.join(dir, 'keep.txt'), 'x');
    await uploads.remove(null);
    await uploads.remove(`/uploads/${'b'.repeat(32)}.png`);
    await uploads.remove('/uploads/../keep.txt');
    await uploads.remove('/uploads/keep.txt');
    await uploads.remove('https://example.com/x.png');
    expect(existsSync(path.join(dir, 'keep.txt'))).toBe(true);
  });
});
