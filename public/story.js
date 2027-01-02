/* The story at the top of the page. Scroll position alone decides what happens. */
(() => {
  const el = id => document.getElementById(id);
  const story = el('story'), stage = story.querySelector('.stage'), scene = el('scene');
  const captions = [...document.querySelectorAll('.caption > div')];
  const still = () => document.documentElement.classList.contains('calm');
  const clamp = v => Math.min(1, Math.max(0, v));
  const part = (p, from, to) => clamp((p - from) / (to - from));
  const ease = t => t * t * (3 - 2 * t);
  const many = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join('');
  const ROAD = 2400; // length of the trip in drawing units

  /* ---------- Scenery, made once ---------- */
  const windows = (x, y, cols, rows, fill) => many(cols * rows, i => `<rect x="${x + (i % cols) * 22}" y="${y + Math.floor(i / cols) * 26}" width="11" height="14" rx="2" fill="${(i * 7) % 5 ? fill : '#ffe9a0'}"/>`);
  el('clouds').innerHTML = many(14, i => `<g transform="translate(${-900 + i * 270} ${30 + (i * 53) % 100})"><path class="cloud" style="animation-delay:-${i * 3}s" d="M0 30a22 22 0 0 1 30-20a30 30 0 0 1 52 4a20 20 0 0 1 8 38H12A14 14 0 0 1 0 30z" fill="#fff" opacity=".9"/></g>`);
  // Far off: factories and a city in a pale blue haze.
  el('far').innerHTML = many(9, i => {
    const x = -1200 + i * 420;
    return `<g transform="translate(${x} 430)" fill="#a9c9e0"><path d="M0 0v-90l45 28v-28l45 28v-28l45 28V0z"/><path d="M150 0v-170h16V0zM176 0v-140h14V0z"/><path d="M205 0v-120h46V0zM258 0v-185h40V0zM305 0v-100h58V0z"/><path d="M370 0q6-44 22-52t22 0l6 52z"/></g>`;
  });
  el('mid').innerHTML =
    many(10, i => {
      const h = 90 + (i * 37) % 70, colour = ['#6f9bbd', '#86aeca', '#5f8aae'][i % 3];
      return `<g transform="translate(${-900 + i * 340} 430)"><rect y="${-h}" width="104" height="${h}" rx="4" fill="${colour}"/><rect x="-5" y="${-h - 8}" width="114" height="10" rx="3" fill="#4a718f"/>${windows(12, -h + 14, 4, Math.floor((h - 30) / 26), '#dcecf7')}</g>`;
    })
    + many(30, i => `<g transform="translate(${-980 + i * 128 + (i % 3) * 26} 430) scale(${0.75 + (i % 4) * 0.13})"><path d="M-4 0v-24h8v24z" fill="#7a4f33"/><g class="sway"><circle cy="-42" r="22" fill="#2f8f5b"/><circle cx="-12" cy="-32" r="15" fill="#1d7047"/><circle cx="12" cy="-34" r="14" fill="#3aa56c"/></g></g>`)
    + many(5, i => `<path class="bird" style="animation-delay:-${i * 0.3}s" d="M${120 + i * 330} ${120 + (i % 3) * 30}q10-10 20 0q10-10 20 0" fill="none" stroke="#16324f" stroke-width="3" stroke-linecap="round"/>`);

  // The new homes at the end of the road, and street lamps along the way.
  const home = (x, body, roof, extra) => `<g transform="translate(${ROAD + x} 430)" stroke="#16324f" stroke-width="3" stroke-linejoin="round"><path d="M-56 0v-92h112V0z" fill="${body}"/>${roof}${extra}</g>`;
  const panes = '<path d="M-40-74h28v28h-28zM12-74h28v28H12z" fill="#ffe9a0"/><path d="M-12 0v-34h24V0z" fill="#8a5a3b"/>';
  el('places').innerHTML =
    many(9, i => `<g transform="translate(${-500 + i * 310} 430)"><path d="M-3 0v-112q0-14 18-14h10" fill="none" stroke="#31465c" stroke-width="6" stroke-linecap="round"/><circle cx="28" cy="-122" r="7" fill="#ffe9a0"/></g>`)
    + home(-228, '#8fb3c9', '<path d="M-60-92v-34l40 22v-22l40 22v-22l40 34z" fill="#31465c"/>', panes)
    + home(-96, '#fff3dc', '<path d="M-66-92L0-140l66 48z" fill="#c2441f"/>', panes)
    + home(36, '#f4b183', '<path d="M-60-92h120v-14H-60z" fill="#1a63a8"/>', panes)
    + home(168, '#cfe6d2', '<path d="M-62-92l8-24H54l8 24z" fill="#1d7047"/>', panes);

  /* ---------- The truck's wheels and its cargo ---------- */
  const WHEELS = [-220, -144, 104, 198];
  el('wheels').innerHTML = WHEELS.map(x => `<g class="wheel"><circle cx="${x}" cy="452" r="28" fill="#131c27"/><circle cx="${x}" cy="452" r="22" fill="none" stroke="#3a4a5e" stroke-width="3"/><circle cx="${x}" cy="452" r="14" fill="url(#chrome)"/>${many(6, i => `<circle cx="${x + 8.5 * Math.cos(i * Math.PI / 3)}" cy="${452 + 8.5 * Math.sin(i * Math.PI / 3)}" r="2.4" fill="#31465c"/>`)}<circle cx="${x}" cy="452" r="3.5" fill="#31465c"/></g>`).join('');
  const wheels = [...el('wheels').children];

  // Each thing waits in the air, drops onto the truck, rides, then rises above its new home.
  const CARGO = [
    { art: 'minerals', name: 'slag', use: 'For cement', wait: -222, deck: -226, home: -228 },
    { art: 'machines', name: 'old lathe', use: 'For training', wait: -92, deck: -138, home: -96 },
    { art: 'paper', name: 'cloth cuttings', use: 'For rags', wait: 38, deck: -50, home: 36 },
    { art: 'kitchen', name: 'oven', use: 'For a bakery', wait: 160, deck: 28, home: 168 }
  ];
  const tag = (kind, label, colour) => `<g class="${kind}" transform="translate(0 -124)"><g><rect x="-64" y="-20" width="128" height="34" rx="17" fill="${colour}" stroke="#16324f" stroke-width="3"/><text y="4" text-anchor="middle" font-size="18" fill="#fff">${label}</text></g></g>`;
  el('cargo').innerHTML = CARGO.map((c, i) => `<g><g class="hover" style="animation-delay:-${i * 0.5}s"><g class="jiggle">${THINGS[c.art]}</g>${tag('sale', 'Waste?', '#c2441f')}${tag('sold', c.use, '#1d7047')}</g></g>`).join('');
  const things = [...el('cargo').children];

  let done = false;
  function draw(p) {
    const drive = ease(part(p, 0.34, 0.7));
    const truck = drive * ROAD;
    const camera = truck - 20;
    const moved = truck + ease(part(p, 0.9, 1)) * 900; // once empty, the truck drives off
    el('world').setAttribute('transform', `translate(${-camera} 0)`);
    el('far').setAttribute('transform', `translate(${-camera * 0.18} 0)`);
    el('clouds').setAttribute('transform', `translate(${-camera * 0.08} 0)`);
    el('mid').setAttribute('transform', `translate(${-camera * 0.45} 0)`);
    el('truck').setAttribute('transform', `translate(${moved} 0)`);
    wheels.forEach((w, i) => w.setAttribute('transform', `rotate(${moved * 2.05 % 360} ${WHEELS[i]} 452)`));
    scene.classList.toggle('driving', (drive > 0 && drive < 1) || (p > 0.9 && p < 1));

    let loading = null;
    things.forEach((thing, i) => {
      const c = CARGO[i];
      const on = ease(part(p, 0.05 + i * 0.06, 0.13 + i * 0.06));
      const off = ease(part(p, 0.72 + i * 0.04, 0.8 + i * 0.04));
      if (on > 0 && on < 1) loading = c.name;
      // from waiting spot -> truck bed -> above the new home, along an arc
      const x = off ? truck + c.deck + (c.home - c.deck) * off : on < 1 ? c.wait + (c.deck - c.wait) * on : truck + c.deck;
      const y = off ? 408 - 138 * off - Math.sin(off * Math.PI) * 70 : 270 + 138 * on - Math.sin(on * Math.PI) * 60;
      thing.setAttribute('transform', `translate(${x} ${y}) scale(.86)`);
      thing.classList.toggle('waiting', on === 0 || off === 1);
      thing.classList.toggle('forSale', on === 0);
      thing.classList.toggle('isSold', off === 1);
    });

    const end = p > 0.92;
    if (end && !done && !still()) window.burst?.(innerWidth / 2, innerHeight * 0.55);
    done = end;

    const step = p < 0.2 ? 0 : p < 0.45 ? 1 : p < 0.72 ? 2 : 3;
    captions.forEach((c, i) => c.classList.toggle('on', i === step));
    el('hudText').textContent = p < 0.05 ? 'Scroll to load the truck' : loading ? `Loading the ${loading}…`
      : drive <= 0 ? 'Loading…' : drive < 1 ? 'On the way…' : p < 0.92 ? 'Delivering…' : 'All four are useful again!';
    el('hudBar').style.width = `${p * 100}%`;
  }

  /* Fit the drawing: wide screens see more road, phones see it bigger. */
  function fit() {
    const box = scene.getBoundingClientRect();
    if (!box.height) return;
    const w = Math.max(580, 520 * box.width / box.height);
    scene.setAttribute('viewBox', `${-w / 2} 0 ${w} 520`);
    el('sun').setAttribute('transform', `translate(${w / 2 - 95} 90)`);
  }

  const target = () => still() ? 0.34 : clamp(-story.getBoundingClientRect().top / (story.offsetHeight - innerHeight));
  let shown = 0, frame = 0;
  function tick() {
    const goal = target();
    shown += (goal - shown) * 0.14;
    if (Math.abs(goal - shown) < 0.001) shown = goal;
    draw(shown);
    frame = shown === goal ? 0 : requestAnimationFrame(tick);
  }
  const wake = () => { if (!story.hidden) frame ||= requestAnimationFrame(tick); };
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { fit(); draw(shown); });
  new ResizeObserver(() => { fit(); wake(); }).observe(scene); // also when the story comes back after another screen
  fit();
  shown = target();
  draw(shown);
})();
