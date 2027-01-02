const crypto = require('crypto');
const path = require('path');
const express = require('express');
const { openDatabase } = require('./db');

const CATEGORIES = ['machines', 'tools', 'material', 'vehicles', 'kitchen', 'furniture', 'electronics', 'other'];
const CONDITIONS = ['New', 'Like new', 'Used', 'Scrap'];
const UNITS = ['piece', 'kg', 'tonne', 'litre', 'metre', 'lot'];
const MAX_PHOTOS = 4, MAX_PHOTO_BYTES = 600_000, MAX_MONEY = 1_000_000_000;
const DAILY_LISTINGS = 10, DAILY_MESSAGES = 200, PAGE = 24;
const MONTH = 30 * 24 * 3600;

class Problem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const text = (value, name, max, required = true) => {
  const out = typeof value === 'string' ? value.trim() : '';
  if (required && !out) throw new Problem(`Please fill in the ${name}.`);
  if (out.length > max) throw new Problem(`The ${name} is too long (${max} letters at most).`);
  return out;
};
const whole = (value, name, min, required = true) => {
  if ((value === '' || value === null || value === undefined) && !required) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > MAX_MONEY) throw new Problem(`The ${name} must be a whole number from ${min} to ${MAX_MONEY}.`);
  return n;
};
const oneOf = (value, list, name) => {
  if (!list.includes(value)) throw new Problem(`Please choose the ${name}.`);
  return value;
};
const idOf = value => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 2_147_483_647) throw new Problem('Not found.', 404);
  return n;
};

function listingFields(body) {
  const kind = oneOf(body.kind, ['SELL', 'WANT'], 'type');
  return [
    kind,
    text(body.title, 'title', 80),
    text(body.description, 'description', 2000, false),
    oneOf(body.category, CATEGORIES, 'category'),
    kind === 'SELL' ? oneOf(body.condition, CONDITIONS, 'condition') : null,
    whole(body.price, 'price', 0, false),
    whole(body.quantity ?? 1, 'quantity', 1),
    oneOf(body.unit ?? 'piece', UNITS, 'unit'),
    text(body.city, 'city', 60)
  ];
}

/** Photos arrive as JPEG data URLs (the page shrinks them first). Anything else is refused. */
function readPhotos(list = []) {
  if (!Array.isArray(list) || list.length > MAX_PHOTOS) throw new Problem(`At most ${MAX_PHOTOS} photos.`);
  return list.map(url => {
    const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(typeof url === 'string' ? url : '');
    const data = match && Buffer.from(match[1], 'base64');
    if (!data || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new Problem('That photo could not be read. Try another one.');
    if (data.length > MAX_PHOTO_BYTES) throw new Problem('That photo is too large.');
    return data;
  });
}

const words = title => new Set(title.toLowerCase().split(/[^a-z0-9]+/).map(w => w.replace(/s$/, ''))
  .filter(w => w.length > 2 && !['for', 'and', 'the', 'need', 'want', 'used', 'new', 'looking', 'with', 'sale', 'old'].includes(w)));

/** How well two posts of opposite kind fit: shared words in the title, then the same city. 0 means no fit. */
function fit(a, b) {
  const theirs = words(b.title);
  const shared = [...words(a.title)].filter(w => theirs.has(w)).length;
  if (!shared) return 0;
  return shared * 10 + (a.city.toLowerCase() === b.city.toLowerCase() ? 15 : 0);
}

const CARD = `l.id, l.kind, l.title, l.category, l.condition, l.price, l.quantity, l.unit, l.city, l.status, l.created_at,
  l.user_id, u.name AS seller, (SELECT min(p.id) FROM photos p WHERE p.listing_id = l.id) AS photo`;
const FROM = 'FROM listings l LEFT JOIN users u ON u.id = l.user_id';

function createApp({ db, googleClientId = '', secret = crypto.randomBytes(32).toString('hex'), verifyGoogle, production = false }) {
  if (!verifyGoogle && googleClientId) {
    const { OAuth2Client } = require('google-auth-library');
    const client = new OAuth2Client(googleClientId);
    verifyGoogle = async idToken => (await client.verifyIdToken({ idToken, audience: googleClientId })).getPayload();
  }

  const sign = value => crypto.createHmac('sha256', secret).update(value).digest('base64url');
  const cookie = (value, age) => `session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${production ? '; Secure' : ''}`;
  const sessionFor = userId => {
    const value = `${userId}.${Math.floor(Date.now() / 1000) + MONTH}`;
    return `${value}.${sign(value)}`;
  };
  const userIdFrom = header => {
    const [id, expires, mac] = (/(?:^|;\s*)session=([^;]+)/.exec(header || '')?.[1] || '').split('.');
    if (!mac || Number(expires) < Date.now() / 1000) return null;
    const want = Buffer.from(sign(`${id}.${expires}`)), got = Buffer.from(mac);
    return want.length === got.length && crypto.timingSafeEqual(want, got) ? Number(id) : null;
  };

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com/gsi/; "
        + "connect-src 'self' https://accounts.google.com/gsi/; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style; "
        + "font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://*.googleusercontent.com; base-uri 'none'; object-src 'none'"
    });
    next();
  });
  app.use(express.static(path.join(__dirname, '../public')));

  // Posting a JSON body from another website needs a CORS preflight, which we never allow. This blocks forged requests.
  app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({ error: 'Send JSON.' });
    next();
  });
  app.use('/api/listings', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '20kb' }));

  const route = work => (req, res, next) => work(req, res).catch(next);
  const signedIn = work => route(async (req, res) => {
    const id = userIdFrom(req.headers.cookie);
    const user = id && (await db.query('SELECT id, name, email, picture FROM users WHERE id = $1', [id])).rows[0];
    if (!user) throw new Problem('Please sign in first.', 401);
    req.user = user;
    await work(req, res);
  });
  const underLimit = async (sql, userId, max, message) => {
    const { rows } = await db.query(`${sql} AND created_at > now() - interval '1 day'`, [userId]);
    if (rows[0].n >= max) throw new Problem(message, 429);
  };
  const ownListing = async req => {
    const row = (await db.query('SELECT * FROM listings WHERE id = $1', [idOf(req.params.id)])).rows[0];
    if (!row || row.user_id !== req.user.id) throw new Problem('Not found.', 404);
    return row;
  };
  const addPhotos = async (tx, listingId, photos) => {
    for (const data of photos) await tx.query('INSERT INTO photos (listing_id, data) VALUES ($1, $2)', [listingId, data]);
  };

  app.get('/api/health', route(async (req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ONLINE' });
  }));
  app.get('/api/config', (req, res) => res.json({ googleClientId: verifyGoogle ? googleClientId : '' }));

  /* ---------- Accounts ---------- */
  app.post('/api/login', route(async (req, res) => {
    if (!verifyGoogle) throw new Problem('Sign-in is not set up yet.', 503);
    let who;
    try { who = await verifyGoogle(String(req.body.credential)); } catch { throw new Problem('Google did not confirm that sign-in. Try again.', 401); }
    if (!who?.sub || !who.email_verified) throw new Problem('Your Google email is not verified.', 401);
    const { rows } = await db.query(`INSERT INTO users (google_sub, name, email, picture) VALUES ($1, $2, $3, $4)
      ON CONFLICT (google_sub) DO UPDATE SET name = excluded.name, email = excluded.email, picture = excluded.picture
      RETURNING id, name, email, picture`, [who.sub, (who.name || 'Member').slice(0, 80), who.email, who.picture || null]);
    res.set('Set-Cookie', cookie(sessionFor(rows[0].id), MONTH)).json({ user: rows[0] });
  }));
  app.post('/api/logout', (req, res) => res.set('Set-Cookie', cookie('', 0)).json({}));
  app.get('/api/me', signedIn(async (req, res) => {
    const { rows } = await db.query(`SELECT count(*)::int AS unread FROM messages m JOIN threads t ON t.id = m.thread_id JOIN listings l ON l.id = t.listing_id
      WHERE NOT m.seen AND m.sender_id <> $1 AND (t.buyer_id = $1 OR l.user_id = $1)`, [req.user.id]);
    res.json({ user: req.user, unread: rows[0].unread });
  }));
  app.delete('/api/me', signedIn(async (req, res) => {
    await db.query('DELETE FROM users WHERE id = $1', [req.user.id]);
    res.set('Set-Cookie', cookie('', 0)).json({});
  }));

  /* ---------- Listings ---------- */
  app.get('/api/listings', route(async (req, res) => {
    const { kind, category, q, city, sort, mine } = req.query;
    const where = [], params = [];
    const add = (sql, value) => { params.push(value); where.push(sql.replaceAll('?', `$${params.length}`)); };
    if (mine) {
      const id = userIdFrom(req.headers.cookie);
      if (!id) throw new Problem('Please sign in first.', 401);
      add('l.user_id = ?', id);
    } else where.push("l.status = 'OPEN'");
    const like = value => `%${String(value).slice(0, 80).replace(/[\\%_]/g, '\\$&')}%`;
    if (kind === 'SELL' || kind === 'WANT') add('l.kind = ?', kind);
    if (CATEGORIES.includes(category)) add('l.category = ?', category);
    if (q) add('(l.title ILIKE ? OR l.description ILIKE ?)', like(q));
    if (city) add('l.city ILIKE ?', like(city));
    const order = sort === 'low' ? 'l.price ASC NULLS LAST' : sort === 'high' ? 'l.price DESC NULLS LAST' : 'l.created_at DESC';
    const page = Math.min(1000, Math.max(0, Math.floor(Number(req.query.page)) || 0));
    const { rows } = await db.query(`SELECT ${CARD} ${FROM} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY ${order}, l.id DESC LIMIT ${PAGE + 1} OFFSET ${page * PAGE}`, params);
    res.json({ listings: rows.slice(0, PAGE), more: rows.length > PAGE });
  }));

  app.get('/api/listings/:id', route(async (req, res) => {
    const id = idOf(req.params.id);
    const listing = (await db.query(`SELECT ${CARD}, l.description ${FROM} WHERE l.id = $1`, [id])).rows[0];
    if (!listing) throw new Problem('This post is gone.', 404);
    const photos = (await db.query('SELECT id FROM photos WHERE listing_id = $1 ORDER BY id', [id])).rows.map(p => p.id);
    // shortcut: only the 200 newest posts in the same category are compared, use full-text search beyond that
    const others = (await db.query(`SELECT ${CARD} ${FROM} WHERE l.status = 'OPEN' AND l.kind <> $1 AND l.category = $2
      AND (l.user_id IS NULL OR l.user_id IS DISTINCT FROM $3) ORDER BY l.created_at DESC LIMIT 200`, [listing.kind, listing.category, listing.user_id])).rows;
    const matches = others.map(o => ({ ...o, fit: fit(listing, o) })).filter(o => o.fit).sort((a, b) => b.fit - a.fit).slice(0, 3);
    res.json({ listing, photos, matches });
  }));

  app.post('/api/listings', signedIn(async (req, res) => {
    const fields = listingFields(req.body), photos = readPhotos(req.body.photos);
    await underLimit('SELECT count(*)::int AS n FROM listings WHERE user_id = $1', req.user.id, DAILY_LISTINGS, 'That is enough posts for one day. Try again tomorrow.');
    const id = await db.tx(async tx => {
      const { rows } = await tx.query(`INSERT INTO listings (user_id,kind,title,description,category,condition,price,quantity,unit,city)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [req.user.id, ...fields]);
      await addPhotos(tx, rows[0].id, photos);
      return rows[0].id;
    });
    res.status(201).json({ id });
  }));

  app.put('/api/listings/:id', signedIn(async (req, res) => {
    const { id } = await ownListing(req);
    const fields = listingFields(req.body), photos = readPhotos(req.body.photos);
    await db.tx(async tx => {
      await tx.query(`UPDATE listings SET kind=$2,title=$3,description=$4,category=$5,condition=$6,price=$7,quantity=$8,unit=$9,city=$10 WHERE id=$1`, [id, ...fields]);
      if (photos.length) { // new photos replace the old ones; none sent keeps them
        await tx.query('DELETE FROM photos WHERE listing_id = $1', [id]);
        await addPhotos(tx, id, photos);
      }
    });
    res.json({ id });
  }));

  app.patch('/api/listings/:id', signedIn(async (req, res) => {
    const { id } = await ownListing(req);
    await db.query('UPDATE listings SET status = $2 WHERE id = $1', [id, oneOf(req.body.status, ['OPEN', 'SOLD'], 'status')]);
    res.json({ id });
  }));

  app.delete('/api/listings/:id', signedIn(async (req, res) => {
    const { id } = await ownListing(req);
    await db.query('DELETE FROM listings WHERE id = $1', [id]);
    res.json({});
  }));

  app.get('/api/photos/:id', route(async (req, res) => {
    const row = (await db.query('SELECT data FROM photos WHERE id = $1', [idOf(req.params.id)])).rows[0];
    if (!row) throw new Problem('Not found.', 404);
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' }).send(Buffer.from(row.data));
  }));

  /* ---------- Chat ---------- */
  const say = async (user, threadId, body) => {
    const message = text(body.body, 'message', 1000, false);
    const offer = whole(body.offer, 'offer', 1, false);
    if (!message && offer === null) throw new Problem('Please write a message or an offer.');
    await underLimit('SELECT count(*)::int AS n FROM messages WHERE sender_id = $1', user.id, DAILY_MESSAGES, 'That is enough messages for one day.');
    await db.query('INSERT INTO messages (thread_id, sender_id, body, offer) VALUES ($1, $2, $3, $4)', [threadId, user.id, message, offer]);
    await db.query('UPDATE threads SET updated_at = now() WHERE id = $1', [threadId]);
  };
  // A thread is visible to exactly two people: the one who asked and the one who posted.
  const myThread = async req => {
    const row = (await db.query(`SELECT t.id, t.listing_id, l.title, l.user_id AS owner_id, t.buyer_id,
      CASE WHEN t.buyer_id = $2 THEN o.name ELSE b.name END AS other
      FROM threads t JOIN listings l ON l.id = t.listing_id JOIN users b ON b.id = t.buyer_id JOIN users o ON o.id = l.user_id
      WHERE t.id = $1 AND $2 IN (t.buyer_id, l.user_id)`, [idOf(req.params.id), req.user.id])).rows[0];
    if (!row) throw new Problem('Not found.', 404);
    return row;
  };

  app.post('/api/listings/:id/messages', signedIn(async (req, res) => {
    const listing = (await db.query('SELECT id, user_id, status FROM listings WHERE id = $1', [idOf(req.params.id)])).rows[0];
    if (!listing) throw new Problem('This post is gone.', 404);
    if (!listing.user_id) throw new Problem('This is an example post, so nobody can answer it.');
    if (listing.user_id === req.user.id) throw new Problem('This is your own post.');
    if (listing.status !== 'OPEN') throw new Problem('This one is already sold.');
    if (!text(req.body.body, 'message', 1000, false) && whole(req.body.offer, 'offer', 1, false) === null) throw new Problem('Please write a message or an offer.');
    const { rows } = await db.query(`INSERT INTO threads (listing_id, buyer_id) VALUES ($1, $2)
      ON CONFLICT (listing_id, buyer_id) DO UPDATE SET updated_at = now() RETURNING id`, [listing.id, req.user.id]);
    await say(req.user, rows[0].id, req.body);
    res.status(201).json({ thread: rows[0].id });
  }));

  app.get('/api/threads', signedIn(async (req, res) => {
    const { rows } = await db.query(`SELECT t.id, l.title, CASE WHEN t.buyer_id = $1 THEN o.name ELSE b.name END AS other,
      (SELECT count(*)::int FROM messages m WHERE m.thread_id = t.id AND NOT m.seen AND m.sender_id <> $1) AS unread
      FROM threads t JOIN listings l ON l.id = t.listing_id JOIN users b ON b.id = t.buyer_id JOIN users o ON o.id = l.user_id
      WHERE $1 IN (t.buyer_id, l.user_id) ORDER BY t.updated_at DESC LIMIT 100`, [req.user.id]);
    res.json({ threads: rows });
  }));

  app.get('/api/threads/:id', signedIn(async (req, res) => {
    const thread = await myThread(req);
    await db.query('UPDATE messages SET seen = true WHERE thread_id = $1 AND sender_id <> $2 AND NOT seen', [thread.id, req.user.id]);
    const { rows } = await db.query(`SELECT * FROM (SELECT id, sender_id = $2 AS mine, body, offer, created_at FROM messages
      WHERE thread_id = $1 ORDER BY id DESC LIMIT 200) recent ORDER BY id`, [thread.id, req.user.id]);
    res.json({ thread: { id: thread.id, listing: thread.listing_id, title: thread.title, other: thread.other }, messages: rows });
  }));

  app.post('/api/threads/:id/messages', signedIn(async (req, res) => {
    const thread = await myThread(req);
    await say(req.user, thread.id, req.body);
    res.status(201).json({});
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((error, req, res, next) => {
    const status = error.status || 500;
    if (status >= 500 && !(error instanceof Problem)) console.error(error);
    res.status(status).json({
      error: error instanceof Problem ? error.message : status === 413 ? 'Those photos are too large.' : status < 500 ? 'That request could not be read.' : 'Something went wrong. Try again.'
    });
  });
  return app;
}

if (require.main === module) {
  const { DATABASE_URL, GOOGLE_CLIENT_ID, SESSION_SECRET, RENDER, PORT = 5001 } = process.env;
  openDatabase(DATABASE_URL).then(db => {
    createApp({ db, googleClientId: GOOGLE_CLIENT_ID, secret: SESSION_SECRET || undefined, production: !!RENDER })
      .listen(PORT, () => console.log(`ReguFlow on http://localhost:${PORT} (${DATABASE_URL ? 'Postgres' : 'in-memory demo'}, Google sign-in ${GOOGLE_CLIENT_ID ? 'on' : 'off'})`));
  }).catch(error => {
    console.error('Could not start:', error.message);
    process.exit(1);
  });
}

module.exports = { createApp, fit };
