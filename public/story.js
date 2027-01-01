/* The road trip at the top of the page. Scroll position alone decides where the truck is. */
(() => {
  const el = id => document.getElementById(id);
  const story = el('story'), stage = story.querySelector('.stage'), scene = el('scene');
  const captions = [...document.querySelectorAll('.caption > div')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = v => Math.min(1, Math.max(0, v));
  const part = (p, from, to) => clamp((p - from) / (to - from));
  const ease = t => t * t * (3 - 2 * t);
  const ROAD = 2600; // length of the trip in drawing units

  /* ---------- Scenery, made once ---------- */
  const many = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join('');
  el('clouds').innerHTML = many(14, i => `<g transform="translate(${-900 + i * 270} ${40 + (i * 53) % 110})"><path class="cloud" style="animation-delay:-${i * 3}s" d="M0 30a22 22 0 0 1 30-20a30 30 0 0 1 52 4a20 20 0 0 1 8 38H12A14 14 0 0 1 0 30z" fill="#fff" opacity=".85"/></g>`);
  el('hills').innerHTML = many(12, i => `<path d="M${-1300 + i * 330} 430q${190 + (i % 3) * 30} ${-220 - (i % 4) * 35} 420 0z" fill="${i % 2 ? '#8fbf9f' : '#a9d0ac'}"/>`);
  el('mid').innerHTML =
    many(7, i => `<g transform="translate(${-260 + i * 330} ${270 + (i % 2) * 22})"><path d="M-4 0h8l5 160h-18z" fill="#fff"/><g class="spin" style="animation-duration:${3 + (i % 3)}s">${many(3, k => `<path d="M0 0q16-36 2-86q-14 46-2 86z" fill="#fff" transform="rotate(${k * 120})"/>`)}</g><circle r="7" fill="#16324f"/></g>`)
    + many(26, i => `<g transform="translate(${-900 + i * 173 + (i % 3) * 30} ${418 - (i % 2) * 6}) scale(${0.7 + (i % 4) * 0.12})"><path d="M-4 0v-20h8v20z" fill="#8a5a3b"/><circle class="sway" cy="-38" r="24" fill="${i % 2 ? '#1d7047' : '#2f8f5b'}"/></g>`)
    + many(5, i => `<path class="bird" style="animation-delay:-${i * 0.3}s" d="M${180 + i * 310} ${150 + (i % 3) * 30}q10-10 20 0q10-10 20 0" fill="none" stroke="#16324f" stroke-width="3"/>`);
  el('signs').innerHTML = [[600, '40 km'], [1300, '25 km'], [2050, '10 km']].map(([x, text]) =>
    `<g transform="translate(${x} 430)"><path d="M-3 0v-60h6v60z" fill="#16324f"/><rect x="-55" y="-100" width="110" height="44" rx="8" fill="#1d7047" stroke="#fff" stroke-width="3"/><text y="-70" text-anchor="middle" font-size="22" fill="#fff">${text}</text></g>`).join('');
  const rock = i => `<path class="chunk" d="M-11 6l4-13l12-4l8 10l-6 10z" fill="${i % 2 ? '#6b6f76' : '#8a8f97'}" stroke="#16324f" stroke-width="2" opacity="0"/>`;
  el('chunks').innerHTML = many(7, rock);
  const chunks = [...el('chunks').children];
  const wheels = [...document.querySelectorAll('.wheel')];
  const floors = [...document.querySelectorAll('.floor')];

  /* Throw rocks along an arc from one point to another; t runs 0 to 1. */
  function toss(t, [x1, y1], [x2, y2]) {
    chunks.forEach((c, i) => {
      const u = clamp(t * 2 - i * 0.16);
      c.setAttribute('opacity', u > 0 && u < 1 ? 1 : 0);
      c.setAttribute('transform', `translate(${x1 + (x2 - x1) * u} ${y1 + (y2 - y1) * u - Math.sin(u * Math.PI) * 110}) rotate(${u * 420})`);
    });
  }

  let done = false;
  function draw(p) {
    const load = part(p, 0.04, 0.2), drive = ease(part(p, 0.22, 0.72)), unload = part(p, 0.74, 0.88);
    const truck = drive * ROAD;
    // Look a little left at the start (the steel plant) and right at the end (the cement plant).
    const camera = truck - 90 * (1 - part(p, 0.2, 0.35)) + 150 * part(p, 0.62, 0.74);
    el('world').setAttribute('transform', `translate(${-camera} 0)`);
    el('hills').setAttribute('transform', `translate(${-camera * 0.2} 0)`);
    el('clouds').setAttribute('transform', `translate(${-camera * 0.1} 0)`);
    el('mid').setAttribute('transform', `translate(${-camera * 0.5} 0)`);
    el('truck').setAttribute('transform', `translate(${truck} 0)`);
    wheels.forEach(w => w.setAttribute('transform', `rotate(${truck * 3 % 360} ${w.dataset.x} 459)`));
    el('truck').classList.toggle('driving', drive > 0 && drive < 1);
    el('load').style.transform = `scale(${load * (1 - unload)})`;
    el('pile').style.transform = `scale(${1 - load * 0.7})`;
    if (unload > 0) toss(unload, [truck - 45, 380], [ROAD + 162, 300]);
    else toss(load, [-190, 390], [-45, 390]);
    floors.forEach((f, i) => f.classList.toggle('up', unload > 0.15 + i * 0.2));
    stage.style.setProperty('--clear', `${Math.round(p * 100)}%`);
    el('smoke').setAttribute('opacity', 1 - p * 0.75);

    const end = p > 0.9;
    scene.classList.toggle('won', end);
    el('co2').textContent = Math.round(400 * part(p, 0.74, 0.93));
    if (end && !done && !still.matches && p < 1.01) window.burst?.(innerWidth / 2, innerHeight * 0.45);
    done = end;

    const step = p < 0.2 ? 0 : p < 0.45 ? 1 : p < 0.74 ? 2 : 3;
    captions.forEach((c, i) => c.classList.toggle('on', i === step));
    el('hudText').textContent = p < 0.04 ? 'Scroll to load the truck' : load < 1 ? 'Loading slag…'
      : drive < 1 ? `${Math.round(49 * (1 - drive))} km to go` : unload < 1 ? 'Unloading…' : 'Delivered!';
    el('hudBar').style.width = `${p * 100}%`;
  }

  /* Fit the drawing: wide screens see more road, phones see it bigger. */
  function fit() {
    const box = scene.getBoundingClientRect();
    const w = Math.max(560, 520 * box.width / Math.max(1, box.height));
    scene.setAttribute('viewBox', `${-w / 2} 0 ${w} 520`);
    el('sun').setAttribute('transform', `translate(${w / 2 - 90} 80)`);
  }

  const target = () => still.matches ? 1 : clamp(-story.getBoundingClientRect().top / (story.offsetHeight - innerHeight));
  let shown = target(), frame = 0;
  function tick() {
    const goal = target();
    shown += (goal - shown) * 0.14;
    if (Math.abs(goal - shown) < 0.001) shown = goal;
    draw(shown);
    frame = shown === goal ? 0 : requestAnimationFrame(tick);
  }
  const wake = () => { frame ||= requestAnimationFrame(tick); };
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { fit(); draw(shown); });
  fit();
  draw(shown);
})();
