const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { createApp, fit } = require('../server');
const { openDatabase } = require('../db');

let db, server, base;
before(async () => {
  db = await openDatabase();
  // Stands in for Google: the "credential" is just the person's name.
  const verifyGoogle = async name => {
    if (name === 'forged') throw new Error('bad token');
    return { sub: name, name, email: `${name}@example.test`, email_verified: true };
  };
  server = createApp({ db, googleClientId: 'test', verifyGoogle }).listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server.close(); await db.close(); });

async function call(path, { method = 'GET', body, as, type = 'application/json' } = {}) {
  const res = await fetch(base + path, { method, headers: { ...(body && { 'Content-Type': type }), ...(as && { Cookie: as }) }, body: body && JSON.stringify(body) });
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const login = async name => (await call('/login', { method: 'POST', body: { credential: name } })).cookie;
const post = { kind: 'SELL', title: 'Lathe machine', category: 'machines', condition: 'Used', price: 100, quantity: 1, unit: 'piece', city: 'Pune' };
const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');

test('browsing needs no account; posting does', async () => {
  assert.ok((await call('/listings')).data.listings.length > 5);
  assert.equal((await call('/listings', { method: 'POST', body: post })).status, 401);
  assert.equal((await call('/me', { as: 'session=1.9999999999.forged' })).status, 401);
  assert.equal((await call('/listings?sort=constructor')).status, 200);
  assert.equal((await call('/listings/1')).data.matches[0]?.title, 'Looking for a used CNC lathe', 'example posts show their matches');
  assert.equal((await call('/login', { method: 'POST', body: { credential: 'forged' } })).status, 401);
  assert.equal((await call('/login', { method: 'POST', body: { credential: 'x' }, type: 'text/plain' })).status, 415);
});

test('post, search, photos, edit, sell, delete, and only by the owner', async () => {
  const seller = await login('asha'), other = await login('ravi');
  assert.equal((await call('/listings', { method: 'POST', as: seller, body: { ...post, price: -1 } })).status, 400);
  assert.equal((await call('/listings', { method: 'POST', as: seller, body: { ...post, photos: ['data:image/jpeg;base64,PHN2Zz4='] } })).status, 400);
  const { data: { id } } = await call('/listings', { method: 'POST', as: seller, body: { ...post, title: 'Zebra lathe', photos: [jpeg] } });
  const found = (await call('/listings?q=zebra')).data.listings;
  assert.equal(found.length, 1);
  assert.equal((await call('/listings?q=%25')).data.listings.length, 0, 'search treats % as a normal letter');
  assert.equal((await call(`/photos/${found[0].photo}`)).data[0], 0xff);
  for (const [method, body] of [['PUT', post], ['PATCH', { status: 'SOLD' }], ['DELETE', undefined]]) {
    assert.equal((await call(`/listings/${id}`, { method, body, as: other })).status, 404, method);
  }
  assert.equal((await call(`/listings/${id}`, { method: 'PUT', as: seller, body: { ...post, title: 'Zebra lathe', price: 250 } })).status, 200);
  const detail = (await call(`/listings/${id}`)).data;
  assert.equal(detail.listing.price, 250);
  assert.equal(detail.photos.length, 1, 'editing without new photos keeps the old ones');
  assert.ok(!JSON.stringify(detail).includes('@example.test'), 'emails are never shown to others');
  await call(`/listings/${id}`, { method: 'PATCH', as: seller, body: { status: 'SOLD' } });
  assert.equal((await call('/listings?q=zebra')).data.listings.length, 0);
  assert.equal((await call('/listings?mine=1', { as: seller })).data.listings.length, 1);
  assert.equal((await call(`/listings/${id}`, { method: 'DELETE', as: seller })).status, 200);
  assert.equal((await call(`/listings/${id}`)).status, 404);
});

test('a chat is private to its two people and offers arrive', async () => {
  const seller = await login('meena'), buyer = await login('john'), stranger = await login('sam');
  const { data: { id } } = await call('/listings', { method: 'POST', as: seller, body: post });
  assert.equal((await call(`/listings/${id}/messages`, { method: 'POST', as: seller, body: { body: 'hi' } })).status, 400, 'own post');
  assert.equal((await call('/listings/1/messages', { method: 'POST', as: buyer, body: { body: 'hi' } })).status, 400, 'example post');
  assert.equal((await call(`/listings/${id}/messages`, { method: 'POST', as: buyer, body: {} })).status, 400, 'empty');
  const { data: { thread } } = await call(`/listings/${id}/messages`, { method: 'POST', as: buyer, body: { body: 'Still there?', offer: 90 } });
  assert.equal((await call('/me', { as: seller })).data.unread, 1);
  assert.equal((await call(`/threads/${thread}`, { as: stranger })).status, 404);
  assert.equal((await call(`/threads/${thread}/messages`, { method: 'POST', as: stranger, body: { body: 'x' } })).status, 404);
  const seen = (await call(`/threads/${thread}`, { as: seller })).data;
  assert.equal(seen.messages[0].offer, 90);
  assert.equal(seen.thread.other, 'john');
  assert.equal((await call('/me', { as: seller })).data.unread, 0);
  assert.equal((await call('/me', { method: 'DELETE', as: buyer })).status, 200);
  assert.equal((await call('/threads', { as: seller })).data.threads.length, 0, 'deleting an account removes its chats');
});

test('matches need a shared word, and the same city ranks higher', () => {
  const sell = { title: 'CNC lathe', city: 'Pune' };
  assert.ok(fit(sell, { title: 'Need lathes', city: 'Pune' }) > fit(sell, { title: 'Need a lathe', city: 'Delhi' }));
  assert.equal(fit(sell, { title: 'Need a drill', city: 'Pune' }), 0);
});
