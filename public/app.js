const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rupees = n => n === null ? 'Ask for price' : '₹' + Number(n).toLocaleString('en-IN');
const state = { user: null, category: '', page: 0, clientId: '', thread: null, editing: null };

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

/* ---------- Cards ---------- */
function card(l, i, mine) {
  const sold = l.status === 'SOLD';
  return `<article class="card ${l.kind}${sold ? ' sold' : ''}" style="--i:${i % 8}">
    <a href="#item=${l.id}">
      <div class="shot">${l.photo ? `<img src="/api/photos/${l.photo}" alt="" loading="lazy">` : picture(l.category)}
        <span class="tag">${sold ? 'Sold' : l.kind === 'SELL' ? 'For sale' : 'Wanted'}</span></div>
      <div class="inside">
        <p class="price">${l.kind === 'WANT' && l.price !== null ? 'Pays ' : ''}${rupees(l.price)}${l.price !== null && l.unit !== 'piece' ? ` <small>a ${esc(l.unit)}</small>` : ''}</p>
        <h3>${esc(l.title)}</h3>
        <p>${esc(l.city)}${l.quantity > 1 ? `, ${l.quantity} ${esc(l.unit)}${l.unit === 'piece' ? 's' : ''}` : ''}</p>
      </div>
    </a>
    ${mine ? `<div class="actions">
      <button data-sold="${l.id}" data-to="${sold ? 'OPEN' : 'SOLD'}">${sold ? 'Put back' : 'Mark sold'}</button>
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
  const mineNow = ++asked;
  try {
    const { listings, more: hasMore } = await api('/listings?' + query);
    if (mineNow !== asked) return; // a newer search is on its way
    const html = listings.map((l, i) => card(l, i)).join('');
    if (more) $('listings').insertAdjacentHTML('beforeend', html);
    else $('listings').innerHTML = html || '<p class="empty">Nothing here yet. Change the search, or post that you are looking for it.</p>';
    $('more').hidden = !hasMore;
    reveal($('listings'));
  } catch (error) {
    $('listings').innerHTML = `<p class="empty">Could not load. ${esc(error.message)}</p>`;
  }
}

async function loadMine() {
  const { listings } = await api('/listings?mine=1');
  $('myListings').innerHTML = listings.map((l, i) => card(l, i, true)).join('') || '<p class="empty">You have not posted anything yet. Press + Sell.</p>';
  reveal($('myListings'));
}

/* ---------- One post ---------- */
async function openItem(id) {
  $('itemBody').innerHTML = '<p>Loading…</p>';
  if (!$('item').open) $('item').showModal();
  try {
    const { listing: l, photos, matches } = await api('/listings/' + encodeURIComponent(id));
    const own = state.user?.id === l.user_id;
    const ask = l.kind === 'SELL' ? 'Is this still available?' : 'I have what you are looking for.';
    $('itemBody').innerHTML = `
      <div class="gallery">${photos.map(p => `<img src="/api/photos/${p}" alt="Photo of ${esc(l.title)}">`).join('') || picture(l.category)}</div>
      <p class="price">${l.kind === 'WANT' && l.price !== null ? 'Pays ' : ''}${rupees(l.price)}${l.price !== null && l.unit !== 'piece' ? ` <small>a ${esc(l.unit)}</small>` : ''}</p>
      <h2 id="itemTitle">${esc(l.title)}</h2>
      <p class="facts">${[l.kind === 'SELL' ? 'For sale' : 'Wanted', LABELS[l.category], l.condition, `${l.quantity} ${l.unit}`, l.city].filter(Boolean).map(f => `<span>${esc(f)}</span>`).join('')}</p>
      <p class="words">${esc(l.description)}</p>
      <p>Posted by <b>${esc(l.seller || 'ReguFlow (example)')}</b></p>
      ${!l.user_id ? '<p class="warn">This is an example post to show how ReguFlow works.</p>'
        : own ? '<p><b>This is your post.</b> You will see messages under Messages.</p>'
        : l.status === 'SOLD' ? '<p class="warn">Already sold.</p>'
        : `<form id="contact" data-id="${l.id}">
            <label>Message<input name="body" maxlength="1000" value="${ask}"></label>
            <label>Your offer in ₹ (optional)<input name="offer" type="number" min="1"></label>
            <p class="warn" role="alert"></p>
            <button>Send</button>
          </form>`}
      ${matches.length ? `<h3>${l.kind === 'SELL' ? 'People looking for this' : 'Posts that may have it'}</h3>
        <div class="matches">${matches.map((m, i) => `<a href="#item=${m.id}" style="--i:${i}">${picture(m.category)}<span><b>${esc(m.title)}</b><br>${rupees(m.price)}, ${esc(m.city)}</span></a>`).join('')}</div>` : ''}`;
    $('item').scrollTop = 0;
  } catch (error) {
    $('itemBody').innerHTML = `<p class="empty">${esc(error.message)}</p>`;
  }
}

/* ---------- Selling ---------- */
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

let shots = [];
function kindChanged() {
  const want = $('postForm').elements.kind.value === 'WANT';
  document.querySelector('.sell-only').hidden = want;
  $('priceLabel').textContent = want ? 'You can pay ₹' : 'Price in ₹';
}
function openPost(listing) {
  const form = $('postForm');
  state.editing = listing?.id || null;
  form.reset();
  shots = [];
  $('previews').innerHTML = $('postError').textContent = '';
  if (listing) for (const name of ['kind', 'title', 'category', 'condition', 'price', 'quantity', 'unit', 'city', 'description']) {
    form.elements[name].value = listing[name] ?? (name === 'condition' ? 'Used' : '');
  }
  $('postTitle').textContent = listing ? 'Edit your post' : 'Post something';
  $('postButton').textContent = listing ? 'Save' : 'Post it';
  kindChanged();
  $('post').showModal();
}

/* ---------- Messages ---------- */
async function loadThreads() {
  const { threads } = await api('/threads');
  $('threads').innerHTML = threads.map(t => `<button class="thread${t.id === state.thread ? ' on' : ''}" data-thread="${t.id}">
    <b>${esc(t.other)}</b>${t.unread ? `<i>${t.unread}</i>` : ''}<span>${esc(t.title)}</span></button>`).join('')
    || '<p class="empty">No messages yet. Open a post and say hello.</p>';
  if (state.thread && !threads.some(t => t.id === state.thread)) { // its post was deleted
    state.thread = null;
    $('chat').hidden = true;
  }
}

let drawn = '';
async function loadChat() {
  const id = state.thread;
  const { thread, messages } = await api('/threads/' + id);
  if (id !== state.thread) return;
  $('chat').hidden = false;
  $('chatTitle').innerHTML = `${esc(thread.other)} about <a href="#item=${thread.listing}">${esc(thread.title)}</a>`;
  const key = `${id}:${messages.at(-1)?.id}`;
  if (key === drawn) return;
  drawn = key;
  $('bubbles').innerHTML = messages.map(m => `<p class="${m.mine ? 'mine' : ''}">${m.offer ? `<b>Offer: ${rupees(m.offer)}</b>` : ''}${esc(m.body)}
    <small>${new Date(m.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></p>`).join('');
  $('bubbles').scrollTop = $('bubbles').scrollHeight;
}

/* ---------- Signing in ---------- */
function setUser(user, unread = 0) {
  state.user = user;
  document.querySelectorAll('.private').forEach(a => { a.hidden = !user; });
  $('signin').hidden = !!user;
  $('unread').hidden = !unread;
  $('unread').textContent = unread;
}

async function refreshUser() {
  try {
    const { user, unread } = await api('/me');
    setUser(user, unread);
  } catch (error) {
    if (error.status === 401) setUser(null);
  }
}

let googleReady;
function showLogin() {
  $('login').showModal();
  if (!state.clientId) {
    $('loginNote').textContent = 'Sign-in is being set up. You can browse everything meanwhile.';
    return;
  }
  googleReady ||= new Promise((resolve, reject) => {
    const script = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', onload: resolve, onerror: reject });
    document.head.append(script);
  }).then(() => google.accounts.id.initialize({
    client_id: state.clientId,
    callback: async ({ credential }) => {
      try {
        const { user } = await api('/login', 'POST', { credential });
        setUser(user);
        $('login').close();
        await refreshUser();
        toast(`Hello ${user.name}. You are signed in.`);
        route();
      } catch (error) { $('loginNote').textContent = error.message; } // a toast would hide behind the dialog
    }
  }));
  googleReady.then(() => google.accounts.id.renderButton($('google'), { theme: 'filled_blue', size: 'large', text: 'continue_with', shape: 'pill' }))
    .catch(() => { googleReady = null; $('loginNote').textContent = 'Could not reach Google. Check your connection and try again.'; });
}

/* ---------- Which screen (from the address, so links and Back work) ---------- */
let last = '';
async function route() {
  const [name, id] = location.hash.slice(1).split('=');
  const fromItem = last === 'item'; // coming back from a post must not move the list
  last = name;
  if (name === 'item') return openItem(id);
  if ($('item').open) $('item').close();
  if (name === 'sell') {
    history.replaceState(null, '', '#browse');
    return state.user ? openPost() : showLogin();
  }
  const wants = name === 'mine' || name === 'messages';
  const screen = wants && state.user ? name : 'browse';
  document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== screen; });
  $('story').hidden = screen !== 'browse';
  if (wants && !state.user) showLogin();
  if (screen !== 'browse') scrollTo(0, 0);
  else if (name === 'browse' && !fromItem) $('browse').scrollIntoView();
  try {
    if (screen === 'mine') await loadMine();
    if (screen === 'messages') { await loadThreads(); if (state.thread) await loadChat(); }
  } catch (error) { toast(error.message); }
}

/* ---------- Clicks and forms ---------- */
document.addEventListener('click', async e => {
  const link = e.target.closest('a[href^="#"]');
  if (link && link.hash === location.hash) { e.preventDefault(); route(); return; } // pressing the same link again still works
  const button = e.target.closest('button');
  if (!button || button.disabled || (button.form && button.type === 'submit')) return;
  const d = button.dataset;
  button.disabled = true;
  try {
    if ('close' in d) button.closest('dialog').close();
    else if (button.id === 'motion') { localStorage.motion = 'on'; location.reload(); }
    else if (button.id === 'signin') showLogin();
    else if (button.id === 'more') await loadListings(true);
    else if ('category' in d) {
      state.category = d.category;
      document.querySelectorAll('.chips button').forEach(b => b.setAttribute('aria-pressed', b === button));
      await loadListings();
    } else if (d.sold) {
      await api('/listings/' + d.sold, 'PATCH', { status: d.to });
      if (d.to === 'SOLD') { burst(); toast('Sold. Nicely done.'); }
      await loadMine(); await loadListings();
    } else if (d.edit) openPost((await api('/listings/' + d.edit)).listing);
    else if (d.delete) {
      if (confirm('Delete this post and its messages? This cannot be undone.')) {
        await api('/listings/' + d.delete, 'DELETE');
        await loadMine(); await loadListings();
        toast('Deleted.');
      }
    } else if (d.thread) { state.thread = Number(d.thread); await loadChat(); await loadThreads(); await refreshUser(); }
    else if (button.id === 'signout') { await api('/logout', 'POST', {}); location.hash = ''; location.reload(); }
    else if (button.id === 'remove-account') {
      if (confirm('Delete your account, your posts and your messages? This cannot be undone.')) {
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
  const form = e.target;
  e.preventDefault();
  if (form.id === 'postForm') sending(form, async () => {
    const body = Object.fromEntries(new FormData(form));
    body.photos = shots;
    const { id } = await api(state.editing ? '/listings/' + state.editing : '/listings', state.editing ? 'PUT' : 'POST', body);
    $('post').close();
    toast(state.editing ? 'Saved.' : 'Posted. Here it is.');
    if (!state.editing) burst();
    await loadListings();
    if (!$('mine').hidden) await loadMine();
    location.hash = 'item=' + id;
  }, message => { $('postError').textContent = message; });
  else if (form.id === 'contact') {
    if (!state.user) return showLogin(); // the post stays open underneath
    sending(form, async () => {
      const { thread } = await api(`/listings/${form.dataset.id}/messages`, 'POST', Object.fromEntries(new FormData(form)));
      state.thread = thread;
      location.hash = 'messages';
      toast('Sent.');
    }, message => { form.querySelector('.warn').textContent = message; });
  } else if (form.id === 'reply') sending(form, async () => {
    await api(`/threads/${state.thread}/messages`, 'POST', Object.fromEntries(new FormData(form)));
    form.reset();
    await loadChat();
  });
  else if (form.id === 'search') loadListings();
});

let typing;
$('search').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(loadListings, 250); });
$('postForm').addEventListener('change', async e => {
  if (e.target.name === 'kind') kindChanged();
  if (e.target.name !== 'photos') return;
  $('postButton').disabled = true;
  try {
    shots = await Promise.all([...e.target.files].slice(0, 4).map(shrink));
    $('previews').innerHTML = shots.map(s => `<img src="${s}" alt="">`).join('');
    $('postError').textContent = e.target.files.length > 4 ? 'Only the first 4 photos are used.' : '';
  } catch {
    shots = [];
    $('postError').textContent = 'One of those files is not a photo this browser can open.';
  } finally {
    $('postButton').disabled = false;
  }
});
$('item').addEventListener('close', () => {
  if (!location.hash.startsWith('#item=')) return;
  history.replaceState(null, '', location.pathname);
  last = '';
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
  for (const [key, label] of Object.entries(LABELS)) $('postForm').elements.category.add(new Option(label, key));
  try { state.clientId = (await api('/config')).googleClientId; } catch { /* browsing still works */ }
  await refreshUser();
  await Promise.all([loadListings(), route()]);
})();
