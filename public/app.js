const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = n => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 });
const state = { listings: [], deals: [], match: null };

async function api(path, method = 'GET', body) {
  const res = await fetch('/api' + path, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'The server did not answer. Try again.');
  return data;
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4000);
}

/* ---------- The scroll story ---------- */
const story = $('story'), captions = [...document.querySelectorAll('.caption > div')];
const still = matchMedia('(prefers-reduced-motion: reduce)');
function drawStory() {
  const room = story.offsetHeight - innerHeight;
  const p = still.matches ? 1 : Math.min(1, Math.max(0, -story.getBoundingClientRect().top / room));
  const step = Math.min(3, Math.floor(p * 4));
  captions.forEach((c, i) => c.classList.toggle('on', i === step));
  const drive = Math.min(1, Math.max(0, (p - 0.3) / 0.45));
  $('truck').setAttribute('transform', `translate(${250 + drive * 350} 0)`);
  $('load').setAttribute('opacity', p > 0.2 && p < 0.76 ? 1 : 0);
  $('pile').style.transform = `scale(${p > 0.2 ? 0.35 : 1})`;
  $('new').style.transform = `scaleY(${p > 0.75 ? 1 : 0})`;
  $('smoke').setAttribute('opacity', 1 - p * 0.8);
  $('win').setAttribute('opacity', p > 0.75 ? 1 : 0);
}
addEventListener('scroll', drawStory, { passive: true });
addEventListener('resize', drawStory);
drawStory();

/* ---------- Screens ---------- */
function show(screen) {
  document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== screen; });
  document.querySelectorAll('[role="tab"]').forEach(t => t.setAttribute('aria-selected', t.dataset.screen === screen));
}

function renderListings() {
  const type = $('type').value, category = $('category').value, words = $('search').value.trim().toLowerCase();
  const list = state.listings.filter(l => (!type || l.type === type) && (!category || l.category === category)
    && `${l.title} ${l.material} ${l.category} ${l.company?.name}`.toLowerCase().includes(words));
  $('listings').innerHTML = list.map(l => `
    <article class="card ${l.type === 'SUPPLY' ? 'SUPPLY' : 'DEMAND'}">
      <header>${l.type === 'SUPPLY' ? 'Has material' : 'Needs material'}</header>
      <div class="inside">
        <h3>${esc(l.title)}</h3>
        <p>${esc(l.company?.name)}, ${esc(l.location?.city)}</p>
        <p class="big">${num(l.quantity)} t</p>
        <p>₹${num(l.pricePerTon)} a tonne</p>
        <button data-match="${esc(l._id)}">${l.type === 'SUPPLY' ? 'Find buyers' : 'Find sellers'}</button>
      </div>
    </article>`).join('') || '<p class="empty">Nothing here. Change the filters or add yours.</p>';
}

const stages = ['INITIATED', 'IN_NEGOTIATION', 'LOGISTICS_DISPATCHED', 'DELIVERED_VERIFIED'];
const stageNames = ['Asked', 'Price agreed', 'Truck on the way', 'Delivered'];
const nextButton = ['Agree the price', 'Send the truck', 'It arrived'];
const truckIcon = '<svg viewBox="0 0 64 34" aria-hidden="true"><path d="M2 4h38v22H2z" fill="#c2441f"/><path d="M42 10h12l8 9v7H42z" fill="#ffc531"/><g fill="#16324f"><circle cx="13" cy="27" r="6"/><circle cx="50" cy="27" r="6"/></g></svg>';

function renderDeals() {
  $('dealList').innerHTML = state.deals.map(d => {
    const at = stages.indexOf(d.status);
    return `
    <article class="deal">
      <h3>${esc(d.material)}: ${num(d.quantity)} t at ₹${num(d.pricePerTon)} a tonne</h3>
      <p>From <b>${esc(d.supplierCompany?.name)}</b> to <b>${esc(d.buyerCompany?.name)}</b>${d.logistics?.distanceKm ? `, ${num(d.logistics.distanceKm)} km` : ''}</p>
      ${at < 0 ? '<p><b>Cancelled</b></p>' : `
      <div class="road" data-deal="${esc(d._id)}" style="--at:${at / 3}">${truckIcon}</div>
      <ol class="steps">${stageNames.map((name, i) => `<li class="${i <= at ? 'done' : ''}">${name}</li>`).join('')}</ol>
      <div class="actions">${at < 3
        ? `<button data-next="${esc(d._id)}">${nextButton[at]}</button><button class="plain" data-cancel="${esc(d._id)}">Cancel deal</button>`
        : `<button data-summary="${esc(d._id)}">See the summary</button>`}</div>`}
    </article>`;
  }).join('') || '<p class="empty">No deals yet. Find a partner first.</p>';
}

async function renderSaved() {
  const [impact, factors] = await Promise.all([api('/impact/aggregate'), api('/impact/benchmark-factors')]);
  $('numbers').innerHTML = [
    [num(impact.totalWasteDivertedTons) + ' t', 'of leftovers used again'],
    [num(impact.netCo2AvoidedTons) + ' t', 'of CO₂ not released'],
    [num(impact.waterSavedLitres) + ' L', 'of water saved'],
    ['₹' + num(impact.economicSavingsInr / 100000) + ' lakh', 'saved against buying new']
  ].map(([big, small]) => `<div><strong>${big}</strong>${small}</div>`).join('');
  const most = Math.max(1, ...impact.materialBreakdown.map(m => m.tons));
  $('bars').innerHTML = impact.materialBreakdown.map(m =>
    `<div class="bar"><span>${esc(m.category)}</span><i style="--w:${m.tons / most * 100}%"></i><b>${num(m.tons)} t</b></div>`).join('');
  $('factors').innerHTML = Object.values(factors.benchmarkEmissionFactors).map(f =>
    `<tr><td>${esc(f.category)}</td><td>${esc(f.virginMaterialReplaced)}</td><td>${num(f.co2eAvoidedPerTon)} kg</td><td>${num(f.waterSavedLitersPerTon)} L</td></tr>`).join('');
}

async function load() {
  try {
    const [listings, deals] = await Promise.all([api('/listings'), api('/deals')]);
    state.listings = listings.listings;
    state.deals = deals.deals;
    renderListings();
    renderDeals();
    await renderSaved();
  } catch (error) {
    $('listings').innerHTML = `<p class="empty">Could not load. ${esc(error.message)} Reload the page.</p>`;
  }
}

/* ---------- Matching and deals ---------- */
async function openMatches(id) {
  $('matchList').innerHTML = '<p>Looking…</p>';
  $('matches').showModal();
  const { targetListing: target, matches } = state.match = await api('/match/' + encodeURIComponent(id));
  $('matchTitle').textContent = `Best partners for ${num(target.quantity)} t of ${target.material}`;
  $('matchList').innerHTML = matches.map((m, i) => {
    const started = state.deals.some(d => d.status !== 'CANCELLED' && d.status !== 'DELIVERED_VERIFIED'
      && [d.sourceListing, d.matchedListing].includes(target._id) && [d.sourceListing, d.matchedListing].includes(m.listingId));
    const parts = [['Same material', m.factors.materialCompatibility], ['Close by', m.factors.distanceScore], ['Right amount', m.factors.volumeScore]];
    return `
    <div class="match">
      <h3>${m.matchScore}% fit: ${esc(m.company.name)}</h3>
      <p>${m.company.distanceKm == null ? 'Distance unknown' : num(m.company.distanceKm) + ' km away'}. ${num(m.quantity)} t at ₹${num(m.pricePerTon)}. Avoids about ${num(m.potentialCo2SavingsKg / 1000)} t of CO₂.</p>
      ${parts.map(([name, v]) => `<div class="bar"><span>${name}</span><i style="--w:${v}%"></i><span>${v}%</span></div>`).join('')}
      <button data-deal-with="${i}" ${started ? 'disabled' : ''}>${started ? 'Deal already started' : 'Start a deal'}</button>
    </div>`;
  }).join('') || '<p class="empty">Nobody fits yet: no one within reach has or wants this material.</p>';
}

async function startDeal(i) {
  const { targetListing: target, matches } = state.match, match = matches[i];
  const [supply, demand] = target.type === 'SUPPLY' ? [target, match] : [match, target];
  await api('/deals', 'POST', {
    targetListingId: target._id, matchedListingId: match.listingId,
    supplierCompanyId: supply.company._id, buyerCompanyId: demand.company._id,
    material: target.material, materialCategory: target.category,
    quantity: Math.min(target.quantity, match.quantity), pricePerTon: supply.pricePerTon,
    logistics: { distanceKm: match.company.distanceKm }
  });
  $('matches').close();
  await load();
  show('deals');
  toast('Deal started. Next, agree the price.');
}

async function moveDeal(id) {
  const deal = state.deals.find(d => d._id === id), at = stages.indexOf(deal.status);
  const path = '/deals/' + encodeURIComponent(id);
  if (at === 0) await api(path + '/simulate-escrow', 'POST', {});
  else await api(path + '/status', 'PATCH', { status: stages[at + 1] });
  await load();
  // Draw the truck where it was, then let it drive to the new place.
  const road = document.querySelector(`[data-deal="${CSS.escape(id)}"]`);
  road.style.setProperty('--at', at / 3);
  road.offsetWidth;
  road.style.setProperty('--at', (at + 1) / 3);
  toast(['Price agreed. Money is held safely (pretend).', 'The truck has left.', 'Delivered! The savings are counted.'][at]);
}

async function openSummary(id) {
  const { certificate: c } = await api('/impact/certificate/' + encodeURIComponent(id));
  const env = c.environmentalAuditBreakdown;
  $('summaryBody').innerHTML = `
    <p class="stamp">Sample only. Not an official document</p>
    <h2 id="summaryTitle">Transfer summary ${esc(c.dealCode)}</h2>
    <p><b>${num(c.exchangeSummary.verifiedTonnage)} t of ${esc(c.exchangeSummary.material)}</b> went from ${esc(c.parties.supplier.name)} to ${esc(c.parties.buyer.name)}, used instead of ${esc(c.exchangeSummary.virginMaterialDisplaced)}.</p>
    <p>About ${num(env.netCo2eAvoidedTons)} t of CO₂ and ${num(env.waterConservedLitres)} L of water saved. Made from demo data by a student project.</p>
    <p style="overflow-wrap:anywhere"><small>Record fingerprint: ${esc(c.digitalVerificationProof.digitalCertificateHash)}</small></p>
    <button id="print">Print</button>`;
  $('summary').showModal();
}

/* ---------- Clicks and forms ---------- */
document.addEventListener('click', async e => {
  const button = e.target.closest('button');
  if (!button || button.disabled || (button.form && button.type === 'submit')) return;
  const d = button.dataset;
  button.disabled = true;
  try {
    if (d.screen) show(d.screen);
    else if ('close' in d) button.closest('dialog').close();
    else if (d.match) await openMatches(d.match);
    else if (d.dealWith) await startDeal(Number(d.dealWith));
    else if (d.next) await moveDeal(d.next);
    else if (d.cancel) { await api(`/deals/${encodeURIComponent(d.cancel)}/status`, 'PATCH', { status: 'CANCELLED' }); await load(); toast('Deal cancelled.'); }
    else if (d.summary) await openSummary(d.summary);
    else if (button.id === 'print') print();
    else if (button.id === 'add') $('new-listing').showModal();
    else if (button.id === 'reset') { await api('/seed', 'POST'); await load(); toast('The demo is back to the start.'); }
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
});

['type', 'category', 'search'].forEach(id => $(id).addEventListener('input', renderListings));

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, send = form.querySelector('button');
  send.disabled = true;
  try {
    await api('/listings', 'POST', { ...Object.fromEntries(new FormData(form)), frequency: 'ONE_TIME' });
    form.reset();
    $('new-listing').close();
    await load();
    toast('Added. Press the button on your card to find a partner.');
  } catch (error) {
    alert(error.message); // the open dialog covers the toast
  } finally {
    send.disabled = false;
  }
});

(async () => {
  for (const c of ['Industrial Slag', 'Fly Ash', 'Polymers/Scrap', 'Chemical Byproduct']) {
    $('category').add(new Option(c, c));
    $('form').elements.category.add(new Option(c, c));
  }
  try {
    const { companies } = await api('/companies');
    for (const c of companies) $('form').elements.company.add(new Option(c.name, c._id));
  } catch (error) {
    toast(error.message);
  }
  await load();
})();
