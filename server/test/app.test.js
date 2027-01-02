const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../server');
const { openDatabase } = require('../db');
const { match } = require('../match');
const guide = require('../../public/guide.js');

let db, server, base;
const sent = []; // notices that would have gone out
before(async () => {
  db = await openDatabase(process.env.TEST_DATABASE_URL);
  // Stands in for Google: the "credential" is just the person's name.
  const verifyGoogle = async name => {
    if (name === 'forged') throw new Error('bad token');
    return { sub: name, name, email: `${name}@example.test`, email_verified: true };
  };
  server = createApp({ db, googleClientId: 'test', verifyGoogle, send: async (device, body) => { sent.push({ to: device.endpoint, ...JSON.parse(body) }); if (device.endpoint.endsWith('gone')) throw Object.assign(new Error(), { statusCode: 410 }); } }).listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server.close(); await db.close(); });

async function call(path, { method = 'GET', body, as, type = 'application/json' } = {}) {
  const res = await fetch(base + path, { method, headers: { ...(body && { 'Content-Type': type }), ...(as && { Cookie: as }) }, body: body && JSON.stringify(body) });
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const post = (path, as, body = {}) => call(path, { method: 'POST', as, body });
const google = (credential, { token = 't1', csrf = 't1' } = {}) => fetch(base + '/login/google', { method: 'POST', redirect: 'manual', headers: { Cookie: `g_csrf_token=${csrf}` }, body: new URLSearchParams({ credential, g_csrf_token: token }) });
const login = async name => (await google(name)).headers.get('set-cookie').split(';')[0];
const guest = async () => (await post('/guest')).cookie;
const lathe = { kind: 'SELL', title: 'Lathe machine', material: 'workshop-machine', condition: 'Used', price: 100, quantity: 1, unit: 'piece', city: 'Pune' };
const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
const example = async title => (await call('/listings?q=' + encodeURIComponent(title))).data.listings.find(l => l.title.includes(title));

test('the guide understands everyday words, plurals, typing mistakes and Hindi', () => {
  for (const [said, id] of [['500 tonnes of slag', 'bf-slag'], ['old tyres', 'tyres'], ['plastic bottels', 'pet'], ['broken glasses', 'glass'], ['parali', 'straw'],
    ['cardboard boxes', 'cardboard'], ['batteries', 'battery'], ['used cooking oil', 'cooking-oil'], ['CNC lathe', 'workshop-machine'], ['steel slag', 'steel-slag']]) {
    assert.equal(guide.find(said)[0]?.id, id, said);
  }
  assert.deepEqual(guide.find('spaceship'), []);
  assert.deepEqual(guide.find('  !! '), []);
  assert.ok(guide.replacements('river sand').some(e => e.id === 'foundry-sand'));
  for (const e of guide.ENTRIES) {
    assert.ok(guide.CATEGORIES[e.category] && e.uses.length && e.uses.every(u => u.length === 3) && e.care, e.id);
    assert.equal(guide.find(e.name)[0].id, e.id, `${e.name} finds itself`);
  }
});

test('matching: same thing, stand-ins, distance and whether the trip pays', () => {
  const slag = { kind: 'SELL', title: 'Slag', material: 'bf-slag', category: 'minerals', city: 'Jamshedpur', quantity: 500, unit: 'tonne', price: 750 };
  const want = { kind: 'WANT', title: 'Slag', material: 'bf-slag', category: 'minerals', city: 'Chaibasa', quantity: 300, unit: 'tonne', price: 1100 };
  const near = match(slag, want);
  assert.equal(near.km, 49);
  assert.equal(near.trip.worth, 'yes');
  assert.deepEqual(match(want, slag), near, 'the same from both sides');
  const far = match(slag, { ...want, city: 'Kochi' });
  assert.equal(far.trip.worth, 'no');
  assert.ok(far.score < near.score);
  const sand = { ...slag, title: 'Foundry sand', material: 'foundry-sand' };
  assert.match(match(sand, { ...want, title: 'River sand', material: null }).reasons[0], /job of river sand/);
  assert.equal(match(slag, slag), null);
  assert.equal(match(slag, { ...want, title: 'Cotton rags', material: 'cloth', category: 'paper' }), null);
  assert.equal(match({ ...slag, title: 'Lathe', material: 'workshop-machine', category: 'machines' }, { ...want, title: 'Printing press', material: 'workshop-machine', category: 'machines' }), null, 'a lathe is not a press');
  assert.equal(match(slag, { ...want, city: 'Somewhere' }).km, null);
  assert.equal(match({ ...slag, title: 'Sawdust', material: 'sawdust', category: 'paper' }, { ...want, title: 'Rice husk or sawdust', material: 'rice-husk', category: 'bio' }).reasons[0], 'The same thing');
});

test('browsing needs no account; posting does', async () => {
  assert.ok((await call('/listings')).data.listings.length > 5);
  assert.equal((await call('/listings?sort=constructor')).status, 200);
  assert.ok((await call('/fits?title=slag&material=bf-slag&city=Ranchi')).data.matches.length);
  assert.equal((await post('/listings', null, lathe)).status, 401);
  assert.equal((await call('/me', { as: 'session=1.9999999999.forged' })).data.user, null);
  for (const res of [await google('forged'), await google('asha', { token: 'other' }), await google('asha', { token: '', csrf: '' })]) {
    assert.equal(res.headers.get('location'), '/?signin=failed');
    assert.equal(res.headers.get('set-cookie'), null);
  }
  assert.equal((await google('asha')).headers.get('location'), '/');
  assert.equal((await call('/guest', { method: 'POST', body: { a: 1 }, type: 'text/plain' })).status, 415);
});

test('post, search, photos, edit, delete, and only by the owner', async () => {
  const seller = await login('asha'), other = await login('ravi');
  assert.equal((await post('/listings', seller, { ...lathe, price: -1 })).status, 400);
  assert.equal((await post('/listings', seller, { ...lathe, material: 'nonsense' })).status, 400);
  assert.equal((await post('/listings', seller, { ...lathe, photos: ['data:image/jpeg;base64,PHN2Zz4='] })).status, 400);
  const { data: { id } } = await post('/listings', seller, { ...lathe, title: 'Zebra lathe', photos: [jpeg] });
  const found = (await call('/listings?q=zebra')).data.listings;
  assert.equal(found.length, 1);
  assert.equal((await call('/listings?q=%25')).data.listings.length, 0, 'search treats % as a normal letter');
  assert.ok((await call('/listings?q=rags')).data.listings.some(l => l.material === 'cloth'), 'search knows cloth can be rags');
  assert.equal((await call(`/photos/${found[0].photo}`)).data[0], 0xff);
  for (const [method, body] of [['PUT', lathe], ['PATCH', { status: 'SOLD' }], ['DELETE', undefined]]) {
    assert.equal((await call(`/listings/${id}`, { method, body, as: other })).status, 404, method);
  }
  assert.equal((await call(`/listings/${id}`, { method: 'PUT', as: seller, body: { ...lathe, title: 'Zebra lathe', price: 250 } })).status, 200);
  const detail = (await call(`/listings/${id}`)).data;
  assert.equal(detail.listing.price, 250);
  assert.equal(detail.photos.length, 1, 'editing without new photos keeps the old ones');
  assert.ok(detail.matches[0].post.title.includes('lathe'));
  assert.ok(!JSON.stringify(detail).includes('@example.test'), 'emails are never shown to others');
  assert.equal((await call('/listings?mine=1', { as: seller })).data.listings[0].fits, 1);
  assert.equal((await call(`/listings/${id}`, { method: 'DELETE', as: seller })).status, 200);
  assert.equal((await call(`/listings/${id}`)).status, 404);
});

test('two people: private chat, offers, one deal, handed over', async () => {
  const seller = await login('meena'), buyer = await login('john'), stranger = await login('sam');
  const { data: { id } } = await post('/listings', seller, lathe);
  assert.equal((await post(`/listings/${id}/messages`, seller, { body: 'hi' })).status, 400, 'own post');
  assert.equal((await post(`/listings/${id}/messages`, buyer)).status, 400, 'empty');
  const { data: { thread } } = await post(`/listings/${id}/messages`, buyer, { body: 'Still there?', offer: 90 });
  const { data: { thread: second } } = await post(`/listings/${id}/messages`, stranger, { offer: 95 });
  assert.equal((await call('/me', { as: seller })).data.unread, 2);
  assert.equal((await call(`/threads/${thread}`, { as: stranger })).status, 404);
  assert.equal((await post(`/threads/${thread}/messages`, stranger, { body: 'x' })).status, 404);
  const { data: { messages } } = await call(`/threads/${thread}`, { as: seller });
  const message = messages[0].id;
  assert.equal((await post(`/threads/${thread}/accept`, buyer, { message })).status, 400, 'nobody accepts their own offer');
  assert.equal((await post(`/threads/${thread}/accept`, stranger, { message })).status, 404);
  assert.equal((await post(`/threads/${thread}/accept`, seller, { message })).status, 201);
  assert.equal((await post(`/threads/${thread}/accept`, seller, { message })).status, 400, 'not twice');
  const other = (await call(`/threads/${second}`, { as: seller })).data.messages[0].id;
  assert.equal((await post(`/threads/${second}/accept`, seller, { message: other })).status, 400, 'it is already gone');
  assert.ok(!(await call('/listings')).data.listings.some(l => l.id === id));
  const deal = (await call('/deals', { as: buyer })).data.deals[0];
  assert.deepEqual([deal.price, deal.seller, deal.buyer, deal.selling], [90, 'meena', 'john', false]);
  assert.equal((await post(`/deals/${deal.id}/done`, stranger)).status, 404);
  assert.equal((await post(`/deals/${deal.id}/done`, buyer)).status, 201);
  assert.equal((await call('/deals', { as: seller })).data.deals[0].status, 'DONE');
  assert.equal((await call(`/listings/${id}`, { method: 'DELETE', as: seller })).status, 400, 'a post with a deal stays');
  assert.equal((await post(`/deals/${deal.id}/rate`, stranger, { stars: 1 })).status, 404);
  assert.equal((await post(`/deals/${deal.id}/rate`, buyer, { stars: 6 })).status, 400);
  assert.equal((await post(`/deals/${deal.id}/rate`, buyer, { stars: 2 })).status, 201);
  assert.equal((await post(`/deals/${deal.id}/rate`, buyer, { stars: 4, note: 'On time' })).status, 201, 'you may change your mind');
  const sellerId = (await call('/me', { as: seller })).data.user.id;
  const page = (await call(`/users/${sellerId}`)).data;
  assert.deepEqual([page.user.stars, page.user.deals, page.notes.length, page.notes[0].note], [4, 1, 1, 'On time']);
  assert.ok(!JSON.stringify(page).includes('@example.test'));
  assert.equal((await call('/me', { method: 'DELETE', as: buyer })).status, 200);
  assert.equal((await call('/threads', { as: seller })).data.threads.length, 1, 'deleting an account removes its chats');
});

test('a guest can try everything with the examples, and stays out of sight', async () => {
  const me = await guest(), real = await login('kiran');
  const mine = (await post('/listings', me, { ...lathe, title: 'Guest lathe', photos: [jpeg] })).data.id;
  assert.equal((await call(`/listings/${mine}`, { as: me })).status, 200);
  const guestId = (await call('/me', { as: me })).data.user.id;
  assert.equal((await call(`/users/${guestId}`, { as: real })).status, 404);
  const photo = (await call(`/listings/${mine}`, { as: me })).data.photos[0];
  assert.equal((await call(`/listings/${mine}`, { as: real })).status, 404);
  assert.equal((await call(`/photos/${photo}`)).status, 404);
  assert.ok(!(await call('/listings?q=Guest')).data.listings.length);

  const realPost = (await post('/listings', real, lathe)).data.id;
  assert.equal((await post(`/listings/${realPost}/messages`, me, { body: 'hi' })).status, 403);

  const mixer = await example('Dough mixer, 40');
  const { data: { thread } } = await post(`/listings/${mixer.id}/messages`, me, { offer: 1000 });
  let chat = (await call(`/threads/${thread}`, { as: me })).data;
  assert.equal(chat.messages.at(-1).offer, 25200, 'a low offer gets a counter-offer');
  assert.equal((await post(`/threads/${thread}/accept`, me, { message: chat.messages.at(-1).id })).status, 201);
  chat = (await call(`/threads/${thread}`, { as: me })).data;
  assert.equal(chat.thread.deal.price, 25200);
  assert.ok(await example('Dough mixer, 40'), 'example posts stay for the next visitor');

  const wanted = await example('Slag for cement');
  const sold = (await post(`/listings/${wanted.id}/messages`, me, { offer: 1150 })).data.thread;
  assert.equal((await call(`/threads/${sold}`, { as: me })).data.thread.deal.price, 1150);
  assert.equal((await call('/deals', { as: me })).data.deals.filter(d => d.selling).length, 1);
});

test('a new post alerts the people it fits, on the site and on their device', async () => {
  const baker = await login('baker'), maker = await login('maker');
  const device = end => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${end}`, keys: { p256dh: 'k', auth: 'a' } });
  assert.equal((await post('/push', baker, { ...device('x'), endpoint: 'https://127.0.0.1/inside' })).status, 400, 'only real push services');
  assert.equal((await post('/push', baker, device('baker'))).status, 201);
  assert.equal((await post('/push', baker, device('gone'))).status, 201);
  assert.match((await call('/push')).data.key, /^[\w-]{80,}$/);
  await post('/listings', baker, { kind: 'WANT', title: 'Sawdust for bedding', material: 'sawdust', price: 10, quantity: 50, unit: 'kg', city: 'Indore', every: 'WEEK' });
  const mine = { kind: 'SELL', title: 'Clean sawdust', material: 'sawdust', condition: 'Scrap', price: 8, quantity: 80, unit: 'kg', city: 'Indore', every: 'WEEK' };
  assert.equal((await post('/listings', maker, { ...mine, every: 'DAILY' })).status, 400);
  const { data: { id } } = await post('/listings', maker, mine);
  assert.equal((await call('/me', { as: baker })).data.alerts, 1);
  const { alerts } = (await call('/alerts', { as: baker })).data;
  assert.deepEqual([alerts[0].id, alerts[0].mine], [id, 'Sawdust for bedding']);
  assert.equal((await call('/me', { as: baker })).data.alerts, 0, 'seen');
  assert.equal((await call('/alerts', { as: maker })).data.alerts.length, 0);
  assert.ok((await call(`/listings/${id}`)).data.matches.some(m => m.reasons.includes('a steady supply')));
  await post(`/listings/${id}/messages`, maker === baker ? null : baker, { body: 'Hello' });
  await new Promise(r => setTimeout(r, 100));
  assert.ok(sent.some(n => n.to.endsWith('baker') && n.url === `/#item=${id}`));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM devices WHERE endpoint LIKE '%gone'")).rows[0].n, 0, 'dead devices are forgotten');
});

test('three reports hide a post; daily limits hold', async () => {
  const owner = await login('spammer');
  const id = (await post('/listings', owner, { ...lathe, title: 'Spam' })).data.id;
  assert.equal((await post(`/listings/${id}/report`, await guest())).status, 403);
  for (const name of ['r1', 'r1', 'r2']) await post(`/listings/${id}/report`, await login(name));
  assert.equal((await call(`/listings/${id}`)).status, 200);
  await post(`/listings/${id}/report`, await login('r3'));
  assert.equal((await call(`/listings/${id}`)).status, 404);
  const me = await guest(), codes = [];
  for (let i = 0; i < 4; i++) codes.push((await post('/listings', me, lathe)).status);
  assert.deepEqual(codes, [201, 201, 201, 429]);
});

test('an unreachable database falls back to demo mode instead of going down', async () => {
  const spare = await openDatabase('postgres://x:x@127.0.0.1:1/x');
  assert.equal(spare.permanent, false);
  assert.ok((await spare.query('SELECT count(*)::int AS n FROM listings')).rows[0].n > 5);
  await spare.close();
});
