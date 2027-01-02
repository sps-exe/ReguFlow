/* One database interface: real Postgres when DATABASE_URL is set, otherwise PGlite (Postgres in memory). */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY, google_sub text NOT NULL UNIQUE, name text NOT NULL, email text NOT NULL,
  picture text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS listings (
  id serial PRIMARY KEY, user_id int REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('SELL','WANT')), title text NOT NULL, description text NOT NULL DEFAULT '',
  category text NOT NULL, condition text, price int CHECK (price >= 0), quantity int NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'piece', city text NOT NULL, status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','SOLD')),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS photos (
  id serial PRIMARY KEY, listing_id int NOT NULL REFERENCES listings ON DELETE CASCADE, data bytea NOT NULL);
CREATE TABLE IF NOT EXISTS threads (
  id serial PRIMARY KEY, listing_id int NOT NULL REFERENCES listings ON DELETE CASCADE,
  buyer_id int NOT NULL REFERENCES users ON DELETE CASCADE, updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, buyer_id));
CREATE TABLE IF NOT EXISTS messages (
  id serial PRIMARY KEY, thread_id int NOT NULL REFERENCES threads ON DELETE CASCADE,
  sender_id int NOT NULL REFERENCES users ON DELETE CASCADE, body text NOT NULL, offer int,
  seen boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS listings_browse ON listings (status, category, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_thread ON messages (thread_id, id);
`;

// Example items so a new visitor sees what the site is for. They have no owner, so nobody can message them.
const EXAMPLES = [
  ['SELL', 'CNC lathe, 1.5 m bed', 'Running well. Selling because we moved to a bigger machine.', 'machines', 'Used', 450000, 1, 'piece', 'Pune'],
  ['WANT', 'Looking for a used CNC lathe', 'Small workshop, 1 m bed or more.', 'machines', null, 500000, 1, 'piece', 'Pune'],
  ['SELL', 'Blast furnace slag', 'Left over every week. Good for cement and road base.', 'material', 'Scrap', 750, 500, 'tonne', 'Jamshedpur'],
  ['WANT', 'Need slag for cement mix', 'Regular monthly supply preferred.', 'material', null, 800, 300, 'tonne', 'Chaibasa'],
  ['SELL', 'Commercial dough mixer, 40 L', 'From a bakery that closed one counter.', 'kitchen', 'Used', 28000, 1, 'piece', 'Indore'],
  ['SELL', 'Double door fridge', 'Three years old, no repairs.', 'kitchen', 'Like new', 14500, 1, 'piece', 'Delhi'],
  ['SELL', 'Three seater sofa', 'Moving house. Small mark on one arm.', 'furniture', 'Used', 6500, 1, 'piece', 'Bengaluru'],
  ['WANT', 'Want office chairs', 'Any colour, must roll and not squeak.', 'furniture', null, 900, 12, 'piece', 'Jaipur'],
  ['SELL', 'Hydraulic pallet truck', '2.5 tonne. Wheels replaced last year.', 'tools', 'Used', 9000, 2, 'piece', 'Surat'],
  ['SELL', 'Geared bicycle', 'Used for one college year.', 'vehicles', 'Like new', 7200, 1, 'piece', 'Nagpur'],
  ['SELL', '24 inch monitor', 'Full HD with HDMI cable.', 'electronics', 'Used', 4800, 6, 'piece', 'Hyderabad'],
  ['SELL', 'Steel storage racks', 'Dismantled from a warehouse. Buyer collects.', 'other', 'Used', 1800, 40, 'piece', 'Chennai']
];

async function openDatabase(url) {
  let db;
  if (url) {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: url, max: 5 });
    pool.on('error', e => console.error('Database connection dropped:', e.message)); // idle Neon connections close; do not crash
    db = {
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
  } else {
    const { PGlite } = require('@electric-sql/pglite');
    const lite = new PGlite();
    db = { query: (s, p) => lite.query(s, p), exec: s => lite.exec(s), tx: work => lite.transaction(work), close: () => lite.close() };
  }
  await db.exec(SCHEMA);
  const { rows } = await db.query('SELECT count(*)::int AS n FROM listings');
  if (!rows[0].n) {
    for (const [i, row] of EXAMPLES.entries()) {
      await db.query(`INSERT INTO listings (kind,title,description,category,condition,price,quantity,unit,city,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() - ($10 || ' hours')::interval)`, [...row, String(i + 1)]);
    }
  }
  return db;
}

module.exports = { openDatabase };
