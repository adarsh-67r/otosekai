// The landing page: one landscape of light behind everything, and each section flies you through it differently.
import * as THREE from 'three';
import { cursor } from './cursor';
import { field, type View } from './field';
import { figure } from './figure';
import { FIRST, type Print } from './prints';

const $ = <T extends Element>(q: string) => document.querySelector<T>(q)!;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIEWS: Record<string, View> = {
  hero: { y: 9.5, look: 8.5, dim: 1 },
  worlds: { y: 7, look: 12, dim: 1 },
  run: { y: 9, look: 12, dim: 0.7 },
  drop: { y: 9, look: 9, dim: 1 },
  globe: { y: 14, look: 14, dim: 1 },
  builds: { y: 34, look: -14, dim: 0.3 },
  notes: { y: 26, look: -6, dim: 0.22 },
  end: { y: 8, look: 12, dim: 1 },
};

export function landing() {
  const gate = $<HTMLElement>('#gate'),
    land = field($<HTMLCanvasElement>('#field')),
    u = land.u,
    mouse = { x: 0, y: 0, on: false };
  document
    .querySelectorAll('.pick')
    .forEach((b) => b.addEventListener('click', () => $<HTMLInputElement>('#file').click()));
  letters($<HTMLElement>('#gate h1'));
  gate.addEventListener('pointermove', (e) => {
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = 1 - (e.clientY / innerHeight) * 2;
    mouse.on = e.pointerType === 'mouse' && !calm;
  });
  document.documentElement.addEventListener('pointerleave', () => {
    mouse.on = false;
  });
  gate.addEventListener('click', (e) => {
    if (!calm) land.ripple((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  });

  // where you are on the page decides how you fly
  const parts = [...gate.querySelectorAll<HTMLElement>('[data-view]')],
    builds = $<HTMLElement>('.builds');
  let shape = FIRST,
    play = drawing(shape);
  const tall = [...gate.querySelectorAll<HTMLElement>('.tall')],
    title = $<HTMLElement>('#gate h1'),
    far: Record<string, number> = {}; // how far through each long section you are, 0 to 1
  let part = 'hero',
    scrolledTo = 0,
    push = 0,
    opened = false;
  function scrolled() {
    const view = gate.clientHeight;
    if (!view) return; // the page has just been hidden
    part = parts.find((p) => p.getBoundingClientRect().bottom > view * 0.5)?.dataset.view ?? 'end';
    if (!calm) push += (gate.scrollTop - scrolledTo) * 0.035;
    scrolledTo = gate.scrollTop; // scrolling flies you on
    for (const s of tall) {
      const b = s.getBoundingClientRect(),
        p = calm ? 1 : Math.max(0, Math.min(1, -b.top / Math.max(1, b.height - view)));
      far[s.dataset.view!] = p;
      s.style.setProperty('--p', p.toFixed(4));
    }
    if (!calm) title.style.setProperty('--s', String(Math.min(view, gate.scrollTop)));
    const r = builds.getBoundingClientRect(),
      pinned = r.height > view * 1.6,
      at = calm
        ? 1
        : Math.max(
            0,
            Math.min(
              1,
              pinned ? (-r.top + view * 0.12) / (r.height - view) : (view * 0.8 - r.top) / r.height,
            ),
          );
    play(at);
    if (at < shape.moment) opened = false;
    else if (!opened) {
      opened = true;
      if (part === 'builds' && !calm) land.ripple(0, -0.2, 1.6);
    }
  }
  gate.addEventListener('scroll', scrolled, { passive: true });
  new ResizeObserver(scrolled).observe(gate);
  scrolled();

  const steps = [...document.querySelectorAll('.moves li')];
  let song = 0,
    bpm = FIRST.bpm,
    dancer = 0,
    draw: Awaited<ReturnType<typeof figure>> | undefined;
  figure(land.scene, u).then((f) => {
    draw = f;
  }, console.error); // the page works without it
  const trail = calm ? undefined : cursor(gate);
  let running = false,
    before = 0,
    tint = '';
  function frame(ms: number) {
    if (gate.hidden) {
      running = false;
      return;
    } // the game has the screen now
    requestAnimationFrame(frame);
    const now = ms / 1000,
      dt = Math.min(0.05, now - before);
    before = now;
    u.rise.value = calm ? 1 : Math.min(1, u.rise.value + dt / 2.6);
    land.show(song);
    const by = push * (1 - Math.exp(-dt * 6));
    push -= by;
    u.go.value += (calm ? 0 : land.speed() * dt) + by;
    u.beat.value = calm ? 0 : Math.exp(-3 * (((now * bpm) / 60) % 1));
    const ease = 1 - Math.exp(-dt * 7),
      inn = far[part] ?? 0;
    u.man.value += ((part === 'run' ? 1 : 0) - u.man.value) * (1 - Math.exp(-dt * 3.2));
    if (u.man.value < 0.004) u.man.value = 0;
    u.tube.value +=
      ((part === 'drop' ? Math.min(1, 0.15 + inn * 1.6) : 0) - u.tube.value) * (1 - Math.exp(-dt * 4));
    if (u.tube.value < 0.004) u.tube.value = 0;
    for (const [k, to] of [
      ['sea', part === 'worlds' && inn < 0.46 ? 1 : 0],
      ['town', part === 'worlds' && inn >= 0.46 ? 1 : 0],
    ] as const) {
      u[k].value += (to - u[k].value) * (1 - Math.exp(-dt * 3));
      if (u[k].value < 0.004) u[k].value = 0;
    }
    act(Math.min(2, Math.floor(inn * 3)), ((now * bpm) / 60 / 4) % 1);
    if (!calm && (part === 'run' || part === 'drop')) u.go.value += dt * 16;
    u.amp.value += ((part === 'run' ? 0.45 : part === 'end' ? 0.16 : 1) - u.amp.value) * ease;
    u.curl.value += ((part === 'globe' ? Math.min(1, inn * 1.5 + 0.02) : 0) - u.curl.value) * ease;
    gate.style.setProperty('--hop', u.beat.value.toFixed(2));
    const wide = u.wide.value > 1.1,
      size = 11 * u.round.value;
    dancer += ((part === 'end' ? 1 : 0) - dancer) * (1 - Math.exp(-dt * 3.2));
    if (dancer < 0.004) dancer = 0;
    pose.steps = calm ? 0 : ((now * bpm) / 60) * (bpm < 140 ? 1 : 0.5);
    pose.dance = dancer > u.man.value ? 1 : 0;
    if (pose.dance)
      draw?.(dancer, pose, at.set(wide ? 27 : 0, wide ? 0 : 2, -46), wide ? -0.45 : 0, size * 0.95);
    else draw?.(u.man.value, pose, spot(at, side), 2.05 + 0.12 * Math.sin(u.time.value * 0.3), size);
    land.draw(dt, VIEWS[part], mouse);
    trail?.(dt);
    const c = `#${land.bg.getHexString()}`;
    if (c !== tint) gate.style.setProperty('--bg', (tint = c));
  }
  // The figure shows each move once every four beats, meeting the obstacle halfway.
  const pose = { steps: 0, air: 0, roll: 0, low: 0, hurt: 0, dance: 0 },
    at = new THREE.Vector3();
  let move = 0,
    side = 0,
    hop = 0;
  const spot = (v: THREE.Vector3, x: number) => {
    const yaw = 2.05 + 0.12 * Math.sin(u.time.value * 0.3),
      r = 11 * u.round.value,
      wide = u.wide.value > 1.1;
    return v.set(
      x * Math.cos(yaw) * r + (wide ? 13 : 0),
      hop * r + (wide ? 1.5 : 3),
      -x * Math.sin(yaw) * r - 50,
    );
  };
  function act(want: number, q: number) {
    if (u.ahead.value < -4.5 || u.ahead.value > 4.5) move = want; // never swap one obstacle for another in plain sight
    const near = (from: number, full: number) =>
      THREE.MathUtils.smoothstep(from - Math.abs(q - 0.5), 0, from - full);
    u.block.value = move;
    u.ahead.value = calm ? 9 : (0.5 - q) * 12;
    hop = move === 0 && !calm ? Math.max(0, 1 - ((q - 0.5) / 0.15) ** 2) * 0.85 : 0;
    pose.air = Math.min(1, hop * 3);
    pose.low = move === 1 && !calm ? near(0.17, 0.12) : 0;
    pose.roll = Math.max(0, Math.min(1, (q - 0.35) / 0.3));
    side = move === 2 && !calm ? near(0.27, 0.15) * -1.3 : 0;
    steps.forEach((e, i) => e.classList.toggle('on', calm || i === want));
  }
  const wake = () => {
    if (!running && !gate.hidden) {
      running = true;
      requestAnimationFrame(frame);
    }
  };
  new MutationObserver(wake).observe(gate, { attributes: true, attributeFilter: ['hidden'] });
  wake();
  // Any song the visitor picks becomes the landscape, before they walk in.
  return {
    yours(p: Print) {
      song = land.add(p);
      bpm = p.bpm;
      shape = p;
      play = drawing(p);
      scrolled();
    },
  };
}

// The headline as an equaliser: letters bounce up from the baseline, and again when you brush over them.
function letters(h: HTMLElement) {
  const words = h.textContent!.trim().split(/\s+/);
  h.setAttribute('aria-label', words.join(' '));
  h.textContent = '';
  let n = 0;
  words.forEach((word, i) => {
    const w = document.createElement('span');
    w.className = 'word';
    w.ariaHidden = 'true';
    for (const c of word) {
      const l = document.createElement('span');
      l.textContent = c;
      l.style.setProperty('--r', (0.15 + ((n * 7) % 10) / 9).toFixed(2));
      w.append(l);
      if (calm) continue;
      l.animate(
        [
          { transform: 'scaleY(0)' },
          { transform: 'scaleY(1.3)', offset: 0.45 },
          { transform: 'scaleY(.9)', offset: 0.7 },
          { transform: 'scaleY(1)' },
        ],
        { duration: 760, delay: 180 + n++ * 48, easing: 'ease-out', fill: 'backwards' },
      );
      l.onpointerenter = () =>
        l.animate(
          [
            { transform: 'scaleY(1)' },
            { transform: 'scaleY(1.34)' },
            { transform: 'scaleY(.92)' },
            { transform: 'scaleY(1)' },
          ],
          { duration: 480, easing: 'ease-out' },
        );
    }
    h.append(w);
    if (i < words.length - 1) h.append(' ');
  });
}

// One real song, drawn as the land it would become. Returns a function that plays it up to a point, 0 to 1.
function drawing(p: Print) {
  const n = p.loud.length,
    h = (i: number) => parseInt(p.loud[Math.max(0, Math.min(n - 1, i))], 36) / 35,
    y = (i: number) => 250 - h(i) * 190,
    starts = [0, 0.22, p.moment, 0.72];
  let line = 'M0 300';
  for (let i = 0; i < n; i++) line += `L${((i / (n - 1)) * 1000).toFixed(1)} ${y(i).toFixed(1)}`;
  $('#hills').setAttribute('d', line + 'L1000 300Z');
  $('#ghost').setAttribute('d', line + 'L1000 300Z');
  const lamps = Array.from({ length: 60 }, (_, k) => (k + 0.5) / 60);
  $('#lamps').innerHTML = lamps
    .map((t) => {
      const i = Math.round(t * (n - 1));
      return `<circle cx="${((i / (n - 1)) * 1000).toFixed(1)}" cy="${(y(i) - 9).toFixed(1)}" r="2.8"/>`;
    })
    .join('');
  const pops = [
    ...[...$('#lamps').children].map((e, i) => ({ e, t: lamps[i] })),
    ...[...document.querySelectorAll('.builds li')].map((e, i) => ({ e, t: starts[i] })),
  ];
  const clip = $('#clip rect'),
    head = $('#head');
  return (at: number) => {
    clip.setAttribute('width', String(at * 1000));
    head.setAttribute('transform', `translate(${at * 1000} ${y(Math.round(at * (n - 1))) - 14})`);
    for (const { e, t } of pops) e.classList.toggle('on', at > 0 && at >= t);
  };
}
