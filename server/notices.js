/* Notices that reach people when the site is closed (Web Push). Free: the browser makers deliver them, no account needed. */
const webpush = require('web-push');

const DEVICES_EACH = 5;
// Only real push services: the address comes from the visitor, and our server will call it.
const SERVICES = /^https:\/\/(fcm\.googleapis\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|[a-z0-9-]+\.push\.apple\.com)\//;

function openNotices(db, send = webpush.sendNotification) {
  let keys = null;
  const loadKeys = () => keys ||= (async () => { // made once, then kept in the database
    await db.query("INSERT INTO settings (name, value) VALUES ('push', $1) ON CONFLICT DO NOTHING", [JSON.stringify(webpush.generateVAPIDKeys())]);
    return (await db.query("SELECT value FROM settings WHERE name = 'push'")).rows[0].value;
  })().catch(error => { keys = null; throw error; });

  return {
    publicKey: async () => (await loadKeys()).publicKey,
    async addDevice(userId, { endpoint, keys: k } = {}) {
      if (typeof endpoint !== 'string' || endpoint.length > 1000 || !SERVICES.test(endpoint) || typeof k?.p256dh !== 'string' || typeof k?.auth !== 'string' || k.p256dh.length > 200 || k.auth.length > 100) return false;
      await db.query(`INSERT INTO devices (endpoint, user_id, keys) VALUES ($1, $2, $3)
        ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, keys = excluded.keys, created_at = now()`, [endpoint, userId, JSON.stringify({ p256dh: k.p256dh, auth: k.auth })]);
      await db.query('DELETE FROM devices WHERE user_id = $1 AND endpoint NOT IN (SELECT endpoint FROM devices WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2)', [userId, DEVICES_EACH]);
      return true;
    },
    /** Runs on its own: a slow or broken push service must never hold up a message. */
    async tell(userId, title, body, url) {
      try {
        const { rows } = await db.query('SELECT endpoint, keys FROM devices WHERE user_id = $1', [userId]);
        if (!rows.length) return;
        const vapidDetails = { subject: 'https://reguflow.onrender.com', ...await loadKeys() };
        await Promise.all(rows.map(d => send(d, JSON.stringify({ title, body, url }), { vapidDetails, timeout: 8000, TTL: 24 * 3600 }).catch(async error => {
          if (error.statusCode === 404 || error.statusCode === 410) await db.query('DELETE FROM devices WHERE endpoint = $1', [d.endpoint]); // switched off there
          else console.error('Notice not sent:', error.statusCode || error.message);
        })));
      } catch (error) { console.error('Notice not sent:', error.message); }
    }
  };
}

module.exports = { openNotices };
