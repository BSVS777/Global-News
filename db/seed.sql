-- Reference data and sample content. Idempotent via ON CONFLICT DO NOTHING.
-- The admin user is inserted by src/db/init.ts (password must be hashed with bcrypt),
-- and sample news is inserted afterwards because it needs an author id.

INSERT INTO roles (name) VALUES ('client'), ('advertiser'), ('admin')
ON CONFLICT (name) DO NOTHING;

INSERT INTO plans (name, price_usd, description) VALUES
  ('free', 0, 'Access to all free news'),
  ('standard', 4.99, 'Free news plus standard coverage'),
  ('premium', 9.99, 'Unlimited access including premium news')
ON CONFLICT (name) DO NOTHING;

INSERT INTO categories (name, slug) VALUES
  ('World', 'world'),
  ('Technology', 'technology'),
  ('Sports', 'sports'),
  ('Economy', 'economy'),
  ('Culture', 'culture')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO ad_packages (name, description, price_usd, duration_days) VALUES
  ('Basic', 'One advertisement visible for 7 days', 19.99, 7),
  ('Plus', 'One advertisement visible for 15 days with priority placement', 39.99, 15),
  ('Pro', 'One advertisement visible for 30 days with top placement', 69.99, 30)
ON CONFLICT (name) DO NOTHING;

INSERT INTO keywords (name) VALUES
  ('economy'), ('technology'), ('football'), ('climate'), ('elections')
ON CONFLICT (name) DO NOTHING;
