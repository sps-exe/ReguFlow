/* Decides who fits whom. Distance and truck cost come from the team's matching core in src/. */
const { haversineDistance, calculateLogistics } = require('../src/services/geolocation.js');
const guide = require('../public/guide.js');
const cities = require('../public/cities.js');

const STOP = new Set(['for', 'and', 'the', 'need', 'want', 'used', 'new', 'looking', 'with', 'sale', 'old', 'from', 'any', 'good', 'scrap', 'waste', 'small', 'large', 'machine', 'month', 'every']);
const words = title => new Set(guide.norm(title).trim().split(' ').filter(w => w.length > 2 && !STOP.has(w)));
const TONNES = { tonne: 1, kg: 0.001 };

function distance(cityA, cityB) {
  const a = cities.find(cityA), b = cities.find(cityB);
  if (a && b) return Math.round(haversineDistance(a.lat, a.lng, b.lat, b.lng));
  return cityA.trim().toLowerCase() === cityB.trim().toLowerCase() ? 0 : null;
}

/** Why the goods fit: [points out of 60, sentence], or null when they do not. */
function goods(have, want) {
  // A buyer may name several things in one title: "rice husk or sawdust".
  if (have.material && (have.material === want.material || guide.find(want.title).some(e => e.id === have.material))) {
    // "Workshop machine" covers lathes and presses alike, so there the title must agree too.
    const broad = ['machines', 'parts', 'kitchen', 'electronics'].includes(have.category);
    const shared = [...words(have.title)].some(w => words(want.title).has(w));
    if (!broad || shared) return [60, 'The same thing'];
    return null;
  }
  const entry = guide.byId(have.material);
  const instead = entry && guide.standsInFor(entry, want.title);
  if (instead) return [45, `Can do the job of ${instead}`];
  if (have.category === want.category && [...words(have.title)].some(w => words(want.title).has(w))) return [40, 'Looks like the same thing'];
  return null;
}

/** Compares a post with one of the opposite kind. Returns null when they do not fit. */
function match(post, other) {
  if (post.kind === other.kind) return null;
  const [have, want] = post.kind === 'SELL' ? [post, other] : [other, post];
  const fits = goods(have, want);
  if (!fits) return null;
  const km = distance(have.city, want.city);
  const near = km === null ? 5 : 25 * Math.exp(-km / 300);
  const sameUnit = have.unit === want.unit;
  const amount = sameUnit ? 15 * Math.min(1, have.quantity / want.quantity) : 5;
  const reasons = [fits[1]];
  if (km !== null) reasons.push(km ? `about ${km} km away` : 'same city');
  if (sameUnit) reasons.push(have.quantity >= want.quantity ? 'enough for all they need' : `covers ${Math.max(1, Math.round(have.quantity / want.quantity * 100))}% of what they need`);

  // Is the trip worth it? Only for goods sold by weight, with a price and a known distance.
  let trip = null;
  const price = want.price ?? have.price;
  if (sameUnit && TONNES[have.unit] && km !== null && price) {
    const quantity = Math.min(have.quantity, want.quantity);
    const truck = Math.round(calculateLogistics(km, quantity * TONNES[have.unit]).estimatedCostINR);
    const value = quantity * price;
    trip = { quantity, unit: have.unit, truck, value, worth: truck < value * 0.5 ? 'yes' : truck < value ? 'tight' : 'no' };
  }
  const tooFar = trip?.worth === 'no' ? 25 : 0; // the truck costs more than the goods
  const often = want.every && want.every !== 'ONCE', steady = often && have.every && have.every !== 'ONCE';
  if (often) reasons.push(steady ? 'a steady supply' : 'one time only');
  return { score: Math.min(100, Math.round(fits[0] + near + amount - tooFar + (steady ? 5 : 0))), reasons, km, trip };
}

const bestMatches = (post, others, limit) => others.map(o => ({ post: o, ...match(post, o) })).filter(m => m.score)
  .sort((a, b) => b.score - a.score).slice(0, limit);

module.exports = { match, bestMatches, distance };
