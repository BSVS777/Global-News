-- GlobalNews relational schema (PostgreSQL; kept compatible with pg-mem for tests).
-- Idempotent: every object uses IF NOT EXISTS so db:init can run repeatedly.

CREATE TABLE IF NOT EXISTS roles (
  id   SERIAL PRIMARY KEY,
  name VARCHAR(20) NOT NULL UNIQUE,
  CONSTRAINT roles_name_check CHECK (name IN ('client', 'advertiser', 'admin'))
);

CREATE TABLE IF NOT EXISTS plans (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(20) NOT NULL UNIQUE,
  price_usd   NUMERIC(8, 2) NOT NULL DEFAULT 0,
  description TEXT,
  CONSTRAINT plans_name_check CHECK (name IN ('free', 'standard', 'premium')),
  CONSTRAINT plans_price_check CHECK (price_usd >= 0)
);

-- Roles and plans are referenced with RESTRICT: they are catalog data and must
-- never disappear while users still depend on them.
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role_id       INTEGER NOT NULL REFERENCES roles (id) ON DELETE RESTRICT,
  plan_id       INTEGER NOT NULL REFERENCES plans (id) ON DELETE RESTRICT,
  created_at    TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
  id   SERIAL PRIMARY KEY,
  name VARCHAR(60) NOT NULL UNIQUE,
  slug VARCHAR(80) NOT NULL UNIQUE,
  description VARCHAR(255)
);

-- Deleting a category or author with news is blocked (RESTRICT) so content is
-- never silently orphaned or lost.
CREATE TABLE IF NOT EXISTS news (
  id            SERIAL PRIMARY KEY,
  title         VARCHAR(200) NOT NULL,
  body          TEXT NOT NULL,
  image_url     VARCHAR(500),
  latitude      NUMERIC(9, 6),
  longitude     NUMERIC(9, 6),
  location_name VARCHAR(150),
  is_premium    BOOLEAN NOT NULL DEFAULT false,
  category_id   INTEGER NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  author_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at    TIMESTAMP NOT NULL DEFAULT now(),
  updated_at    TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT news_latitude_check CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  CONSTRAINT news_longitude_check CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180))
);

CREATE TABLE IF NOT EXISTS keywords (
  id   SERIAL PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS news_keywords (
  news_id    INTEGER NOT NULL REFERENCES news (id) ON DELETE CASCADE,
  keyword_id INTEGER NOT NULL REFERENCES keywords (id) ON DELETE CASCADE,
  PRIMARY KEY (news_id, keyword_id)
);

CREATE TABLE IF NOT EXISTS ad_packages (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(60) NOT NULL UNIQUE,
  description   TEXT,
  price_usd     NUMERIC(8, 2) NOT NULL,
  duration_days INTEGER NOT NULL,
  CONSTRAINT ad_packages_price_check CHECK (price_usd > 0),
  CONSTRAINT ad_packages_duration_check CHECK (duration_days > 0)
);

-- Only the last four card digits are stored; the payment itself is simulated.
-- `description` holds the ad body. An approved ad is public while ends_at is in
-- the future: ends_at = approval time + package duration, set when it is approved.
-- Existing databases created before the advertising module need:
--   ALTER TABLE ad_submissions ADD COLUMN contact_email VARCHAR(255);
--   ALTER TABLE ad_submissions ADD COLUMN contact_phone VARCHAR(30);
--   ALTER TABLE ad_submissions ADD COLUMN product_price_usd NUMERIC(10, 2);
--   ALTER TABLE ad_submissions ADD COLUMN paid_at TIMESTAMP;
--   ALTER TABLE ad_submissions ADD COLUMN ends_at TIMESTAMP;
-- Deleting an advertiser removes their submissions (CASCADE); the reviewing
-- admin reference is cleared instead (SET NULL) so the history survives.
CREATE TABLE IF NOT EXISTS ad_submissions (
  id             SERIAL PRIMARY KEY,
  advertiser_id  INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  package_id     INTEGER NOT NULL REFERENCES ad_packages (id) ON DELETE RESTRICT,
  type           VARCHAR(20) NOT NULL,
  title          VARCHAR(150) NOT NULL,
  description    TEXT,
  image_url      VARCHAR(500),
  link_url       VARCHAR(500),
  contact_email  VARCHAR(255),
  contact_phone  VARCHAR(30),
  product_price_usd NUMERIC(10, 2),
  status         VARCHAR(20) NOT NULL DEFAULT 'pending',
  payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid',
  card_last4     CHAR(4),
  amount_usd     NUMERIC(8, 2),
  paid_at        TIMESTAMP,
  ends_at        TIMESTAMP,
  reviewed_by    INTEGER REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at    TIMESTAMP,
  review_note    TEXT,
  created_at     TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT ad_submissions_type_check CHECK (type IN ('business', 'product', 'advertorial')),
  CONSTRAINT ad_submissions_status_check CHECK (status IN ('pending', 'approved', 'rejected')),
  CONSTRAINT ad_submissions_payment_check CHECK (payment_status IN ('unpaid', 'paid'))
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users (role_id);
CREATE INDEX IF NOT EXISTS idx_users_plan ON users (plan_id);
CREATE INDEX IF NOT EXISTS idx_news_category ON news (category_id);
CREATE INDEX IF NOT EXISTS idx_news_author ON news (author_id);
CREATE INDEX IF NOT EXISTS idx_news_created_at ON news (created_at);
CREATE INDEX IF NOT EXISTS idx_news_title ON news (title);
CREATE INDEX IF NOT EXISTS idx_news_keywords_keyword ON news_keywords (keyword_id);
CREATE INDEX IF NOT EXISTS idx_ad_submissions_advertiser ON ad_submissions (advertiser_id);
CREATE INDEX IF NOT EXISTS idx_ad_submissions_status ON ad_submissions (status);
