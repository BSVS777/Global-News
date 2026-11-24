import type { Queryable } from '../db/transaction';
import type { AdContent, AdPackage, AdStatus, AdSubmission, AdType, PaymentStatus } from '../types/ads';

type PackageRow = {
  id: number;
  name: string;
  description: string | null;
  price_usd: string | number;
  duration_days: number;
};

const toPackage = (row: PackageRow): AdPackage => ({
  id: row.id,
  name: row.name,
  description: row.description,
  priceUsd: Number(row.price_usd),
  durationDays: row.duration_days,
});

/** The schema has no "active" flag, so every package is on sale. */
export async function listPackages(db: Queryable): Promise<AdPackage[]> {
  const res = await db.query<PackageRow>(
    'SELECT id, name, description, price_usd, duration_days FROM ad_packages ORDER BY price_usd, id',
  );
  return res.rows.map(toPackage);
}

export async function findPackageById(db: Queryable, id: number): Promise<AdPackage | null> {
  const res = await db.query<PackageRow>(
    'SELECT id, name, description, price_usd, duration_days FROM ad_packages WHERE id = $1',
    [id],
  );
  const row = res.rows[0];
  return row ? toPackage(row) : null;
}

type SubmissionRow = {
  id: number;
  advertiser_id: number;
  advertiser_name: string;
  package_id: number;
  package_name: string;
  package_duration_days: number;
  package_price_usd: string | number;
  type: AdType;
  title: string;
  description: string | null;
  image_url: string | null;
  link_url: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  product_price_usd: string | number | null;
  status: AdStatus;
  payment_status: PaymentStatus;
  card_last4: string | null;
  amount_usd: string | number | null;
  paid_at: Date | null;
  ends_at: Date | null;
  reviewed_by: number | null;
  reviewed_at: Date | null;
  review_note: string | null;
  created_at: Date;
};

const numberOrNull = (value: string | number | null): number | null => (value === null ? null : Number(value));

function toSubmission(row: SubmissionRow): AdSubmission {
  return {
    id: row.id,
    advertiserId: row.advertiser_id,
    advertiserName: row.advertiser_name,
    packageId: row.package_id,
    packageName: row.package_name,
    packageDurationDays: row.package_duration_days,
    packagePriceUsd: Number(row.package_price_usd),
    type: row.type,
    title: row.title,
    body: row.description ?? '',
    imageUrl: row.image_url,
    linkUrl: row.link_url,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
    productPriceUsd: numberOrNull(row.product_price_usd),
    status: row.status,
    paymentStatus: row.payment_status,
    // CHAR(4) is space padded only if shorter; last4 is always four digits.
    cardLast4: row.card_last4,
    amountUsd: numberOrNull(row.amount_usd),
    paidAt: row.paid_at,
    endsAt: row.ends_at,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
    createdAt: row.created_at,
  };
}

const SELECT_SUBMISSION = `
  SELECT s.id, s.advertiser_id, u.name AS advertiser_name, s.package_id, p.name AS package_name,
         p.duration_days AS package_duration_days, p.price_usd AS package_price_usd,
         s.type, s.title, s.description, s.image_url, s.link_url, s.contact_email, s.contact_phone,
         s.product_price_usd, s.status, s.payment_status, s.card_last4, s.amount_usd, s.paid_at,
         s.ends_at, s.reviewed_by, s.reviewed_at, s.review_note, s.created_at
  FROM ad_submissions s
  JOIN users u ON u.id = s.advertiser_id
  JOIN ad_packages p ON p.id = s.package_id`;

export async function findSubmissionById(db: Queryable, id: number): Promise<AdSubmission | null> {
  const res = await db.query<SubmissionRow>(`${SELECT_SUBMISSION} WHERE s.id = $1`, [id]);
  const row = res.rows[0];
  return row ? toSubmission(row) : null;
}

export async function listSubmissionsByUser(db: Queryable, advertiserId: number): Promise<AdSubmission[]> {
  const res = await db.query<SubmissionRow>(
    `${SELECT_SUBMISSION} WHERE s.advertiser_id = $1 ORDER BY s.created_at DESC, s.id DESC`,
    [advertiserId],
  );
  return res.rows.map(toSubmission);
}

export async function listSubmissionsForAdmin(db: Queryable, status?: AdStatus): Promise<AdSubmission[]> {
  const order = 'ORDER BY s.created_at DESC, s.id DESC';
  const res = status
    ? await db.query<SubmissionRow>(`${SELECT_SUBMISSION} WHERE s.status = $1 ${order}`, [status])
    : await db.query<SubmissionRow>(`${SELECT_SUBMISSION} ${order}`);
  return res.rows.map(toSubmission);
}

/** Ads shown to the public: approved, paid and still inside their paid run. */
export async function listApprovedActive(db: Queryable, now: Date, limit: number): Promise<AdSubmission[]> {
  const res = await db.query<SubmissionRow>(
    `${SELECT_SUBMISSION}
     WHERE s.status = 'approved' AND s.payment_status = 'paid' AND s.ends_at > $1
     ORDER BY s.reviewed_at DESC, s.id DESC
     LIMIT $2`,
    [now, limit],
  );
  return res.rows.map(toSubmission);
}

export async function countByStatus(db: Queryable, status: AdStatus): Promise<number> {
  const res = await db.query<{ n: string | number }>('SELECT COUNT(*) AS n FROM ad_submissions WHERE status = $1', [status]);
  return Number(res.rows[0]?.n ?? 0);
}

export async function insertSubmission(
  db: Queryable,
  advertiserId: number,
  packageId: number,
  content: AdContent,
  imageUrl: string | null,
): Promise<number> {
  const res = await db.query<{ id: number }>(
    `INSERT INTO ad_submissions
       (advertiser_id, package_id, type, title, description, image_url, link_url,
        contact_email, contact_phone, product_price_usd)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      advertiserId,
      packageId,
      content.type,
      content.title,
      content.body,
      imageUrl,
      content.linkUrl,
      content.contactEmail,
      content.contactPhone,
      content.productPriceUsd,
    ],
  );
  const row = res.rows[0];
  if (!row) throw new Error('Ad submission insert returned no row');
  return row.id;
}

/**
 * Rewrites the content and sends the ad back to review. The status guard makes the rule
 * hold even if two requests race; `imageUrl` null keeps the current image.
 * Returns false when the ad is no longer editable.
 */
export async function updateSubmissionContent(
  db: Queryable,
  id: number,
  content: AdContent,
  imageUrl: string | null,
): Promise<boolean> {
  const res = await db.query(
    `UPDATE ad_submissions
     SET type = $1, title = $2, description = $3, image_url = COALESCE($4, image_url), link_url = $5,
         contact_email = $6, contact_phone = $7, product_price_usd = $8,
         status = 'pending', reviewed_by = NULL, reviewed_at = NULL, review_note = NULL
     WHERE id = $9 AND status IN ('pending', 'rejected')`,
    [
      content.type,
      content.title,
      content.body,
      imageUrl,
      content.linkUrl,
      content.contactEmail,
      content.contactPhone,
      content.productPriceUsd,
      id,
    ],
  );
  return (res.rowCount ?? 0) > 0;
}

/** Marks an unpaid, non-rejected ad as paid. Returns false when the guard no longer holds (e.g. paid twice). */
export async function markPaid(db: Queryable, id: number, last4: string, amountUsd: number, paidAt: Date): Promise<boolean> {
  const res = await db.query(
    `UPDATE ad_submissions
     SET payment_status = 'paid', card_last4 = $1, amount_usd = $2, paid_at = $3
     WHERE id = $4 AND payment_status = 'unpaid' AND status <> 'rejected'`,
    [last4, amountUsd, paidAt, id],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function approveSubmission(
  db: Queryable,
  id: number,
  reviewerId: number,
  reviewedAt: Date,
  endsAt: Date,
  note: string | null,
): Promise<boolean> {
  const res = await db.query(
    `UPDATE ad_submissions
     SET status = 'approved', reviewed_by = $1, reviewed_at = $2, ends_at = $3, review_note = $4
     WHERE id = $5 AND status = 'pending' AND payment_status = 'paid'`,
    [reviewerId, reviewedAt, endsAt, note, id],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function rejectSubmission(
  db: Queryable,
  id: number,
  reviewerId: number,
  reviewedAt: Date,
  note: string,
): Promise<boolean> {
  const res = await db.query(
    `UPDATE ad_submissions
     SET status = 'rejected', reviewed_by = $1, reviewed_at = $2, ends_at = NULL, review_note = $3
     WHERE id = $4 AND status = 'pending'`,
    [reviewerId, reviewedAt, note, id],
  );
  return (res.rowCount ?? 0) > 0;
}
