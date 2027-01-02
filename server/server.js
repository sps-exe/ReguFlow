const crypto = require('crypto');
const path = require('path');
const express = require('express');
const { openDatabase } = require('./db');
const { bestMatches } = require('./match');
const guide = require('../public/guide.js');
const { openNotices } = require('./notices');

const CATEGORIES = Object.keys(guide.CATEGORIES);
const CONDITIONS = ['New', 'Like new', 'Used', 'Needs repair', 'Scrap'];
const UNITS = ['piece', 'kg', 'tonne', 'litre', 'metre', 'lot'];
const MAX_PHOTOS = 4, MAX_PHOTO_BYTES = 600_000, MAX_ALL_PHOTOS = 300_000_000, MAX_NUMBER = 1_000_000_000;
const LIMITS = { google: { posts: 10, messages: 200 }, guest: { posts: 3, messages: 40 } };
const GUESTS_PER_ADDRESS = 10, GUESTS_AT_ONCE = 500;
const EVERY = ['ONCE', 'WEEK', 'MONTH'], GOOD_MATCH = 50;
const REPORTS_TO_HIDE = 3, PAGE = 24, DAY = 24 * 3600, MONTH = 30 * DAY;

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
  if (!Number.isInteger(n) || n < min || n > MAX_NUMBER) throw new Problem(`The ${name} must be a whole number, ${min} or more.`);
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
const rupees = n => '₹' + n.toLocaleString('en-IN');

function listingFields(body) {
  const kind = oneOf(body.kind, ['SELL', 'WANT'], 'type');
  const title = text(body.title, 'title', 80);
  const material = body.material ? oneOf(body.material, guide.ENTRIES.map(e => e.id), 'material') : null;
  return [
    kind, title, text(body.description, 'details', 2000, false),
    material ? guide.byId(material).category : oneOf(body.category, CATEGORIES, 'kind of thing'),
    material,
    kind === 'SELL' ? oneOf(body.condition, CONDITIONS, 'condition') : null,
    whole(body.price, 'price', 0, false),
    whole(body.quantity ?? 1, 'amount', 1),
    oneOf(body.unit ?? 'piece', UNITS, 'unit'),
    text(body.city, 'city', 60),
    oneOf(body.every ?? 'ONCE', EVERY, 'how often')
  ];
}

/** Photos arrive as JPEG data URLs (the page shrinks them first). Anything else is refused. */
function readPhotos(list = []) {
  if (!Array.isArray(list) || list.length > MAX_PHOTOS) throw new Problem(`At most ${MAX_PHOTOS} photos.`);
  return list.map(url => {
    const found = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(typeof url === 'string' ? url : '');
    const data = found && Buffer.from(found[1], 'base64');
    if (!data || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new Problem('That photo could not be read. Try another one.');
    if (data.length > MAX_PHOTO_BYTES) throw new Problem('That photo is too large.');
    return data;
  });
}

// Guests are anonymous, so only ratings from signed-in businesses count.
const STARS = `(SELECT round(avg(g.stars), 1)::float FROM ratings g JOIN users f ON f.id = g.from_id WHERE g.to_id = u.id AND f.kind = 'google') AS stars`;
const CARD = `l.id, l.kind, l.title, l.category, l.material, l.condition, l.price, l.quantity, l.unit, l.every, l.city, l.status, l.created_at, ${STARS},
  l.user_id, u.name AS owner, u.business, u.kind AS owner_kind, (SELECT min(p.id) FROM photos p WHERE p.listing_id = l.id) AS photo`;
const FROM = 'FROM listings l JOIN users u ON u.id = l.user_id';
/* Guests are anonymous, so their posts are shown only to themselves. Posts reported by several people are hidden too. `$n` is the viewer. */
const visibleTo = n => `(l.user_id = $${n} OR (u.kind <> 'guest' AND (SELECT count(*) FROM reports r WHERE r.listing_id = l.id) < ${REPORTS_TO_HIDE}))`;

function createApp({ db, googleClientId = '', secret = crypto.randomBytes(32).toString('hex'), verifyGoogle, production = false, send }) {
  const notices = openNotices(db, send);
  if (!verifyGoogle && googleClientId && db.permanent) { // without a lasting database, accounts would vanish; offer guests only
    const { OAuth2Client } = require('google-auth-library');
    const client = new OAuth2Client(googleClientId);
    verifyGoogle = async idToken => (await client.verifyIdToken({ idToken, audience: googleClientId })).getPayload();
  }

  const sign = value => crypto.createHmac('sha256', secret).update(value).digest('base64url');
  const cookie = (value, age) => `session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${production ? '; Secure' : ''}`;
  const signInAs = (res, user) => {
    const value = `${user.id}.${Math.floor(Date.now() / 1000) + MONTH}`;
    return res.set('Set-Cookie', cookie(`${value}.${sign(value)}`, MONTH));
  };
  const viewer = req => {
    const [id, expires, mac] = (/(?:^|;\s*)session=([^;]+)/.exec(req.headers.cookie || '')?.[1] || '').split('.');
    if (!mac || Number(expires) < Date.now() / 1000) return 0;
    const want = Buffer.from(sign(`${id}.${expires}`)), got = Buffer.from(mac);
    return want.length === got.length && crypto.timingSafeEqual(want, got) ? Number(id) : 0;
  };

  const app = express();
  app.disable('x-powered-by');
  if (production) app.set('trust proxy', 3); // on Render: visitor, Cloudflare, Render's own proxies
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com/gsi/; "
        + "connect-src 'self' https://accounts.google.com/gsi/; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; "
        + "img-src 'self' data: blob:; base-uri 'none'; object-src 'none'; form-action 'self'"
    });
    next();
  });
  app.use(express.static(path.join(__dirname, '../public')));

  /* Google sends the browser back here with a form, from its own site. The token must match the cookie its script set on ours. */
  app.post('/api/login/google', express.urlencoded({ extended: false, limit: '20kb' }), async (req, res) => {
    try {
      const token = /(?:^|;\s*)g_csrf_token=([^;]+)/.exec(req.headers.cookie || '')?.[1];
      if (!token || token !== req.body.g_csrf_token) throw new Problem('The sign-in did not start here.');
      signInAs(res, await googleUser(req.body.credential)).redirect(303, '/');
    } catch (error) {
      if (!(error instanceof Problem)) console.error(error);
      res.redirect(303, '/?signin=failed');
    }
  });

  // Posting a JSON body from another website needs a CORS preflight, which we never allow. This blocks forged requests.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({ error: 'Send JSON.' });
    next();
  });
  app.use('/api/listings', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '20kb' }));

  const route = work => (req, res, next) => work(req, res).catch(next);
  const USER = 'id, kind, name, business, city';
  const signedIn = work => route(async (req, res) => {
    const id = viewer(req);
    const user = id && (await db.query(`SELECT ${USER} FROM users WHERE id = $1`, [id])).rows[0];
    if (!user) throw new Problem('Please sign in first.', 401);
    req.user = user;
    await work(req, res);
  });
  const underLimit = async (table, column, user, max, message) => {
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column} = $1 AND created_at > now() - interval '1 day'`, [user.id]);
    if (rows[0].n >= max) throw new Problem(message, 429);
  };
  const ownListing = async req => {
    const row = (await db.query('SELECT * FROM listings WHERE id = $1', [idOf(req.params.id)])).rows[0];
    if (!row || row.user_id !== req.user.id) throw new Problem('Not found.', 404);
    return row;
  };
  const roomFor = async photos => {
    if (!photos.length) return;
    const { rows } = await db.query('SELECT coalesce(sum(octet_length(data)), 0)::bigint AS n FROM photos');
    if (Number(rows[0].n) > MAX_ALL_PHOTOS) throw new Problem('Photo space is full right now. Post it without photos.', 507);
  };
  const addPhotos = async (tx, listingId, photos) => {
    for (const data of photos) await tx.query('INSERT INTO photos (listing_id, data) VALUES ($1, $2)', [listingId, data]);
  };
  // shortcut: compares against the 500 newest open posts, move the matching into SQL beyond that
  const openPosts = async (kind, me) => (await db.query(`SELECT ${CARD} ${FROM} WHERE l.status = 'OPEN' AND l.kind = $2 AND ${visibleTo(1)}
    ORDER BY l.created_at DESC LIMIT 500`, [me, kind])).rows;
  const opposite = kind => kind === 'SELL' ? 'WANT' : 'SELL';

  app.get('/api/health', route(async (req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ONLINE', storage: db.permanent ? 'permanent' : 'demo' });
  }));
  app.get('/api/config', (req, res) => res.json({ googleClientId: verifyGoogle ? googleClientId : '', permanent: db.permanent }));

  /* ---------- Accounts ---------- */
  const googleUser = async credential => {
    if (!verifyGoogle) throw new Problem('Google sign-in is not switched on here. You can try it as a guest.', 503);
    let who;
    try { who = await verifyGoogle(String(credential)); } catch { throw new Problem('Google did not confirm that sign-in. Try again.', 401); }
    if (!who?.sub || !who.email_verified) throw new Problem('Your Google email is not verified.', 401);
    const { rows } = await db.query(`INSERT INTO users (kind, google_sub, name, email) VALUES ('google', $1, $2, $3)
      ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email RETURNING ${USER}`, [who.sub, (who.name || 'Member').slice(0, 80), who.email]);
    return rows[0];
  };

  const guestsFrom = new Map(); // address -> how many today
  let today = 0;
  app.post('/api/guest', route(async (req, res) => {
    const day = Math.floor(Date.now() / 1000 / DAY);
    if (day !== today) { today = day; guestsFrom.clear(); }
    const count = guestsFrom.get(req.ip) || 0;
    if (count >= GUESTS_PER_ADDRESS) throw new Problem('Too many guest visits from your network today. Try again tomorrow.', 429);
    await db.query("DELETE FROM users WHERE kind = 'guest' AND created_at < now() - interval '2 days'");
    const { rows: [{ n }] } = await db.query("SELECT count(*)::int AS n FROM users WHERE kind = 'guest'");
    if (n >= GUESTS_AT_ONCE) throw new Problem('Too many guests right now. Try again later.', 429);
    guestsFrom.set(req.ip, count + 1);
    const { rows } = await db.query(`INSERT INTO users (kind, name, business) VALUES ('guest', 'You (guest)', 'Trying ReguFlow') RETURNING ${USER}`);
    signInAs(res, rows[0]).status(201).json({ user: rows[0] });
  }));
  app.post('/api/logout', (req, res) => res.set('Set-Cookie', cookie('', 0)).json({}));
  app.get('/api/me', route(async (req, res) => {
    const user = (await db.query(`SELECT ${USER} FROM users WHERE id = $1`, [viewer(req)])).rows[0] || null;
    const { rows } = user ? await db.query(`SELECT (SELECT count(*)::int FROM alerts WHERE user_id = $1 AND NOT seen) AS alerts, count(*)::int AS unread FROM messages m JOIN threads t ON t.id = m.thread_id JOIN listings l ON l.id = t.listing_id
      WHERE NOT m.seen AND m.sender_id <> $1 AND (t.asker_id = $1 OR l.user_id = $1)`, [user.id]) : { rows: [{ unread: 0, alerts: 0 }] };
    res.json({ user, unread: rows[0].unread, alerts: rows[0].alerts });
  }));
  app.patch('/api/me', signedIn(async (req, res) => {
    const values = [text(req.body.name, 'name', 80), text(req.body.business, 'kind of business', 60, false), text(req.body.city, 'city', 60, false)];
    const { rows } = await db.query(`UPDATE users SET name = $2, business = $3, city = $4 WHERE id = $1 RETURNING ${USER}`, [req.user.id, ...values]);
    res.json({ user: rows[0] });
  }));
  app.delete('/api/me', signedIn(async (req, res) => {
    await db.query('DELETE FROM users WHERE id = $1', [req.user.id]);
    res.set('Set-Cookie', cookie('', 0)).json({});
  }));

  /* ---------- Who fits something you have not posted yet ---------- */
  app.get('/api/fits', route(async (req, res) => {
    const kind = req.query.kind === 'WANT' ? 'WANT' : 'SELL';
    const title = text(req.query.title, 'name of the thing', 80);
    const entry = guide.byId(req.query.material);
    const post = { kind, title, material: entry?.id || null, category: entry?.category || null, every: 'ONCE', city: text(req.query.city, 'city', 60, false), quantity: 1, unit: null };
    res.json({ matches: bestMatches(post, await openPosts(opposite(kind), viewer(req)), 6) });
  }));

  /* ---------- Posts ---------- */
  app.get('/api/listings', route(async (req, res) => {
    const { kind, category, q, city, sort, mine } = req.query, me = viewer(req);
    const where = [], params = [me];
    const add = (sql, value) => { params.push(value); where.push(sql.replaceAll('?', `$${params.length}`)); };
    if (mine) {
      if (!me) throw new Problem('Please sign in first.', 401);
      where.push('l.user_id = $1');
    } else where.push("l.status = 'OPEN'", visibleTo(1));
    const like = value => `%${String(value).slice(0, 80).replace(/[\\%_]/g, '\\$&')}%`;
    if (kind === 'SELL' || kind === 'WANT') add('l.kind = ?', kind);
    if (CATEGORIES.includes(category)) add('l.category = ?', category);
    if (q) {
      // "rags" also finds cloth cuttings: search the words, and what the guide says they mean
      const means = [...guide.find(String(q)).slice(0, 1), ...guide.replacements(String(q))].map(e => e.id);
      params.push(like(q), means);
      where.push(`(l.title ILIKE $${params.length - 1} OR l.description ILIKE $${params.length - 1} OR l.material = ANY($${params.length}::text[]))`);
    }
    if (city) add('l.city ILIKE ?', like(city));
    const order = sort === 'low' ? 'l.price ASC NULLS LAST' : sort === 'high' ? 'l.price DESC NULLS LAST' : 'l.created_at DESC';
    const page = Math.min(1000, Math.max(0, Math.floor(Number(req.query.page)) || 0));
    const { rows } = await db.query(`SELECT ${CARD} ${FROM} WHERE ${where.join(' AND ')} ORDER BY ${order}, l.id DESC LIMIT ${PAGE + 1} OFFSET ${page * PAGE}`, params);
    const listings = rows.slice(0, PAGE);
    if (mine) {
      const pool = { SELL: await openPosts('WANT', me), WANT: await openPosts('SELL', me) };
      for (const l of listings) l.fits = l.status === 'OPEN' ? bestMatches(l, pool[l.kind].filter(o => o.user_id !== me), 99).length : 0;
    }
    res.json({ listings, more: rows.length > PAGE });
  }));

  const readable = async (id, me) => {
    const row = (await db.query(`SELECT ${CARD}, l.description ${FROM} WHERE l.id = $2 AND ${visibleTo(1)}`, [me, id])).rows[0];
    if (!row) throw new Problem('This post is gone.', 404);
    return row;
  };
  app.get('/api/listings/:id', route(async (req, res) => {
    const me = viewer(req), listing = await readable(idOf(req.params.id), me);
    const photos = (await db.query('SELECT id FROM photos WHERE listing_id = $1 ORDER BY id', [listing.id])).rows.map(p => p.id);
    const others = (await openPosts(opposite(listing.kind), me)).filter(o => o.user_id !== listing.user_id);
    res.json({ listing, photos, matches: bestMatches(listing, others, 4) });
  }));

  /* A new post wakes up everyone it fits, so they do not have to come back and look. */
  const tellMatches = async (id, me) => {
    const post = await readable(id, me);
    const others = (await openPosts(opposite(post.kind), me)).filter(o => o.owner_kind === 'google' && o.user_id !== me);
    const told = new Set();
    for (const m of bestMatches(post, others, 50)) {
      if (m.score < GOOD_MATCH || told.has(m.post.user_id)) continue;
      told.add(m.post.user_id);
      await db.query('INSERT INTO alerts (user_id, listing_id, mine_id, score) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [m.post.user_id, id, m.post.id, m.score]);
      notices.tell(m.post.user_id, `New match for "${m.post.title}"`, `${post.title}, ${post.city}`, `/#item=${id}`);
    }
  };
  app.get('/api/alerts', signedIn(async (req, res) => {
    const { rows } = await db.query(`SELECT x.score, x.seen, mine.title AS mine, ${CARD} FROM alerts x JOIN listings l ON l.id = x.listing_id JOIN users u ON u.id = l.user_id
      JOIN listings mine ON mine.id = x.mine_id WHERE x.user_id = $1 AND l.status = 'OPEN' AND ${visibleTo(1)} ORDER BY x.created_at DESC LIMIT 20`, [req.user.id]);
    await db.query('UPDATE alerts SET seen = true WHERE user_id = $1 AND NOT seen', [req.user.id]);
    res.json({ alerts: rows });
  }));
  app.get('/api/push', route(async (req, res) => res.json({ key: await notices.publicKey() })));
  app.post('/api/push', signedIn(async (req, res) => {
    if (!await notices.addDevice(req.user.id, req.body)) throw new Problem('This browser cannot receive notices.');
    res.status(201).json({});
  }));

  /* ---------- A business, as others see it ---------- */
  app.get('/api/users/:id', route(async (req, res) => {
    const me = viewer(req), id = idOf(req.params.id);
    const user = (await db.query(`SELECT u.id, u.kind, u.name, u.business, u.city, u.created_at, ${STARS},
      (SELECT count(*)::int FROM deals d JOIN threads t ON t.id = d.thread_id JOIN listings l ON l.id = t.listing_id JOIN users a ON a.id = t.asker_id
        WHERE d.status = 'DONE' AND a.kind = 'google' AND u.id IN (t.asker_id, l.user_id)) AS deals
      FROM users u WHERE u.id = $1 AND (u.kind <> 'guest' OR u.id = $2)`, [id, me])).rows[0];
    if (!user) throw new Problem('Not found.', 404);
    const { rows: notes } = await db.query(`SELECT g.stars, g.note, g.created_at, f.name FROM ratings g JOIN users f ON f.id = g.from_id
      WHERE g.to_id = $1 AND f.kind = 'google' ORDER BY g.created_at DESC LIMIT 20`, [id]);
    const { rows: posts } = await db.query(`SELECT ${CARD} ${FROM} WHERE l.user_id = $2 AND l.status = 'OPEN' AND ${visibleTo(1)} ORDER BY l.created_at DESC LIMIT 12`, [me, id]);
    res.json({ user, notes, posts });
  }));

  app.post('/api/listings', signedIn(async (req, res) => {
    const fields = listingFields(req.body), photos = readPhotos(req.body.photos);
    await underLimit('listings', 'user_id', req.user, LIMITS[req.user.kind].posts, 'That is enough posts for one day. Try again tomorrow.');
    await roomFor(photos);
    const id = await db.tx(async tx => {
      const { rows } = await tx.query(`INSERT INTO listings (user_id,kind,title,description,category,material,condition,price,quantity,unit,city,every)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`, [req.user.id, ...fields]);
      await addPhotos(tx, rows[0].id, photos);
      return rows[0].id;
    });
    if (req.user.kind === 'google') await tellMatches(id, req.user.id);
    res.status(201).json({ id });
  }));

  app.put('/api/listings/:id', signedIn(async (req, res) => {
    const { id } = await ownListing(req);
    const fields = listingFields(req.body), photos = readPhotos(req.body.photos);
    await roomFor(photos);
    await db.tx(async tx => {
      await tx.query(`UPDATE listings SET kind=$2,title=$3,description=$4,category=$5,material=$6,condition=$7,price=$8,quantity=$9,unit=$10,city=$11,every=$12 WHERE id=$1`, [id, ...fields]);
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
    const { rows } = await db.query('SELECT 1 FROM deals d JOIN threads t ON t.id = d.thread_id WHERE t.listing_id = $1 LIMIT 1', [id]);
    if (rows[0]) throw new Problem('This post has a deal, so it stays in both records.');
    await db.query('DELETE FROM listings WHERE id = $1', [id]);
    res.json({});
  }));

  app.post('/api/listings/:id/report', signedIn(async (req, res) => {
    if (req.user.kind !== 'google') throw new Problem('Sign in with Google to report a post.', 403);
    const listing = await readable(idOf(req.params.id), req.user.id);
    if (listing.owner_kind !== 'google' || listing.user_id === req.user.id) throw new Problem('This post cannot be reported.');
    await db.query('INSERT INTO reports (listing_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [listing.id, req.user.id]);
    res.status(201).json({});
  }));

  app.get('/api/photos/:id', route(async (req, res) => {
    const { rows } = await db.query(`SELECT p.data ${FROM} JOIN photos p ON p.listing_id = l.id WHERE p.id = $2 AND ${visibleTo(1)}`, [viewer(req), idOf(req.params.id)]);
    if (!rows[0]) throw new Problem('Not found.', 404);
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' }).send(Buffer.from(rows[0].data));
  }));

  /* ---------- Chat and deals ---------- */
  const addMessage = async (threadId, senderId, body, offer = null) => {
    await db.query('INSERT INTO messages (thread_id, sender_id, body, offer) VALUES ($1, $2, $3, $4)', [threadId, senderId, body, offer]);
    await db.query('UPDATE threads SET updated_at = now() WHERE id = $1', [threadId]);
  };
  const readMessage = body => {
    const message = text(body.body, 'message', 1000, false), offer = whole(body.offer, 'offer', 1, false);
    if (!message && offer === null) throw new Problem('Please write a message or an offer.');
    return [message, offer];
  };
  // A thread is visible to exactly two people: the one who asked and the one who posted.
  const THREAD = `SELECT t.id, t.listing_id, t.asker_id, l.user_id AS owner_id, l.kind, l.title, l.material, l.category, l.price, l.quantity, l.unit, l.city, l.status,
    o.name AS owner, o.kind AS owner_kind, a.name AS asker, d.id AS deal_id, d.status AS deal_status, d.price AS deal_price, d.created_at AS deal_at
    FROM threads t JOIN listings l ON l.id = t.listing_id JOIN users a ON a.id = t.asker_id JOIN users o ON o.id = l.user_id LEFT JOIN deals d ON d.thread_id = t.id`;
  const myThread = async (req, id = idOf(req.params.id)) => {
    const row = (await db.query(`${THREAD} WHERE t.id = $1 AND $2 IN (t.asker_id, l.user_id)`, [id, req.user.id])).rows[0];
    if (!row) throw new Problem('Not found.', 404);
    return row;
  };
  const makeDeal = (thread, price) => db.tx(async tx => {
    // Example posts stay open for the next visitor. A real post is taken off the list, and only one person can get it.
    if (thread.owner_kind !== 'example') {
      const { rows } = await tx.query("UPDATE listings SET status = 'SOLD' WHERE id = $1 AND status = 'OPEN' RETURNING id", [thread.listing_id]);
      if (!rows[0]) throw new Problem('This one is already gone.');
    }
    const { rows } = await tx.query(`INSERT INTO deals (thread_id, price, quantity, unit) VALUES ($1, $2, $3, $4)
      ON CONFLICT (thread_id) DO NOTHING RETURNING id`, [thread.id, price, thread.quantity, thread.unit]);
    if (!rows[0]) throw new Problem('You already agreed a price.');
  });

  /* Example businesses answer by simple rules: a fair offer is taken, a poor one gets a counter-offer. */
  async function exampleReply(thread, offer) {
    const selling = thread.kind === 'SELL', per = thread.unit === 'piece' ? '' : ` a ${thread.unit}`;
    if (thread.deal_id) return addMessage(thread.id, thread.owner_id, 'We already agreed. Press "Mark as handed over" once it has moved.');
    if (offer === null) return addMessage(thread.id, thread.owner_id, `Hello! Yes, ${selling ? 'it is still here' : 'we still need it'}. We ${selling ? 'ask' : 'pay'} about ${rupees(thread.price)}${per}. Send us an offer.`);
    const limit = Math.round(thread.price * (selling ? 0.9 : 1.1));
    if (selling ? offer >= limit : offer <= limit) {
      await makeDeal(thread, offer);
      return addMessage(thread.id, thread.owner_id, `${rupees(offer)}${per} works for us. Deal!`);
    }
    return addMessage(thread.id, thread.owner_id, `That is too ${selling ? 'low' : 'high'} for us. We can do this price:`, limit);
  }
  const tellOther = (req, thread, body) => {
    const to = thread.asker_id === req.user.id ? { id: thread.owner_id, kind: thread.owner_kind } : { id: thread.asker_id };
    if (to.kind !== 'example') notices.tell(to.id, `${req.user.name} about "${thread.title}"`, body.slice(0, 120), '/#messages');
  };
  const speak = async (req, thread, [message, offer]) => {
    if (offer !== null && thread.deal_id) throw new Problem('You already agreed a price.');
    await underLimit('messages', 'sender_id', req.user, LIMITS[req.user.kind].messages, 'That is enough messages for one day.');
    await addMessage(thread.id, req.user.id, message, offer);
    tellOther(req, thread, offer === null ? message : `Offers ${rupees(offer)}${thread.unit === 'piece' ? '' : ` a ${thread.unit}`}. ${message}`);
    if (thread.owner_kind === 'example') await exampleReply(thread, offer);
  };

  app.post('/api/listings/:id/messages', signedIn(async (req, res) => {
    const listing = await readable(idOf(req.params.id), req.user.id);
    if (listing.user_id === req.user.id) throw new Problem('This is your own post.');
    if (listing.status !== 'OPEN') throw new Problem('This one is already gone.');
    if (req.user.kind === 'guest' && listing.owner_kind !== 'example') throw new Problem('This is a real business. Sign in with Google to message them.', 403);
    const message = readMessage(req.body);
    const { rows } = await db.query(`INSERT INTO threads (listing_id, asker_id) VALUES ($1, $2)
      ON CONFLICT (listing_id, asker_id) DO UPDATE SET updated_at = now() RETURNING id`, [listing.id, req.user.id]);
    await speak(req, await myThread(req, rows[0].id), message);
    res.status(201).json({ thread: rows[0].id });
  }));

  app.get('/api/threads', signedIn(async (req, res) => {
    const { rows } = await db.query(`SELECT t.id, l.title, l.category, CASE WHEN t.asker_id = $1 THEN o.name ELSE a.name END AS other, d.status AS deal_status,
      (SELECT count(*)::int FROM messages m WHERE m.thread_id = t.id AND NOT m.seen AND m.sender_id <> $1) AS unread
      FROM threads t JOIN listings l ON l.id = t.listing_id JOIN users a ON a.id = t.asker_id JOIN users o ON o.id = l.user_id LEFT JOIN deals d ON d.thread_id = t.id
      WHERE $1 IN (t.asker_id, l.user_id) ORDER BY t.updated_at DESC LIMIT 100`, [req.user.id]);
    res.json({ threads: rows });
  }));

  app.get('/api/threads/:id', signedIn(async (req, res) => {
    const t = await myThread(req);
    await db.query('UPDATE messages SET seen = true WHERE thread_id = $1 AND sender_id <> $2 AND NOT seen', [t.id, req.user.id]);
    const { rows } = await db.query(`SELECT * FROM (SELECT id, sender_id = $2 AS mine, body, offer, created_at FROM messages
      WHERE thread_id = $1 ORDER BY id DESC LIMIT 200) recent ORDER BY id`, [t.id, req.user.id]);
    res.json({
      thread: { id: t.id, listing: t.listing_id, title: t.title, unit: t.unit, other: t.asker_id === req.user.id ? t.owner : t.asker, example: t.owner_kind === 'example', open: t.status === 'OPEN', deal: t.deal_id && { id: t.deal_id, status: t.deal_status, price: t.deal_price } },
      messages: rows
    });
  }));

  app.post('/api/threads/:id/messages', signedIn(async (req, res) => {
    await speak(req, await myThread(req), readMessage(req.body));
    res.status(201).json({});
  }));

  app.post('/api/threads/:id/accept', signedIn(async (req, res) => {
    const thread = await myThread(req);
    // Only the newest offer counts, and only the other side can accept it.
    const last = (await db.query('SELECT id, sender_id, offer FROM messages WHERE thread_id = $1 AND offer IS NOT NULL ORDER BY id DESC LIMIT 1', [thread.id])).rows[0];
    if (!last || last.id !== Number(req.body.message) || last.sender_id === req.user.id) throw new Problem('That offer is no longer the latest one.');
    await makeDeal(thread, last.offer);
    await addMessage(thread.id, req.user.id, `I accept ${rupees(last.offer)}.`);
    tellOther(req, thread, `Accepted ${rupees(last.offer)}. It is a deal.`);
    res.status(201).json({});
  }));

  const DEAL = `SELECT d.id, d.price, d.quantity, d.unit, d.status, d.created_at, d.done_at, t.id AS thread, l.title, l.material, l.category, l.city,
    CASE WHEN l.kind = 'SELL' THEN o.name ELSE a.name END AS seller, CASE WHEN l.kind = 'SELL' THEN a.name ELSE o.name END AS buyer,
    ((l.kind = 'SELL') = (l.user_id = $1)) AS selling, l.every, CASE WHEN l.user_id = $1 THEN t.asker_id ELSE l.user_id END AS other_id,
    (SELECT g.stars FROM ratings g WHERE g.deal_id = d.id AND g.from_id = $1) AS my_stars
    FROM deals d JOIN threads t ON t.id = d.thread_id JOIN listings l ON l.id = t.listing_id JOIN users a ON a.id = t.asker_id JOIN users o ON o.id = l.user_id
    WHERE $1 IN (t.asker_id, l.user_id)`;
  app.get('/api/deals', signedIn(async (req, res) => {
    res.json({ deals: (await db.query(`${DEAL} ORDER BY d.created_at DESC LIMIT 200`, [req.user.id])).rows });
  }));
  app.post('/api/deals/:id/done', signedIn(async (req, res) => {
    const deal = (await db.query(`${DEAL} AND d.id = $2`, [req.user.id, idOf(req.params.id)])).rows[0];
    if (!deal) throw new Problem('Not found.', 404);
    await db.query("UPDATE deals SET status = 'DONE', done_at = now() WHERE id = $1 AND status = 'AGREED'", [deal.id]);
    res.status(201).json({});
  }));
  app.post('/api/deals/:id/rate', signedIn(async (req, res) => {
    const stars = whole(req.body.stars, 'number of stars', 1), note = text(req.body.note, 'note', 200, false);
    if (stars > 5) throw new Problem('Five stars is the most.');
    const deal = (await db.query(`${DEAL} AND d.id = $2 AND d.status = 'DONE'`, [req.user.id, idOf(req.params.id)])).rows[0];
    if (!deal) throw new Problem('You can rate a deal once it is handed over.', 404);
    await db.query(`INSERT INTO ratings (deal_id, from_id, to_id, stars, note) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (deal_id, from_id) DO UPDATE SET stars = excluded.stars, note = excluded.note`, [deal.id, req.user.id, deal.other_id, stars, note]);
    res.status(201).json({});
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((error, req, res, next) => {
    const status = error.status || 500;
    if (!(error instanceof Problem) && status >= 500) console.error(error);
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
      .listen(PORT, () => console.log(`ReguFlow on http://localhost:${PORT} (${db.permanent ? 'Postgres' : 'demo mode, nothing is kept'})`));
  }).catch(error => {
    console.error('Could not start:', error.message);
    process.exit(1);
  });
}

module.exports = { createApp };
