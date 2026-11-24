import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { adminId } from './helpers/fixtures';
import { adContent, card, CARD_DECLINED, createAdvertiser, CVC, packageIdByName } from './helpers/ads';
import { createTestPool } from './helpers/testDb';
import { createAdService, type AdService } from '../src/services/adService';
import { createMockPaymentGateway, type ChargeRequest, type PaymentGateway } from '../src/services/paymentGateway';

const DAY = 24 * 60 * 60 * 1000;

let pool: Pool;
let service: AdService;
let admin: number;
let owner: number;
let other: number;
let basic: number; // 19.99 USD, 7 days
let pro: number; // 69.99 USD, 30 days
let clock: Date;
let charges: ChargeRequest[];

/** Wraps the mock gateway so tests can see exactly what the service asks it to charge. */
function recordingGateway(): PaymentGateway {
  const inner = createMockPaymentGateway();
  return {
    charge: (request) => {
      charges.push(request);
      return inner.charge(request);
    },
  };
}

beforeAll(async () => {
  pool = await createTestPool();
  admin = await adminId(pool);
  basic = await packageIdByName(pool, 'Basic');
  pro = await packageIdByName(pool, 'Pro');
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  clock = new Date(2026, 0, 10, 12, 0, 0);
  charges = [];
  service = createAdService(pool, { gateway: recordingGateway(), now: () => clock });
  owner = await createAdvertiser(pool);
  other = await createAdvertiser(pool);
});

describe('packages', () => {
  it('lists the seeded packages cheapest first', async () => {
    const packages = await service.listPackages();
    expect(packages.map((p) => p.name)).toEqual(['Basic', 'Plus', 'Pro']);
    expect(packages[0]).toMatchObject({ priceUsd: 19.99, durationDays: 7 });
  });

  it('rejects submitting for an unknown package with 400', async () => {
    await expect(service.submit(owner, 9999, adContent(), null)).rejects.toMatchObject({ status: 400 });
  });
});

describe('submitting', () => {
  it('creates a pending, unpaid submission owned by the advertiser', async () => {
    const ad = await service.submit(
      owner,
      basic,
      adContent({ type: 'business', title: 'Cafe', contactEmail: 'a@b.co', contactPhone: '5550100' }),
      '/uploads/x.png',
    );
    expect(ad).toMatchObject({
      advertiserId: owner,
      packageName: 'Basic',
      type: 'business',
      status: 'pending',
      paymentStatus: 'unpaid',
      cardLast4: null,
      amountUsd: null,
      imageUrl: '/uploads/x.png',
      contactEmail: 'a@b.co',
    });
  });

  it('lists only the submissions of the caller', async () => {
    await service.submit(owner, basic, adContent(), null);
    await service.submit(other, basic, adContent({ title: 'Not mine' }), null);
    const mine = await service.listMine(owner);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.title).not.toBe('Not mine');
  });
});

describe('ownership', () => {
  it('answers 404 (not 403) when another advertiser asks for a submission', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await expect(service.getForOwner(other, ad.id)).rejects.toMatchObject({ status: 404 });
    await expect(service.update(other, ad.id, adContent(), null)).rejects.toMatchObject({ status: 404 });
    await expect(service.pay(other, ad.id, card())).rejects.toMatchObject({ status: 404 });
    expect((await service.getForOwner(owner, ad.id)).id).toBe(ad.id);
  });
});

describe('editing', () => {
  it('updates content while pending and reports the replaced image', async () => {
    const ad = await service.submit(owner, basic, adContent(), '/uploads/old.png');
    const { ad: updated, previousImageUrl } = await service.update(
      owner,
      ad.id,
      adContent({ title: 'New title' }),
      '/uploads/new.png',
    );
    expect(updated.title).toBe('New title');
    expect(updated.imageUrl).toBe('/uploads/new.png');
    expect(previousImageUrl).toBe('/uploads/old.png');
  });

  it('keeps the current image when no new one is uploaded', async () => {
    const ad = await service.submit(owner, basic, adContent(), '/uploads/old.png');
    const { ad: updated, previousImageUrl } = await service.update(owner, ad.id, adContent({ title: 'Again' }), null);
    expect(updated.imageUrl).toBe('/uploads/old.png');
    expect(previousImageUrl).toBeNull();
  });

  it('refuses to edit an approved ad with 409', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await service.pay(owner, ad.id, card());
    await service.approve(admin, ad.id);
    await expect(service.update(owner, ad.id, adContent({ title: 'Sneaky edit' }), null)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('sends a rejected ad back to pending on resubmit and clears the review', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await service.reject(admin, ad.id, 'Image missing');
    const { ad: resubmitted } = await service.update(owner, ad.id, adContent({ title: 'Fixed title' }), null);
    expect(resubmitted).toMatchObject({ status: 'pending', reviewNote: null, reviewedBy: null, reviewedAt: null });
  });
});

describe('payment', () => {
  it('charges the package price (never a client amount) and stores only last4, amount and paid time', async () => {
    const ad = await service.submit(owner, pro, adContent(), null);
    const paid = await service.pay(owner, ad.id, card({ cardNumber: '4242424242424242' }));
    expect(charges).toHaveLength(1);
    expect(charges[0]!.amountUsd).toBe(69.99);
    expect(paid).toMatchObject({ paymentStatus: 'paid', cardLast4: '4242', amountUsd: 69.99, status: 'pending' });
    expect(paid.paidAt).toEqual(clock);
  });

  it('never persists the full card number or CVC', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await service.pay(owner, ad.id, card());
    const dump = JSON.stringify((await pool.query('SELECT * FROM ad_submissions')).rows);
    expect(dump).not.toContain('4242424242424242');
    expect(dump).not.toContain(CVC);
  });

  it('keeps the ad unpaid, stores no last4 and answers 402 when the card is declined', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await expect(service.pay(owner, ad.id, card({ cardNumber: CARD_DECLINED }))).rejects.toMatchObject({ status: 402 });
    const after = await service.getForOwner(owner, ad.id);
    expect(after).toMatchObject({ paymentStatus: 'unpaid', cardLast4: null, amountUsd: null, paidAt: null });
  });

  it('allows a retry with another card after a decline', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await expect(service.pay(owner, ad.id, card({ cardNumber: CARD_DECLINED }))).rejects.toMatchObject({ status: 402 });
    expect((await service.pay(owner, ad.id, card())).paymentStatus).toBe('paid');
  });

  it('answers 409 when paying twice and does not charge again', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await service.pay(owner, ad.id, card());
    await expect(service.pay(owner, ad.id, card())).rejects.toMatchObject({ status: 409 });
    expect(charges).toHaveLength(1);
  });

  it('answers 409 and does not charge for a rejected ad', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await service.reject(admin, ad.id, 'Not suitable');
    await expect(service.pay(owner, ad.id, card())).rejects.toMatchObject({ status: 409 });
    expect(charges).toHaveLength(0);
  });
});

describe('review', () => {
  it('refuses to approve an unpaid ad with a clear 409', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await expect(service.approve(admin, ad.id)).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/pago/i),
    });
    expect((await service.getForOwner(owner, ad.id)).status).toBe('pending');
  });

  it('approves a paid ad, recording reviewer, time and the end of its run', async () => {
    const ad = await service.submit(owner, pro, adContent(), null);
    await service.pay(owner, ad.id, card());
    const approved = await service.approve(admin, ad.id);
    expect(approved).toMatchObject({ status: 'approved', reviewedBy: admin });
    expect(approved.reviewedAt).toEqual(clock);
    expect(approved.endsAt).toEqual(new Date(clock.getTime() + 30 * DAY));
  });

  it('only reviews pending ads: approving or rejecting twice is a 409', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await service.pay(owner, ad.id, card());
    await service.approve(admin, ad.id);
    await expect(service.approve(admin, ad.id)).rejects.toMatchObject({ status: 409 });
    await expect(service.reject(admin, ad.id, 'Too late')).rejects.toMatchObject({ status: 409 });
  });

  it('requires a note to reject and records it', async () => {
    const ad = await service.submit(owner, basic, adContent(), null);
    await expect(service.reject(admin, ad.id, '   ')).rejects.toMatchObject({ status: 400 });
    const rejected = await service.reject(admin, ad.id, '  Misleading claims  ');
    expect(rejected).toMatchObject({ status: 'rejected', reviewNote: 'Misleading claims', reviewedBy: admin });
    expect(rejected.reviewedAt).toEqual(clock);
  });

  it('answers 404 for an unknown submission', async () => {
    await expect(service.approve(admin, 987654)).rejects.toMatchObject({ status: 404 });
  });

  it('filters the admin listing by status', async () => {
    const a = await service.submit(owner, basic, adContent({ title: 'Pending ad' }), null);
    const b = await service.submit(owner, basic, adContent({ title: 'Rejected ad' }), null);
    await service.reject(admin, b.id, 'No');
    const pending = (await service.listForAdmin('pending')).map((ad) => ad.id);
    expect(pending).toContain(a.id);
    expect(pending).not.toContain(b.id);
    expect((await service.listForAdmin('rejected')).map((ad) => ad.id)).toContain(b.id);
    const all = (await service.listForAdmin()).map((ad) => ad.id);
    expect(all).toEqual(expect.arrayContaining([a.id, b.id]));
    expect((await service.listForAdmin('pending'))[0]).toHaveProperty('advertiserName');
  });

  it('counts pending submissions', async () => {
    const before = await service.countPending();
    await service.submit(owner, basic, adContent(), null);
    expect(await service.countPending()).toBe(before + 1);
  });
});

describe('public listing', () => {
  async function approvedAd(title: string, packageId: number) {
    const ad = await service.submit(owner, packageId, adContent({ title }), null);
    await service.pay(owner, ad.id, card());
    return service.approve(admin, ad.id);
  }

  it('shows approved, paid ads and hides pending, unpaid and rejected ones', async () => {
    await approvedAd('Visible ad', basic);
    await service.submit(owner, basic, adContent({ title: 'Unpaid pending ad' }), null);
    const paidPending = await service.submit(owner, basic, adContent({ title: 'Paid pending ad' }), null);
    await service.pay(owner, paidPending.id, card());
    const rejected = await service.submit(owner, basic, adContent({ title: 'Rejected ad' }), null);
    await service.reject(admin, rejected.id, 'No');

    const titles = (await service.listPublic(10)).map((ad) => ad.title);
    expect(titles).toContain('Visible ad');
    expect(titles).not.toContain('Unpaid pending ad');
    expect(titles).not.toContain('Paid pending ad');
    expect(titles).not.toContain('Rejected ad');
  });

  it('hides an ad once its package duration has elapsed', async () => {
    await approvedAd('Short run ad', basic); // 7 days
    expect((await service.listPublic(10)).map((a) => a.title)).toContain('Short run ad');

    clock = new Date(clock.getTime() + 6 * DAY);
    expect((await service.listPublic(10)).map((a) => a.title)).toContain('Short run ad');

    clock = new Date(clock.getTime() + 2 * DAY);
    expect((await service.listPublic(10)).map((a) => a.title)).not.toContain('Short run ad');
  });

  it('respects the limit', async () => {
    for (let i = 0; i < 4; i += 1) await approvedAd(`Limited ${i}`, basic);
    expect(await service.listPublic(3)).toHaveLength(3);
  });
});
