/* One database interface: real Postgres when DATABASE_URL works, otherwise PGlite (Postgres in memory). */
const guide = require('../public/guide.js');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('google','guest','example')), google_sub text UNIQUE,
  name text NOT NULL, email text, business text NOT NULL DEFAULT '', city text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS listings (
  id serial PRIMARY KEY, user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('SELL','WANT')), title text NOT NULL, description text NOT NULL DEFAULT '',
  category text NOT NULL, material text, condition text, price int CHECK (price >= 0), quantity int NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'piece', city text NOT NULL, status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','SOLD')),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS photos (
  id serial PRIMARY KEY, listing_id int NOT NULL REFERENCES listings ON DELETE CASCADE, data bytea NOT NULL);
CREATE TABLE IF NOT EXISTS threads (
  id serial PRIMARY KEY, listing_id int NOT NULL REFERENCES listings ON DELETE CASCADE,
  asker_id int NOT NULL REFERENCES users ON DELETE CASCADE, updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, asker_id));
CREATE TABLE IF NOT EXISTS messages (
  id serial PRIMARY KEY, thread_id int NOT NULL REFERENCES threads ON DELETE CASCADE,
  sender_id int NOT NULL REFERENCES users ON DELETE CASCADE, body text NOT NULL, offer int,
  seen boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deals (
  id serial PRIMARY KEY, thread_id int NOT NULL UNIQUE REFERENCES threads ON DELETE CASCADE,
  price int NOT NULL, quantity int NOT NULL, unit text NOT NULL,
  status text NOT NULL DEFAULT 'AGREED' CHECK (status IN ('AGREED','DONE')), created_at timestamptz NOT NULL DEFAULT now(), done_at timestamptz);
CREATE TABLE IF NOT EXISTS reports (
  listing_id int NOT NULL REFERENCES listings ON DELETE CASCADE, user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (listing_id, user_id));
ALTER TABLE listings ADD COLUMN IF NOT EXISTS every text NOT NULL DEFAULT 'ONCE';
CREATE TABLE IF NOT EXISTS alerts (
  user_id int NOT NULL REFERENCES users ON DELETE CASCADE, listing_id int NOT NULL REFERENCES listings ON DELETE CASCADE,
  mine_id int NOT NULL REFERENCES listings ON DELETE CASCADE, score int NOT NULL, seen boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, listing_id));
CREATE TABLE IF NOT EXISTS ratings (
  deal_id int NOT NULL, from_id int NOT NULL REFERENCES users ON DELETE CASCADE, to_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  stars int NOT NULL CHECK (stars BETWEEN 1 AND 5), note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deal_id, from_id));
CREATE TABLE IF NOT EXISTS devices (
  endpoint text PRIMARY KEY, user_id int NOT NULL REFERENCES users ON DELETE CASCADE, keys jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS settings (name text PRIMARY KEY, value jsonb NOT NULL);
CREATE INDEX IF NOT EXISTS ratings_to ON ratings (to_id);
CREATE INDEX IF NOT EXISTS devices_user ON devices (user_id);
CREATE INDEX IF NOT EXISTS listings_browse ON listings (status, category, created_at DESC);
CREATE INDEX IF NOT EXISTS listings_owner ON listings (user_id);
CREATE INDEX IF NOT EXISTS photos_listing ON photos (listing_id);
CREATE INDEX IF NOT EXISTS threads_asker ON threads (asker_id);
CREATE INDEX IF NOT EXISTS messages_thread ON messages (thread_id, id);
CREATE INDEX IF NOT EXISTS messages_sender ON messages (sender_id, created_at);
`;

// Made-up businesses. They answer by themselves, so one visitor can try the whole thing alone.
const COMPANIES = [
  ['Lohagarh Steel', 'Steel plant', 'Jamshedpur'], ['Chaibasa Cement', 'Cement plant', 'Chaibasa'], ['Shree Tools', 'Machine workshop', 'Pune'],
  ['Kaveri Garments', 'Clothing factory', 'Tiruppur'], ['Mitti Blocks', 'Block maker', 'Nashik'], ['Roti & Co', 'Bakery', 'Indore'],
  ['Green Boiler Fuels', 'Briquette maker', 'Ludhiana'], ['Annapurna Hotel', 'Restaurant', 'Delhi'], ['Second Life Motors', 'Repair shop', 'Coimbatore']
];
const EXAMPLES = [
  [0, 'SELL', 'Blast furnace slag, granulated', 'Left over every week. Lab report ready.', 'bf-slag', 'Scrap', 750, 500, 'tonne'],
  [1, 'WANT', 'Slag for cement mix', 'We buy every month.', 'bf-slag', null, 1100, 300, 'tonne'],
  [2, 'SELL', 'CNC lathe, 1.5 m bed', 'Runs well. We moved to a bigger one.', 'workshop-machine', 'Used', 450000, 1, 'piece'],
  [8, 'WANT', 'Used CNC lathe', 'Repair work is fine, we rebuild them.', 'workshop-machine', null, 420000, 1, 'piece'],
  [2, 'SELL', 'Used foundry sand', 'Clean green sand from iron castings, tested.', 'foundry-sand', 'Scrap', 300, 60, 'tonne'],
  [4, 'WANT', 'River sand for paver blocks', 'Open to a good replacement.', null, null, 1400, 40, 'tonne'],
  [3, 'SELL', 'Cotton cloth cuttings', 'Mixed colours, no polyester.', 'cloth', 'Scrap', 22, 800, 'kg'],
  [2, 'WANT', 'Cleaning rags for the workshop', 'Cotton only.', null, null, 35, 100, 'kg'],
  [5, 'SELL', 'Dough mixer, 40 litre', 'From a counter we closed.', 'oven', 'Used', 28000, 1, 'piece'],
  [7, 'WANT', 'Dough mixer for hotel kitchen', '30 litres or more.', 'oven', null, 30000, 1, 'piece'],
  [7, 'SELL', 'Used cooking oil', 'Filtered, in clean cans. Only for approved collectors.', 'cooking-oil', 'Scrap', 40, 200, 'litre'],
  [6, 'WANT', 'Rice husk or sawdust for briquettes', 'Dry only.', 'rice-husk', null, 3500, 50, 'tonne'],
  [8, 'SELL', 'Three phase motor, 10 HP', 'Rewound last year.', 'motor', 'Used', 16500, 2, 'piece'],
  [5, 'SELL', 'Glass door bottle cooler', 'Cools to 4 degrees.', 'cooling', 'Used', 19000, 1, 'piece']
];

function connect(url) {
  if (!url) {
    // `npm start` passes --liftoff-only: optimising PGlite's code needs about 1 GB for a moment, and free hosts stop at 512 MB.
    const { PGlite } = require('@electric-sql/pglite');
    const lite = new PGlite();
    return { permanent: false, query: (s, p) => lite.query(s, p), exec: s => lite.exec(s), tx: work => lite.transaction(work), close: () => lite.close() };
  }
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 15_000 });
  pool.on('error', e => console.error('Database connection dropped:', e.message)); // idle Neon connections close; do not crash
  return {
    permanent: true,
    query: (sql, params) => pool.query(sql, params),
    exec: sql => pool.query(sql),
    async tx(work) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end()
  };
}

async function prepare(db) {
  await db.exec(SCHEMA);
  await db.tx(async tx => {
    if ((await tx.query("SELECT 1 FROM users WHERE kind = 'example' LIMIT 1")).rows.length) return;
    const ids = [];
    for (const [name, business, city] of COMPANIES) {
      ids.push((await tx.query("INSERT INTO users (kind, name, business, city) VALUES ('example', $1, $2, $3) RETURNING id", [name, business, city])).rows[0].id);
    }
    for (const [i, [who, kind, title, description, material, condition, price, quantity, unit]] of EXAMPLES.entries()) {
      const category = guide.byId(material)?.category || (unit === 'kg' ? 'paper' : 'minerals');
      await tx.query(`INSERT INTO listings (user_id,kind,title,description,category,material,condition,price,quantity,unit,city,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now() - ($12 || ' hours')::interval)`,
      [ids[who], kind, title, description, category, material, condition, price, quantity, unit, COMPANIES[who][2], String(i + 1)]);
    }
  });
  await db.query(`UPDATE listings l SET every = CASE WHEN l.unit = 'tonne' THEN 'MONTH' ELSE 'WEEK' END FROM users u
    WHERE u.id = l.user_id AND u.kind = 'example' AND l.unit <> 'piece' AND l.every = 'ONCE'`);
}

async function openDatabase(url) {
  let db = connect(url);
  try {
    await prepare(db);
  } catch (error) {
    if (!url) throw error;
    // The site must stay up even if the database account is gone one day: fall back to demo mode, where nothing is kept.
    console.error('Database not reachable, running in demo mode:', error.message);
    await db.close().catch(() => {});
    db = connect();
    await prepare(db);
  }
  return db;
}

module.exports = { openDatabase };
