import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdService, type AdService } from '../src/services/adService';
import type { AdContent } from '../src/types/ads';
import { adContent, card, createAdvertiser, packageIdByName } from './helpers/ads';
import { adminId } from './helpers/fixtures';
import { buildTestApp } from './helpers/testApp';
import { createTestPool } from './helpers/testDb';

let pool: Pool;
let app: Express;
let service: AdService;
let admin: number;
let owner: number;
let basic: number;
let uploadsDir: string;

beforeAll(async () => {
  uploadsDir = await mkdtemp(path.join(os.tmpdir(), 'globalnews-public-ads-'));
  pool = await createTestPool();
  app = buildTestApp(pool, { uploadsDir });
  service = createAdService(pool);
  admin = await adminId(pool);
  owner = await createAdvertiser(pool);
  basic = await packageIdByName(pool, 'Basic');
});

afterAll(async () => {
  await pool.end();
  await rm(uploadsDir, { recursive: true, force: true });
});

// Every test starts from a home page without ads.
beforeEach(async () => {
  await pool.query('DELETE FROM ad_submissions');
});

async function publish(content: Partial<AdContent>, imageUrl: string | null = null): Promise<number> {
  const ad = await service.submit(owner, basic, adContent(content), imageUrl);
  await service.pay(owner, ad.id, card());
  await service.approve(admin, ad.id);
  return ad.id;
}

const home = async (): Promise<string> => (await request(app).get('/')).text;

describe('public home ads block', () => {
  it('shows no advertising block when there are no live ads', async () => {
    const html = await home();
    expect(html).not.toContain('data-ad-card');
    expect(html).not.toContain('Publicidad');
  });

  it('shows an approved, paid ad as a labelled card for anonymous visitors', async () => {
    await publish(
      { title: 'Fresh trail shoes', body: 'Light shoes designed for long mountain routes.', linkUrl: 'https://shoes.test/offer' },
      '/uploads/0123456789abcdef0123456789abcdef.png',
    );
    const html = await home();
    expect(html).toContain('data-ad-card');
    expect(html).toContain('Publicidad');
    expect(html).toContain('Fresh trail shoes');
    expect(html).toContain('Light shoes designed for long mountain routes.');
    expect(html).toContain('src="/uploads/0123456789abcdef0123456789abcdef.png"');
    expect(html).toContain('href="https://shoes.test/offer"');
    expect(html).toContain('rel="sponsored noopener noreferrer"');
  });

  it('does not show pending, unpaid, rejected or expired ads', async () => {
    await publish({ title: 'Live ad' });

    await service.submit(owner, basic, adContent({ title: 'Unpaid pending ad' }), null);

    const paidPending = await service.submit(owner, basic, adContent({ title: 'Paid pending ad' }), null);
    await service.pay(owner, paidPending.id, card());

    const rejected = await service.submit(owner, basic, adContent({ title: 'Rejected ad' }), null);
    await service.reject(admin, rejected.id, 'No');

    const expiredId = await publish({ title: 'Expired ad' });
    await pool.query('UPDATE ad_submissions SET ends_at = $1 WHERE id = $2', [new Date(2000, 0, 1), expiredId]);

    const html = await home();
    expect(html).toContain('Live ad');
    for (const hidden of ['Unpaid pending ad', 'Paid pending ad', 'Rejected ad', 'Expired ad']) {
      expect(html).not.toContain(hidden);
    }
  });

  it('shows at most three ads, newest approval first', async () => {
    for (let i = 1; i <= 5; i += 1) await publish({ title: `Numbered ad ${i}` });
    const html = await home();
    expect((html.match(/data-ad-card/g) ?? []).length).toBe(3);
    expect(html).toContain('Numbered ad 5');
    expect(html).not.toContain('Numbered ad 1');
  });

  it('escapes user content, including a script in the title', async () => {
    await publish({
      title: '<script>alert("xss")</script>',
      body: '<img src=x onerror=alert(1)> body text of the ad',
    });
    const html = await home();
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;alert(&#34;xss&#34;)&lt;/script&gt;');
  });

  it('renders no link for an ad without a website', async () => {
    await publish({ title: 'Linkless ad', linkUrl: null });
    const html = await home();
    expect(html).toContain('Linkless ad');
    expect(html).not.toContain('rel="sponsored');
  });

  it('keeps the news list working next to the ads', async () => {
    await publish({ title: 'Side ad' });
    const html = await home();
    expect(html).toContain('data-news-card');
  });
});
