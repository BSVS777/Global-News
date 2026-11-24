-- Sample news authored by the seeded admin. src/db/init.ts runs this file only
-- when the news table is empty, so re-seeding never duplicates articles.

INSERT INTO news (title, body, latitude, longitude, location_name, is_premium, category_id, author_id)
VALUES
  ('Global leaders meet to discuss climate goals',
   'Delegations from more than 100 countries gathered this week to negotiate new emission targets and funding for climate adaptation.',
   48.856600, 2.352200, 'Paris, France', false,
   (SELECT id FROM categories WHERE slug = 'world'),
   (SELECT id FROM users WHERE email = 'admin@globalnews.test')),
  ('New open-source toolkit simplifies web development',
   'A community-driven toolkit promises faster builds and simpler deployments for small teams working on modern web applications.',
   37.774900, -122.419400, 'San Francisco, USA', false,
   (SELECT id FROM categories WHERE slug = 'technology'),
   (SELECT id FROM users WHERE email = 'admin@globalnews.test')),
  ('Local team clinches the championship in extra time',
   'A last-minute goal sealed the title after a tense final that kept thousands of fans on their feet until the final whistle.',
   -34.603700, -58.381600, 'Buenos Aires, Argentina', false,
   (SELECT id FROM categories WHERE slug = 'sports'),
   (SELECT id FROM users WHERE email = 'admin@globalnews.test')),
  ('Analysis: how interest rates reshape the housing market',
   'An in-depth look at mortgage trends, regional price differences and what analysts expect for the next four quarters.',
   40.712800, -74.006000, 'New York, USA', true,
   (SELECT id FROM categories WHERE slug = 'economy'),
   (SELECT id FROM users WHERE email = 'admin@globalnews.test'));
