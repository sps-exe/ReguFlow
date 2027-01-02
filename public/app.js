const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rupees = n => n === null ? 'Ask for price' : '₹' + Number(n).toLocaleString('en-IN');
const state = { user: null, category: '', page: 0, clientId: '', thread: null, editing: null, draft: null, deals: [] };
const LABELS = Guide.CATEGORIES;
const per = unit => unit === 'piece' ? '' : ` a ${unit}`;
const amount = (n, unit) => `${Number(n).toLocaleString('en-IN')} ${unit}${n === 1 || unit === 'kg' ? '' : 's'}`;
const link = (name, value) => `#${name}=${encodeURIComponent(value)}`;

async function api(path, method = 'GET', body) {
  const res = await fetch('/api' + path, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'The server did not answer. Try again.'), { status: res.status });
  return data;
}

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4000);
}

const calm = () => document.documentElement.classList.contains('calm');
function burst(x = innerWidth / 2, y = innerHeight / 2) {
  if (calm()) return;
  const colours = ['#ffc531', '#c2441f', '#1a63a8', '#1d7047'];
  for (let i = 0; i < 70; i++) {
    const bit = document.body.appendChild(document.createElement('i'));
    bit.className = 'confetti';
    bit.style.cssText = `left:${x}px;top:${y}px;background:${colours[i % 4]}`;
    const angle = Math.random() * Math.PI * 2, far = 80 + Math.random() * 260;
    bit.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far - 80}px) rotate(${Math.random() * 600}deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${Math.cos(angle) * far * 1.15}px, ${Math.sin(angle) * far + 180}px) rotate(900deg)`, opacity: 0 }
    ], { duration: 1200 + Math.random() * 700, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => bit.remove();
  }
}

const OFTEN = { ONCE: '', WEEK: 'every week', MONTH: 'every month' };
const stars = n => n ? ` <span class="stars" role="img" aria-label="${n} out of 5 stars">★ ${n}</span>` : '';
const who = l => l.owner_kind === 'guest' ? esc(l.owner) : `<a href="#who=${l.user_id}">${esc(l.owner)}</a>`;

/* ---------- Cards ---------- */
const priceOf = l => `${l.kind === 'WANT' && l.price !== null ? 'Pays ' : ''}${rupees(l.price)}${l.price !== null && per(l.unit) ? ` <small>${per(l.unit)}</small>` : ''}`;
function card(l, i, mine) {
  const gone = l.status === 'SOLD';
  return `<article class="card ${l.kind}${gone ? ' sold' : ''}" style="--i:${i % 8}">
    <a href="#item=${l.id}">
      <div class="shot">${l.photo ? `<img src="/api/photos/${l.photo}" alt="" loading="lazy">` : picture(l.category)}
        <span class="tag">${gone ? 'Gone' : l.kind === 'SELL' ? 'Has it' : 'Needs it'}</span></div>
      <div class="inside">
        <p class="price">${priceOf(l)}</p>
        <h3>${esc(l.title)}</h3>
        <p>${amount(l.quantity, esc(l.unit))}${OFTEN[l.every] ? ` ${OFTEN[l.every]}` : ''}, ${esc(l.city)}</p>
        ${mine ? (l.fits ? `<p class="fits">${l.fits} ${l.fits === 1 ? 'match' : 'matches'} now</p>` : '') : `<p>${esc(l.owner)}${stars(l.stars)}</p>`}
      </div>
    </a>
    ${mine ? `<div class="actions">
      <button data-sold="${l.id}" data-to="${gone ? 'OPEN' : 'SOLD'}">${gone ? 'Put back' : 'Mark gone'}</button>
      <button class="plain" data-edit="${l.id}">Edit</button>
      <button class="plain" data-delete="${l.id}">Delete</button>
    </div>` : ''}
  </article>`;
}

const seen = new IntersectionObserver(found => found.forEach(f => {
  if (f.isIntersecting) { f.target.classList.add('in'); seen.unobserve(f.target); }
}));
const reveal = box => box.querySelectorAll('.card:not(.in)').forEach(c => seen.observe(c));

let asked = 0;
async function loadListings(more = false) {
  state.page = more ? state.page + 1 : 0;
  const query = new URLSearchParams(new FormData($('search')));
  query.set('category', state.category);
  query.set('page', state.page);
  const turn = ++asked;
  try {
    const { listings, more: hasMore } = await api('/listings?' + query);
    if (turn !== asked) return; // a newer search is on its way
    const html = listings.map((l, i) => card(l, i)).join('');
    if (more) $('listings').insertAdjacentHTML('beforeend', html);
    else $('listings').innerHTML = html || '<p class="empty">Nothing here yet. Change the search, or post that you need it.</p>';
    $('more').hidden = !hasMore;
    reveal($('listings'));
  } catch (error) {
    $('listings').innerHTML = `<p class="empty">Could not load. ${esc(error.message)}</p>`;
  }
}

/* ---------- Matches ---------- */
function tripLine(trip) {
  if (!trip) return '';
  const words = { yes: 'Worth the trip', tight: 'Tight: the truck eats most of it', no: 'Too far: the truck costs more than the load' };
  return `<small class="trip ${trip.worth}">${words[trip.worth]}</small><small>Truck about ${rupees(trip.truck)} for a load worth ${rupees(trip.value)}</small>`;
}
const matchList = matches => `<div class="matches">${matches.map((m, i) => `<a href="#item=${m.post.id}" style="--i:${i}">
  <div class="ring" style="--v:${m.score}">${m.score}%</div>
  <span><b>${esc(m.post.title)}</b><small>${esc(m.post.owner)}${stars(m.post.stars)}, ${esc(m.post.city)}. ${priceOf(m.post)}</small><small>${esc(m.reasons.join(', '))}</small>${tripLine(m.trip)}</span></a>`).join('')}</div>`;

/* ---------- The guide ---------- */
const entryCard = e => `<div class="found">
    <div class="source">${picture(e.category)}<h2>${esc(e.name)}</h2></div>
    <ul class="uses">${e.uses.map(([use, who, how], i) => `<li style="--i:${i}"><b>${esc(use)}</b><span>Who: ${esc(who)}</span><span>First: ${esc(how)}</span></li>`).join('')}</ul>
  </div>
  ${e.controlled ? `<p class="rule">${esc(e.controlled)}</p>` : ''}
  <p class="care"><b>Take care:</b> ${esc(e.care)}</p>`;

let guideTurn = 0;
async function showGuide(value = '') {
  const need = value.startsWith('need/'), q = value.replace(/^(have|need)\//, '').trim();
  const form = $('guide').querySelector('.ask');
  form.elements.mode.value = need ? 'need' : 'have';
  form.elements.q.value = q;
  modeChanged(form);
  const turn = ++guideTurn, box = $('answer');
  if (!q) { box.innerHTML = ''; return; }
  const same = Guide.find(q), instead = Guide.replacements(q);
  const first = need ? null : same[0];
  let html;
  if (need) {
    html = instead.length ? `<h2>You could use these instead of ${esc(q)}</h2><div class="cards flat">${instead.map((e, i) => `<article class="card in" style="--i:${i}"><a href="${link('guide', 'have/' + e.name)}"><div class="shot">${picture(e.category)}</div><div class="inside"><h3>${esc(e.name)}</h3><p>${esc(e.care)}</p></div></a></article>`).join('')}</div>`
      : same.length ? `<h2>${esc(same[0].name)}</h2>` : `<h2>We do not know a replacement for “${esc(q)}” yet</h2><p>You can still post that you need it.</p>`;
  } else if (first) {
    html = `${entryCard(first)}${same.length > 1 ? `<p class="also">Not that? Maybe: ${same.slice(1, 5).map(e => `<a href="${link('guide', 'have/' + e.name)}">${esc(e.name)}</a>`).join('')}</p>` : ''}`;
  } else html = `<h2>We do not know “${esc(q)}” yet</h2><p>Try a simpler word, or look through the guide below. You can still post it: someone may be searching for it.</p>`;
  box.innerHTML = `${html}
    <div class="next"><button data-draft>${need ? 'Post that I need it' : 'Post mine'}</button>
      <label>My city <input id="myCity" list="cities" maxlength="60" value="${esc(localStorage.city || '')}" placeholder="For distances"></label></div>
    <div id="nearby"></div>`;
  state.draft = { kind: need ? 'WANT' : 'SELL', title: q, material: same[0]?.id || '' };
  $('myCity').addEventListener('change', () => { localStorage.city = $('myCity').value.trim(); nearby(); });
  async function nearby() {
    try {
      const { matches } = await api('/fits?' + new URLSearchParams({ ...state.draft, city: localStorage.city || '' }));
      if (turn !== guideTurn) return;
      $('nearby').innerHTML = matches.length ? `<h2>${need ? 'They have it now' : 'They need it now'}</h2>${matchList(matches)}`
        : `<p class="empty">Nobody has posted ${need ? 'this' : 'that they need this'} yet. Post yours and they can find you.</p>`;
    } catch (error) { toast(error.message); }
  }
  await nearby();
}
function modeChanged(form) {
  const need = form.elements.mode.value === 'need';
  form.elements.q.placeholder = need ? 'river sand, coal, cleaning rags…' : 'slag, old lathe, cloth cuttings…';
  form.querySelector('button').textContent = need ? 'What can I use?' : 'Who can use it?';
}

/* ---------- One post ---------- */
async function openItem(id) {
  $('itemBody').innerHTML = '<p>Loading…</p>';
  if (!$('item').open) $('item').showModal();
  try {
    const { listing: l, photos, matches } = await api('/listings/' + encodeURIComponent(id));
    const own = state.user?.id === l.user_id, entry = Guide.byId(l.material), selling = l.kind === 'SELL';
    $('itemBody').innerHTML = `
      <div class="gallery">${photos.map(p => `<img src="/api/photos/${p}" alt="Photo of ${esc(l.title)}">`).join('') || picture(l.category)}</div>
      <p class="price">${priceOf(l)}</p>
      <h2 id="itemTitle">${esc(l.title)}</h2>
      <p class="facts">${[selling ? 'Has it' : 'Needs it', LABELS[l.category], l.condition, `${amount(l.quantity, l.unit)} ${OFTEN[l.every]}`.trim(), l.city].filter(Boolean).map(f => `<span>${esc(f)}</span>`).join('')}</p>
      <p class="words">${esc(l.description)}</p>
      <p>From <b>${who(l)}</b>${stars(l.stars)}${l.business ? `, ${esc(l.business)}` : ''}${l.owner_kind === 'example' ? ' (example business, answers by itself)' : ''}</p>
      ${entry?.controlled ? `<p class="rule">${esc(entry.controlled)}</p>` : ''}
      ${entry && selling ? `<p class="care"><b>Good for:</b> ${esc(entry.uses.map(u => u[0].toLowerCase()).join(', '))}. <a href="${link('guide', 'have/' + entry.name)}">See how</a></p>` : ''}
      ${own ? '<p><b>This is your post.</b></p>' : l.status === 'SOLD' ? '<p class="warn">Already gone.</p>'
        : `<form id="contact" data-id="${l.id}">
            <label>Message<input name="body" maxlength="1000" value="${selling ? 'Is this still available?' : 'I have what you need.'}"></label>
            <label>${selling ? 'Your offer' : 'Your price'} in ₹${per(l.unit)} (optional)<input name="offer" type="number" min="1"></label>
            <p class="warn" role="alert"></p>
            <button>Send</button>
          </form>`}
      ${matches.length ? `<h3>${selling ? 'Who needs this' : 'Who has this'}</h3>${matchList(matches)}` : ''}
      ${!own && l.owner_kind === 'google' ? `<p><button class="linklike" data-report="${l.id}">Report this post</button></p>` : ''}`;
    $('item').scrollTop = 0;
  } catch (error) {
    $('itemBody').innerHTML = `<p class="empty">${esc(error.message)}</p>`;
  }
}

/* ---------- A business ---------- */
async function openWho(id) {
  $('itemBody').innerHTML = '<p>Loading…</p>';
  if (!$('item').open) $('item').showModal();
  try {
    const { user, notes, posts } = await api('/users/' + encodeURIComponent(id));
    const since = new Date(user.created_at).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    $('itemBody').innerHTML = `<h2 id="itemTitle">${esc(user.name)}</h2>
      <p>${[user.business, user.city].filter(Boolean).map(esc).join(', ') || 'No details yet'}</p>
      ${user.kind === 'example' ? '<p class="care">A made-up business, so you can try ReguFlow. It answers by itself.</p>' : ''}
      <div class="numbers"><div><strong>${user.stars ? '★ ' + user.stars : 'New'}</strong>${user.stars ? `from ${notes.length}${notes.length === 20 ? '+' : ''} rating${notes.length === 1 ? '' : 's'}` : 'no ratings yet'}</div><div><strong>${user.deals}</strong>handed over</div><div><strong class="when">${since}</strong>joined</div></div>
      ${notes.length ? `<h3>What others said</h3>${notes.map(n => `<p class="note"><span class="stars">${'★'.repeat(n.stars)}</span> ${esc(n.note)} <small>${esc(n.name)}</small></p>`).join('')}` : ''}
      <h3>Open posts</h3>
      <div class="cards">${posts.map((l, i) => card(l, i)).join('') || '<p class="empty">Nothing open right now.</p>'}</div>`;
    reveal($('itemBody'));
    $('item').scrollTop = 0;
  } catch (error) {
    $('itemBody').innerHTML = `<p class="empty">${esc(error.message)}</p>`;
  }
}

/* ---------- Posting ---------- */
/* Shrinks a photo in the browser so uploads are quick and the database stays small. */
async function shrink(file) {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1100 / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.75);
}

let shots = [], guessed = true;
function postChanged() {
  const f = $('postForm').elements, want = f.kind.value === 'WANT';
  document.querySelector('.have-only').hidden = want;
  $('priceLabel').textContent = `${want ? 'You pay' : 'Price'} in ₹${per(f.unit.value)}`;
  const entry = Guide.byId(f.material.value);
  $('categoryLabel').hidden = !!entry;
  $('postHint').textContent = !entry ? '' : want ? `We will look for ${entry.name.toLowerCase()}.` : `Good for: ${entry.uses.map(u => u[0].toLowerCase()).join(', ')}. ${entry.controlled || ''}`;
}
function openPost(listing) {
  const form = $('postForm');
  state.editing = listing?.id || null;
  form.reset();
  shots = [];
  guessed = !listing?.id;
  $('previews').innerHTML = $('postError').textContent = '';
  const start = { city: state.user.city || localStorage.city || '', ...listing };
  for (const name of ['kind', 'title', 'material', 'category', 'condition', 'price', 'quantity', 'unit', 'every', 'city', 'description']) {
    if (start[name] !== undefined && start[name] !== null) form.elements[name].value = start[name];
  }
  $('postTitle').textContent = state.editing ? 'Edit your post' : 'Post something';
  $('postButton').textContent = state.editing ? 'Save' : 'Post it';
  postChanged();
  $('post').showModal();
}

/* ---------- Deals ---------- */
const tyre = x => `<circle cx="${x}" cy="27" r="6" fill="#16324f"/><circle cx="${x}" cy="27" r="2.4" fill="#fff"/>`;
const truckIcon = `<svg viewBox="0 0 64 34" aria-hidden="true"><path d="M2 21h38v5H2zM44 6h9l8 11v9H42V8q0-2 2-2z" fill="#c2441f"/><path d="M47 9h5l5 8H47z" fill="#d6ecf5"/><path d="M8 21v-9h12v9zM23 21V8h13v13z" fill="#ffc531"/>${tyre(13)}${tyre(50)}</svg>`;
async function loadDeals() {
  const { deals } = await api('/deals');
  state.deals = deals;
  const done = deals.filter(d => d.status === 'DONE');
  const weight = done.reduce((sum, d) => sum + (d.unit === 'tonne' ? d.quantity * 1000 : d.unit === 'kg' ? d.quantity : 0), 0);
  $('numbers').innerHTML = [[done.length, done.length === 1 ? 'thing back at work' : 'things back at work'], [weight < 1000 ? `${weight} kg` : (weight / 1000).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + ' t', 'kept out of the dump'], [rupees(done.reduce((sum, d) => sum + d.price * d.quantity, 0)), 'agreed in those deals']]
    .map(([big, small]) => `<div><strong>${big}</strong>${small}</div>`).join('');
  $('deals').innerHTML = deals.map(d => `<article class="deal" data-deal="${d.id}">
      <h3>${esc(d.title)}</h3>
      <p>You ${d.selling ? 'give' : 'get'} ${amount(d.quantity, esc(d.unit))} at ${rupees(d.price)}${per(d.unit)}. ${d.selling ? 'To' : 'From'} <b>${esc(d.selling ? d.buyer : d.seller)}</b>.</p>
      <div class="road" style="--at:${d.status === 'DONE' ? 1 : 0}">${truckIcon}</div>
      <div class="steps"><span>Price agreed</span><span>Handed over${d.status === 'DONE' ? ' ✓' : ''}</span></div>
      <div class="actions">${d.status === 'DONE' ? '' : `<button data-done="${d.id}">Mark as handed over</button>`}${d.status === 'DONE' ? `<span class="rate" role="group" aria-label="Rate ${esc(d.selling ? d.buyer : d.seller)}">${d.my_stars ? 'You gave' : 'How did it go?'} ${[1, 2, 3, 4, 5].map(n => `<button class="star${n <= d.my_stars ? ' on' : ''}" data-rate="${d.id}" data-stars="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</span>` : ''}<button class="plain" data-slip="${d.id}">Handover slip</button><button class="plain" data-thread="${d.thread}">Open chat</button></div>
    </article>`).join('') || '<p class="empty">No deals yet. Open a post and send an offer.</p>';
}
async function finishDeal(id) {
  await api(`/deals/${id}/done`, 'POST', {});
  await loadDeals();
  // Draw the truck at the start, then let it drive.
  const road = document.querySelector(`[data-deal="${id}"] .road`);
  if (road) {
    road.style.setProperty('--at', 0);
    road.offsetWidth;
    road.style.setProperty('--at', 1);
  }
  setTimeout(burst, 1500);
  toast('Handed over. It is back at work.');
}
function openSlip(id) {
  const d = state.deals.find(x => x.id === id), e = Guide.byId(d.material);
  const rows = [['Thing', d.title], ['Amount', amount(d.quantity, d.unit)], ['Price', `${rupees(d.price)}${per(d.unit)}, ${rupees(d.price * d.quantity)} in all`], ['From', d.seller], ['To', d.buyer], ['Pick-up city', d.city], ['Agreed on', new Date(d.created_at).toLocaleDateString('en-IN', { dateStyle: 'long' })]];
  $('slipBody').innerHTML = `<h2 id="slipTitle">Handover slip ${d.id}</h2>
    <table class="slip">${rows.map(([a, b]) => `<tr><th>${a}</th><td>${esc(b)}</td></tr>`).join('')}</table>
    ${e ? `<p><b>Take care:</b> ${esc(e.care)}</p>${e.controlled ? `<p><b>Rules:</b> ${esc(e.controlled)}</p>` : ''}` : ''}
    <div class="sign"><span>Given by</span><span>Received by</span></div>
    <p><small>A note between the two businesses. Not a tax invoice or a legal waste manifest.</small></p>
    <button id="print">Print</button>`;
  $('slip').showModal();
}

/* Notices when the site is closed. Shown only where the browser can do it and has not been asked yet. */
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function turnOnPush() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notices are blocked. You can allow them in the browser settings for this site.');
  const worker = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const { key } = await api('/push');
  let device;
  try {
    device = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  } catch { throw new Error('This browser has its notice service switched off. In Brave: Settings, Privacy, "Use Google services for push messaging".'); }
  await api('/push', 'POST', device.toJSON());
  localStorage.push = state.user.id;
}
async function loadAlerts() {
  const { alerts } = await api('/alerts');
  $('alertList').innerHTML = alerts.length ? matchList(alerts.map(a => ({ post: a, score: a.score, reasons: [`fits your post "${a.mine}"`], trip: null })))
    : '<p>When someone posts a thing that fits yours, it shows up here.</p>';
  refreshUser(); // clears the badge
  $('push').hidden = !canPush || state.user.kind !== 'google' || localStorage.push === String(state.user.id);
}

async function loadMine() {
  const [{ listings }] = await Promise.all([api('/listings?mine=1'), loadDeals(), loadAlerts()]);
  $('myListings').innerHTML = listings.map((l, i) => card(l, i, true)).join('') || '<p class="empty">You have not posted anything yet. Press + Post.</p>';
  reveal($('myListings'));
  for (const name of ['name', 'business', 'city']) $('profile').elements[name].value = state.user[name];
}

/* ---------- Messages ---------- */
async function loadThreads() {
  const { threads } = await api('/threads');
  if (state.thread && !threads.some(t => t.id === state.thread)) { // its post was deleted
    state.thread = null;
    $('chat').hidden = true;
  }
  $('threads').innerHTML = threads.map(t => `<button class="thread${t.id === state.thread ? ' on' : ''}" data-thread="${t.id}">
    <b>${esc(t.other)}</b>${t.unread ? `<i>${t.unread}</i>` : ''}<span>${esc(t.title)}${t.deal_status ? ` (${t.deal_status === 'DONE' ? 'handed over' : 'deal'})` : ''}</span></button>`).join('')
    || '<p class="empty">No messages yet. Open a post and say hello.</p>';
}

let drawn = '';
async function loadChat() {
  const id = state.thread;
  const { thread, messages } = await api('/threads/' + id);
  if (id !== state.thread) return;
  $('chat').hidden = false;
  $('chatTitle').innerHTML = `${esc(thread.other)} about <a href="#item=${thread.listing}">${esc(thread.title)}</a>`;
  const key = `${id}:${messages.at(-1)?.id}:${thread.deal?.status}`;
  if (key === drawn) return;
  drawn = key;
  $('dealBar').innerHTML = !thread.deal ? '' : `<b>Deal at ${rupees(thread.deal.price)}${per(thread.unit)}</b>${thread.deal.status === 'DONE' ? '<span>Handed over ✓</span>' : `<button data-done="${thread.deal.id}">Mark as handed over</button>`}`;
  const offerBox = $('reply').elements.offer;
  offerBox.hidden = !!thread.deal;
  offerBox.placeholder = `Offer ₹${per(thread.unit)}`;
  const last = messages.filter(m => m.offer).at(-1);
  $('bubbles').innerHTML = messages.map(m => `<p class="${m.mine ? 'mine' : ''}">${esc(m.body)}${m.offer ? `<b>Offer: ${rupees(m.offer)}${per(thread.unit)}</b>` : ''}
    ${m === last && !m.mine && !thread.deal && (thread.open || thread.example) ? `<button data-accept="${m.id}">Accept</button>` : ''}
    <small>${new Date(m.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></p>`).join('');
  $('bubbles').scrollTop = $('bubbles').scrollHeight;
}
async function openChat(id) {
  state.thread = id;
  if (location.hash !== '#messages') { jump = true; location.hash = 'messages'; return; }
  await loadChat(); await loadThreads(); await refreshUser();
}

/* ---------- Signing in ---------- */
function setUser(user, unread = 0, alerts = 0) {
  state.user = user;
  document.querySelectorAll('.private').forEach(a => { a.hidden = !user; });
  $('signin').hidden = !!user;
  $('unread').hidden = !unread;
  $('unread').textContent = unread;
  $('alerts').hidden = !alerts;
  $('alerts').textContent = alerts;
}
async function refreshUser() {
  try {
    const { user, unread, alerts } = await api('/me');
    setUser(user, unread, alerts);
  } catch { /* offline for a moment: keep what we have */ }
}

let afterLogin = null; // what the person was about to do
async function welcome({ user }) {
  setUser(user);
  $('login').close();
  toast(user.kind === 'guest' ? 'You are in as a guest. Try sending an offer.' : `Hello ${user.name}.`);
  const next = afterLogin;
  afterLogin = null;
  if (next) next(); else route();
  refreshUser();
  loadListings();
}
let googleReady;
function showLogin(next = null) {
  afterLogin = next;
  $('loginNote').textContent = '';
  $('googleChoice').hidden = !state.clientId;
  $('login').showModal();
  if (!state.clientId) return;
  // Google takes over the page, so remember the place and what was typed.
  const typed = $('item').open && $('contact');
  sessionStorage.place = JSON.stringify({ hash: location.hash, draft: state.draft, posting: !!next && !typed, form: typed ? Object.fromEntries(new FormData(typed)) : null });
  googleReady ||= new Promise((resolve, reject) => {
    document.head.append(Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', onload: resolve, onerror: reject }));
  }).then(() => google.accounts.id.initialize({
    client_id: state.clientId, ux_mode: 'redirect', login_uri: location.origin + '/api/login/google' // a full page: phones often block the pop-up
  }));
  googleReady.then(() => google.accounts.id.renderButton($('google'), { theme: 'filled_blue', size: 'large', text: 'continue_with', shape: 'pill' }))
    .catch(() => { googleReady = null; $('loginNote').textContent = 'Could not reach Google. Check your connection and try again.'; });
}

/* ---------- Which screen (from the address, so links and Back work) ---------- */
let jump = true; // scroll to the new screen after a press, but not after the Back button
async function route() {
  const [, name, raw = ''] = /^#?([^=]*)=?(.*)$/.exec(location.hash);
  let value = '';
  try { value = decodeURIComponent(raw); } catch { /* a broken link: treat as empty */ }
  const move = jump;
  jump = false;
  if (name === 'item') return openItem(value);
  if (name === 'who') return openWho(value);
  if ($('item').open) $('item').close();
  if (name === 'post') {
    history.replaceState(null, '', location.pathname);
    return state.user ? openPost() : showLogin(() => openPost());
  }
  const wants = name === 'mine' || name === 'messages';
  const screen = name === 'guide' || (wants && state.user) ? name : 'browse';
  document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== screen; });
  $('story').hidden = screen !== 'browse';
  if (wants && !state.user) showLogin();
  if (move && screen !== 'browse') scrollTo({ top: 0, behavior: 'instant' });
  else if (move && name === 'browse') $('browse').scrollIntoView();
  else if (move && name === 'home') scrollTo(0, 0);
  try {
    if (screen === 'guide') await showGuide(value);
    if (screen === 'mine') await loadMine();
    if (screen === 'messages') { await loadThreads(); if (state.thread) { await loadChat(); await loadThreads(); await refreshUser(); } }
  } catch (error) { toast(error.message); }
}

/* ---------- Clicks and forms ---------- */
document.addEventListener('click', async e => {
  const a = e.target.closest('a[href^="#"]');
  if (a) {
    // We move between screens ourselves; the browser's own jump would fight with it.
    e.preventDefault();
    jump = true;
    if (a.classList.contains('skip')) { $('browse').scrollIntoView(); $('search').elements.q.focus(); } else if (a.hash === location.hash) route(); else location.hash = a.hash;
    return;
  }
  const button = e.target.closest('button');
  if (!button || button.disabled || (button.form && button.type === 'submit')) return;
  const d = button.dataset;
  button.disabled = true;
  try {
    if ('close' in d) button.closest('dialog').close();
    else if (button.id === 'motion') { localStorage.motion = 'on'; location.reload(); }
    else if (button.id === 'signin') showLogin();
    else if (button.id === 'guest') {
      try { await welcome(await api('/guest', 'POST', {})); } catch (error) { $('loginNote').textContent = error.message; }
    } else if (button.id === 'more') await loadListings(true);
    else if (button.id === 'print') print();
    else if ('draft' in d) { const draft = state.draft; if (state.user) openPost(draft); else showLogin(() => openPost(draft)); }
    else if ('category' in d) {
      state.category = d.category;
      document.querySelectorAll('.chips button').forEach(b => b.setAttribute('aria-pressed', b === button));
      await loadListings();
    } else if (d.sold) {
      await api('/listings/' + d.sold, 'PATCH', { status: d.to });
      await loadMine(); await loadListings();
    } else if (d.edit) openPost((await api('/listings/' + d.edit)).listing);
    else if (d.delete) {
      if (confirm('Delete this post and its messages? This cannot be undone.')) {
        await api('/listings/' + d.delete, 'DELETE');
        await loadMine(); await loadListings();
        toast('Deleted.');
      }
    } else if (d.report) {
      if (!state.user) showLogin();
      else {
        try { await api(`/listings/${d.report}/report`, 'POST', {}); button.replaceWith('Thank you. Reported.'); } catch (error) { button.replaceWith(error.message); }
      }
    } else if (d.thread) await openChat(Number(d.thread));
    else if (d.accept) {
      await api(`/threads/${state.thread}/accept`, 'POST', { message: Number(d.accept) });
      burst();
      await loadChat(); await loadThreads(); await loadListings();
    } else if (d.rate) {
      await api(`/deals/${d.rate}/rate`, 'POST', { stars: Number(d.stars) });
      await loadDeals();
      toast('Thank you.');
    } else if (button.id === 'push') {
      await turnOnPush();
      button.hidden = true;
      toast('We will tell you, even when this page is closed.');
    } else if (d.done) { await finishDeal(Number(d.done)); if (!$('messages').hidden) { await loadChat(); await loadThreads(); } }
    else if (d.slip) openSlip(Number(d.slip));
    else if (button.id === 'signout') { await api('/logout', 'POST', {}); location.hash = ''; location.reload(); }
    else if (button.id === 'remove-account') {
      if (confirm('Delete your account, your posts, your messages and your deals? This cannot be undone.')) {
        await api('/me', 'DELETE');
        location.hash = '';
        location.reload();
      }
    }
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
});

/* Send a form once, showing any problem. */
async function sending(form, work, failed = toast) {
  const button = form.querySelector('button');
  button.disabled = true;
  try { await work(); } catch (error) { failed(error.message); } finally { button.disabled = false; }
}

document.addEventListener('submit', e => {
  const form = e.target, values = () => Object.fromEntries(new FormData(form));
  e.preventDefault();
  if ('ask' in form.dataset) {
    const { mode, q } = values(), next = link('guide', `${mode}/${q.trim()}`);
    jump = true;
    if (next === location.hash) route(); else location.hash = next;
  } else if (form.id === 'postForm') sending(form, async () => {
    const editing = state.editing;
    const { id } = await api(editing ? '/listings/' + editing : '/listings', editing ? 'PUT' : 'POST', { ...values(), photos: shots });
    localStorage.city = form.elements.city.value.trim();
    $('post').close();
    toast(editing ? 'Saved.' : 'Posted. Look who fits.');
    if (!editing) burst();
    await loadListings();
    if (!$('mine').hidden) await loadMine();
    location.hash = 'item=' + id;
  }, message => { $('postError').textContent = message; });
  else if (form.id === 'contact') {
    const send = () => sending(form, async () => {
      const { thread } = await api(`/listings/${form.dataset.id}/messages`, 'POST', values());
      $('item').close();
      await openChat(thread);
      loadListings();
    }, message => { form.querySelector('.warn').textContent = message; });
    if (state.user) send(); else showLogin(send); // the post and what was typed stay open underneath
  } else if (form.id === 'reply') sending(form, async () => {
    await api(`/threads/${state.thread}/messages`, 'POST', values());
    form.reset();
    await loadChat();
  });
  else if (form.id === 'profile') sending(form, async () => {
    state.user = (await api('/me', 'PATCH', values())).user;
    toast('Saved.');
    loadListings();
  });
  else if (form.id === 'search') loadListings();
});

let typing;
$('search').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(loadListings, 250); });
document.querySelectorAll('.ask').forEach(f => f.addEventListener('change', () => modeChanged(f)));
$('postForm').addEventListener('input', e => {
  const f = $('postForm').elements;
  if (e.target.name === 'material') guessed = false; // they chose: stop guessing
  if (e.target.name === 'title' && guessed) f.material.value = Guide.find(f.title.value)[0]?.id || '';
  postChanged();
});
$('postForm').elements.photos.addEventListener('change', async e => {
  $('postButton').disabled = true;
  try {
    shots = await Promise.all([...e.target.files].slice(0, 4).map(shrink));
    $('previews').innerHTML = shots.map(s => `<img src="${s}" alt="">`).join('');
    $('postError').textContent = e.target.files.length > 4 ? 'Only the first 4 photos are used.' : '';
  } catch {
    shots = [];
    $('previews').innerHTML = '';
    $('postError').textContent = 'One of those files is not a photo this browser can open.';
  } finally {
    $('postButton').disabled = false;
  }
});
$('item').addEventListener('close', () => {
  if (!/^#(item|who)=/.test(location.hash)) return;
  // Stay on the screen that is underneath, without moving it.
  const under = document.querySelector('.screen:not([hidden])').id;
  const guide = $('guide').querySelector('.ask').elements;
  history.replaceState(null, '', under === 'browse' ? location.pathname : under === 'guide' ? link('guide', `${guide.mode.value}/${guide.q.value}`) : '#' + under);
});
addEventListener('hashchange', route);

// New messages show up without reloading.
setInterval(() => {
  if (document.hidden || !state.user) return;
  refreshUser();
  if (!$('messages').hidden) loadThreads().then(() => state.thread && loadChat()).catch(() => {});
}, 8000);

(async () => {
  $('chips').innerHTML = [['', 'Everything'], ...Object.entries(LABELS)].map(([key, label]) =>
    `<button class="plain" data-category="${key}" aria-pressed="${!key}">${key ? picture(key) : ''}${label}</button>`).join('');
  $('index').innerHTML = Object.entries(LABELS).map(([key, label]) => `<div class="topics"><h3>${picture(key)}${label}</h3><div>${Guide.ENTRIES.filter(e => e.category === key).map(e =>
    `<a href="${link('guide', 'have/' + e.name)}">${esc(e.name)}</a>`).join('')}</div></div>`).join('');
  $('cities').innerHTML = Cities.CITIES.map(c => `<option value="${c.name}">`).join('');
  const f = $('postForm').elements;
  f.material.add(new Option('Something else', ''));
  for (const e of [...Guide.ENTRIES].sort((a, b) => a.name.localeCompare(b.name))) f.material.add(new Option(e.name, e.id));
  for (const [key, label] of Object.entries(LABELS)) f.category.add(new Option(label, key));
  try {
    const config = await api('/config');
    state.clientId = config.googleClientId;
    $('demo').hidden = config.permanent;
  } catch { /* browsing still works */ }
  await refreshUser();
  const params = new URLSearchParams(location.search), failed = params.get('signin') === 'failed';
  let place = null;
  try { place = JSON.parse(sessionStorage.place || 'null'); } catch { /* nothing remembered */ }
  delete sessionStorage.place;
  const back = place && (state.user || failed); // returning from Google
  if (back || failed) history.replaceState(null, '', location.pathname + (place?.hash || ''));
  await Promise.all([loadListings(), route()]);
  if (failed) { toast('Google sign-in did not finish. Please try again.'); return; }
  if (!back) return;
  toast(`Hello ${state.user.name}.`);
  if (place.posting) openPost(place.draft || undefined);
  else if (place.form && $('contact')) for (const name of ['body', 'offer']) $('contact').elements[name].value = place.form[name];
})();
