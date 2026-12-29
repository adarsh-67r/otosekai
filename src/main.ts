import { BANDS, findMoments, pulses, type Pulse, type Song } from './analysis';
import { tonesOf, type Tones } from './field';
import { journey, KINDS, PLACES, words, type Kind, type Part } from './journey';
import { setPace } from './kit';
import { landing } from './landing';
import { printOf } from './prints';
import { makeTrack, Run } from './run';
import { options, settings } from './settings';
import { Straight } from './straight';
import { World } from './world';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const world = new World(calm);
const page = landing();

let ctx: AudioContext | undefined, out: GainNode | undefined, ready: AudioBuffer | undefined;
let song: Song | undefined,
  peaks: number[] = [],
  tones: Tones;
let run: Run | undefined,
  music: Straight | undefined,
  parts: Part[] = [],
  swap: Kind | undefined,
  level = options.difficulty,
  clock = 0;
let queue: File[] = [],
  coming: File | undefined,
  held = false; // the songs after this one, and the one getting ready on the score screen
let name = '',
  moments: number[] = [],
  lastFrame = 0,
  fps = 60,
  loading = 0;

function levels(s: Song, t: number) {
  const f = Math.max(0, Math.min(s.frames - 1, Math.round(t * s.fps)));
  const avg = (a: number, b: number) => {
    let sum = 0;
    for (let i = a; i < b; i++) sum += s.bands[f * BANDS + i] / peaks[i];
    return Math.min(1, sum / (b - a)) ** 2;
  };
  return [avg(0, 6), avg(8, 16), avg(17, 24)];
}

// How strongly each kind of sound still rings: full when it is heard, then fading at its own speed.
let beating: Pulse[] = [];
const FADE = { snare: 7, high: 13, tone: 4.5 };
function ringing(s: Song, t: number) {
  const now = { snare: 0, high: 0, tone: 0, pitch: 0.5 };
  let top = 0;
  for (let i = s.hits.findLastIndex((h) => h.t <= t); i >= 0 && t - s.hits[i].t < 1; i--) {
    const h = s.hits[i],
      ago = t - h.t;
    for (const k of ['snare', 'high', 'tone'] as const)
      now[k] = Math.max(now[k], (h[k] > 0.3 ? h[k] : 0) * (0.4 + 0.6 * h.force) * Math.exp(-ago * FADE[k]));
    if (h.tone > 0.3 && !top) {
      top = 1;
      now.pitch = h.pitch;
    }
  }
  return now;
}

const GEAR = { jetpack: 'Jetpack', magnet: 'Magnet', shield: 'Shield' };
let worn = '';
const time = (v: number) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
function frame(ms: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (ms - lastFrame) / 1000);
  lastFrame = ms;
  fps += (1 / Math.max(dt, 0.001) - fps) * 0.03;
  if (!song || !$('gate').hidden) return; // the landing page covers the world, so don't draw it
  if (run && music && !menu.open) {
    const t = music.heard();
    clock = Math.abs(t - clock) > 0.12 ? t : clock + dt + (t - clock - dt) * 0.12; // the sound card's clock moves in small jumps, so glide after it
    run.step(clock, dt);
    if (t >= song.duration - 0.15) finish();
  }
  if (!run) return; // the end screen keeps the last picture
  const at = Math.max(
      0,
      song.beats.findLastIndex((b) => b <= clock),
    ),
    into = Math.max(0, clock - song.beats[at]),
    beat = beating.findLast((p) => p.t <= clock);
  world.frame(
    ms / 1000,
    dt,
    {
      heard: clock,
      sinceBeat: beat ? clock - beat.t : 1,
      force: beat?.force ?? 0,
      ringing: ringing(song, clock),
      period: song.period,
      bars: (at - song.downbeat + Math.min(1, into / song.period)) / 4,
      levels: levels(song, clock),
    },
    run,
  );
  $('hud').textContent = `${name}\n${time(clock)} / ${time(song.duration)}`;
  $('hud').dataset.fps = fps.toFixed(0);
  $('points').textContent = run.score.toLocaleString('en');
  $('streak').textContent =
    run.streak > 4 ? `${run.streak} in a row${run.times > 1 ? `, ×${run.times}` : ''}` : '';
  const gear = [...run.worn.values()]
    .map(
      (g) =>
        `<li>${GEAR[g.kind]}<i style="scale:${Math.max(0, (g.until - clock) / (g.until - g.t)).toFixed(2)} 1"></i></li>`,
    )
    .join('');
  if (gear !== worn) $('gear').innerHTML = worn = gear;
  $('done').style.scale = `${Math.min(1, clock / song.duration)} 1`;
}
requestAnimationFrame(frame);

function analyseAway(mono: Float32Array, sr: number) {
  // off the main thread, so the page never freezes
  return new Promise<Song>((done, fail) => {
    const w = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      w.terminate();
      done(e.data);
    };
    w.onerror = (e) => {
      w.terminate();
      fail(e);
    };
    w.postMessage({ mono, sr });
  });
}

const silence = () => {
  music?.stop();
  music = run = undefined;
};
// Back to the landing page, with nothing playing.
function leave() {
  calloff();
  $('gate').hidden = false;
  $('panel').hidden = true;
  silence();
  menu.close();
  result.close();
  song = ready = undefined;
}

const plan = (s: Song) => {
  const only = swap ?? options.world;
  return journey(s, only === 'song' ? undefined : only);
};
function build(s: Song) {
  setPace(s.duration);
  clock = 0;
  level = options.difficulty;
  const track = makeTrack(s, moments, level);
  world.build(parts, s, moments, tones, track);
  world.frame(
    performance.now() / 1000,
    0,
    {
      heard: 0,
      sinceBeat: 1,
      force: 0,
      ringing: { snare: 0, high: 0, tone: 0, pitch: 0.5 },
      bars: 0,
      period: s.period,
      levels: [0, 0, 0],
    },
    new Run(track),
  ); // so the first steps don't stutter
  return track;
}
async function start(from: HTMLElement) {
  if (!ctx || !ready || !song) return;
  const s = song,
    covered = cover(from);
  calloff();
  silence();
  menu.close();
  result.close();
  parts = plan(s);
  await Promise.all([ctx.resume(), world.prepare(parts), covered]);
  if (s !== song || run) return uncover();
  if (!out) {
    out = ctx.createGain();
    out.gain.value = options.volume / 100;
    out.connect(ctx.destination);
  }
  run = new Run(build(s));
  music = new Straight(ctx, out, ready);
  $('gate').hidden = true;
  run.onNote = (i) => world.runner.took(i);
  run.onHit = (i) => {
    world.runner.struck(i);
    world.jolt = options.shake === 'on' ? 1 : 0;
    music?.muffle();
  };
  run.onGear = (i) => {
    if (i >= 0) world.runner.picked(i);
  };
  run.onLand = (hard) => {
    world.runner.landed(hard);
    world.dip = calm ? 0 : hard;
  };
  run.onBump = () => {
    world.jolt = options.shake === 'on' ? 0.6 : 0;
    world.runner.landed(0.4);
  };
  run.onSaved = (i) => world.runner.struck(i, false);
  uncover();
}
function finish() {
  if (!run || !song) return;
  const key = `best 2 ${level} ${name}`, // 2: the levels changed, so older scores don't compare
    { blocks, gear } = run.track,
    rows = new Set(blocks.map((b) => b.t)).size,
    score = run.score;
  let best = 0;
  try {
    best = Number(localStorage.getItem(key)) || 0;
    localStorage.setItem(key, String(Math.max(best, run.score)));
  } catch {
    /* private windows may not keep scores */
  }
  $('played').textContent = name;
  $('against').textContent =
    score > best
      ? best
        ? `New best. The old one was ${best.toLocaleString('en')}.`
        : 'Your first score for this song.'
      : `Your best is ${best.toLocaleString('en')}.`;
  const facts = [
    ['Notes caught', `${run.got.size} of ${run.seen}`],
    ['Longest streak', String(run.longest)],
    ['Obstacles cleared', `${rows - new Set(run.hits).size} of ${rows}`],
    ['Equipment picked up', `${run.taken.size} of ${gear.length}`],
    ['Difficulty', level[0].toUpperCase() + level.slice(1)],
  ];
  $('facts').innerHTML = facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('shape').innerHTML = drawRun(run, song);
  const harder = level === 'easy' ? 'normal' : level === 'normal' ? 'hard' : 'normal',
    here = new Set(parts.map((p) => p.kind)),
    rest = KINDS.filter((k) => !here.has(k)),
    other = swap
      ? undefined
      : (rest.length ? rest : KINDS)[Math.floor(Math.random() * (rest.length || KINDS.length))];
  $('level').textContent = `Try it on ${harder}`;
  $('level').onclick = () => {
    $('choices').querySelector<HTMLInputElement>(`[name=difficulty][value=${harder}]`)!.click();
    void start($('level'));
  };
  $('swap').textContent = other ? `Run it ${PLACES[other].run}` : 'Run it in its own world';
  $('swap').onclick = () => {
    swap = other;
    void start($('swap'));
  };
  silence();
  result.showModal();
  void next();
  const from = performance.now(),
    count = (now: number) => {
      const k = calm ? 1 : Math.min(1, Math.max(0, now - from) / 900);
      $('total').textContent = Math.round(score * (1 - (1 - k) ** 3)).toLocaleString('en');
      if (k < 1) requestAnimationFrame(count);
    };
  count(from);
}
// The song from start to end: how loud it was, how many of its notes you caught, and where you ran into something.
function drawRun({ track, got, hits }: Run, s: Song) {
  const N = 72,
    tall = Array<number>(N).fill(0),
    all = Array<number>(N).fill(0),
    mine = Array<number>(N).fill(0),
    at = (t: number) => Math.max(0, Math.min(N - 1, Math.floor((t / s.duration) * N)));
  s.loud.forEach((v, f) => {
    const i = Math.min(N - 1, Math.floor((f / s.frames) * N));
    tall[i] += v;
  });
  track.notes.forEach((n, i) => {
    if (n.of !== undefined && !got.has(i)) return;
    all[at(n.t)]++;
    if (got.has(i)) mine[at(n.t)]++;
  });
  const top = Math.max(...tall) || 1;
  return (
    tall
      .map((v, i) => {
        const h = 6 + (74 * v) / top,
          g = all[i] ? (h * mine[i]) / all[i] : 0,
          x = i * 10;
        return `<rect x="${x}" y="${80 - h}" width="7" height="${h}"/><rect class="got" x="${x}" y="${80 - g}" width="7" height="${g}"/>`;
      })
      .join('') +
    [...new Set(hits.map(at))].map((i) => `<path class="hit" d="M${i * 10 + 3.5} 85l5 9h-10z"/>`).join('')
  );
}

const title = (file: File) => file.name.replace(/\.[^.]+$/, '');
function list() {
  document.querySelectorAll<HTMLElement>('.queue').forEach((ol) => {
    ol.hidden = !queue.length;
    ol.replaceChildren(
      ...queue.map((file, i) => {
        const li = document.createElement('li'),
          text = document.createElement('span'),
          b = document.createElement('button');
        text.textContent = title(file);
        b.type = 'button';
        b.textContent = 'Remove';
        b.setAttribute('aria-label', `Remove ${title(file)}`);
        b.onclick = () => {
          queue.splice(i, 1);
          list();
          (
            ol.querySelectorAll('button')[Math.min(i, queue.length - 1)] ??
            ol.parentElement!.querySelector<HTMLElement>('.more')
          )?.focus();
        };
        li.append(text, b);
        return li;
      }),
    );
  });
}
function add(files: File[]) {
  queue.push(...files);
  list();
  if (result.open && !coming) void next();
}
// Something else was chosen on the score screen, so the coming song goes back in line.
function calloff() {
  if (coming) {
    queue.unshift(coming);
    coming = undefined;
    loading++;
    list();
  }
  $('soon').hidden = true;
}
// The next song gets ready while you read your score, then starts by itself.
async function next(note = ''): Promise<void> {
  const file = queue.shift(),
    say = (t: string) => {
      $('soonmsg').textContent = note + t;
    },
    skip = $('skip'),
    wait = $('wait');
  list();
  skip.hidden = wait.hidden = true;
  $('soon').hidden = !file && !note;
  if (!file) return say('');
  coming = file;
  held = false;
  const mine = ++loading,
    from = performance.now();
  say(`Getting ${title(file)} ready…`);
  const got = await read(file).catch((e) => {
    console.error(e);
  });
  if (mine !== loading) return;
  if (!got || got.found.beats.length < 12) {
    coming = undefined;
    return next(
      `${title(file)} was skipped: ${got ? 'no steady beat found' : 'it could not be read as a song'}. `,
    );
  }
  let left = Math.max(3, 8 - (performance.now() - from) / 1000);
  say(`Next: ${title(file)}`);
  skip.hidden = wait.hidden = false;
  skip.onclick = () => {
    left = 0;
  };
  wait.onclick = () => {
    held = true;
    wait.hidden = true;
    skip.focus();
  };
  while (left > 0) {
    skip.textContent = held ? 'Play now' : `Play now (${Math.ceil(left)})`;
    await new Promise((r) => setTimeout(r, 200));
    if (mine !== loading) return;
    if (left > 0 && !held && !setup.open && !upi.open && document.hasFocus()) left = Math.max(0, left - 0.2); // never start while you are looking elsewhere
  }
  coming = undefined;
  swap = undefined;
  take(got);
  void start(skip);
}

type Got = { found: Song; buffer: AudioBuffer; file: File };
async function read(file: File): Promise<Got> {
  ctx ??= new AudioContext({ sampleRate: 44100 }); // fixed, or the same song makes different worlds on different computers
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'playback'; // otherwise an iPhone on silent plays the game without its song
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  const L = buffer.getChannelData(0),
    R = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0);
  const mono = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) mono[i] = (L[i] + R[i]) / 2;
  return { found: await analyseAway(mono, buffer.sampleRate), buffer, file };
}
function take({ found, buffer, file }: Got) {
  peaks = Array.from({ length: BANDS }, (_, b) => {
    const v: number[] = [];
    for (let f = 0; f < found.frames; f += 7) v.push(found.bands[f * BANDS + b]);
    return v.sort((p, q) => p - q)[Math.floor(v.length * 0.97)] || 1;
  });
  name = title(file);
  moments = findMoments(found);
  beating = pulses(found);
  parts = plan(found);
  const print = printOf(found, moments[0] ?? found.duration * 0.45);
  tones = tonesOf(print);
  page.yours(print);
  song = found;
  ready = buffer;
}
async function load([file, ...rest]: File[]) {
  if (!file) return;
  leave();
  swap = undefined;
  queue.unshift(...rest);
  list();
  const mine = ++loading,
    say = (t: string) => {
      $('msg').textContent = t;
    };
  $('panel').hidden = false;
  $('ways').hidden = true;
  say(`Listening to ${file.name}…`);
  try {
    const got = await read(file);
    if (mine !== loading) return; // another song was dropped meanwhile
    if (got.found.beats.length < 12) return say('No steady beat found in that one. Try another song.');
    say(`Building ${title(file)}…`);
    await world.prepare(plan(got.found));
    if (mine !== loading) return;
    take(got);
    build(got.found);
    say(`${name}. ${words(got.found, parts)}`);
    $('ways').hidden = false;
    $('run').focus();
  } catch (e) {
    console.error(e);
    if (mine === loading) say('That file could not be read as a song. Try an MP3, WAV, FLAC or M4A.');
  }
}

const menu = $<HTMLDialogElement>('menu'),
  result = $<HTMLDialogElement>('result');
function pause() {
  if (run && $('gate').hidden && !menu.open) {
    void ctx?.suspend();
    menu.showModal();
  }
}
menu.onclose = () => {
  if (run) void ctx?.resume();
};
const setup = $<HTMLDialogElement>('setup');
settings($('choices'), (k) => {
  if (k === 'world') swap = undefined;
  world.picture(options.picture);
  if (out && ctx) out.gain.setTargetAtTime(options.volume / 100, ctx.currentTime, 0.02);
});
world.picture(options.picture);
$('shut').onclick = () => setup.close();
const upi = $<HTMLDialogElement>('upi');
document.querySelectorAll<HTMLElement>('.upi').forEach((b) => {
  b.onclick = () => upi.showModal();
});
$('paid').onclick = () => upi.close();
upi.onclose = () => ($('copy').textContent = 'Copy the UPI ID');
$('copy').onclick = () =>
  navigator.clipboard.writeText('adarsh67@upi').then(
    () => ($('copy').textContent = 'Copied'),
    () => ($('copy').textContent = 'Copying is blocked, use the ID above'),
  );
if (location.hash === '#upi') upi.showModal(); // the Sponsor button on GitHub links here

document.querySelectorAll<HTMLElement>('.setup').forEach((b) => {
  b.onclick = () => setup.showModal();
});
result.oncancel = (e) => e.preventDefault(); // the song is over, so there is nothing to go back to
$('stay').onclick = () => {
  menu.close();
};
document.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => {
  b.onclick = () => {
    void start(b);
  };
});
$('another').onclick = () => {
  held = true;
  $('file').click();
}; // straight to the files; cancelling leaves the score on screen
document.querySelectorAll<HTMLElement>('.other').forEach((b) => {
  b.onclick = () => {
    leave();
    $('gate').scrollTop = 0;
  };
});
// A disc of dots grows out of the button until it fills the screen, then opens from the middle onto the world.
const wipe = $('wipe');
async function cover(from: HTMLElement) {
  if (calm) return;
  const b = from.getBoundingClientRect(),
    x = `${b.x + b.width / 2}px`,
    y = `${b.y + b.height / 2}px`;
  wipe.style.setProperty('--x', x);
  wipe.style.setProperty('--y', y);
  wipe.hidden = false;
  await wipe.animate(
    [{ clipPath: `circle(0px at ${x} ${y})` }, { clipPath: `circle(150vmax at ${x} ${y})` }],
    { duration: 620, easing: 'cubic-bezier(.6,0,.8,.4)' },
  ).finished;
}
function uncover() {
  if (wipe.hidden) return;
  void wipe
    .animate([{ '--hole': '0px' }, { '--hole': '75vmax' }] as unknown as Keyframe[], {
      duration: 800,
      easing: 'cubic-bezier(.3,0,.2,1)',
      fill: 'forwards',
    })
    .finished.then((a) => {
      wipe.hidden = true;
      a.cancel();
    });
}

// iPhones and iPads grey out songs when asked for audio only, so there every file can be chosen.
if (navigator.vendor.startsWith('Apple') && navigator.maxTouchPoints > 1)
  document.querySelectorAll('[type=file]').forEach((i) => i.removeAttribute('accept'));
for (const [id, then] of [
  ['file', load],
  ['files', add],
] as const)
  $<HTMLInputElement>(id).onchange = (e) => {
    const i = e.target as HTMLInputElement,
      files = [...(i.files ?? [])];
    i.value = '';
    void then(files);
  };
document.querySelectorAll<HTMLElement>('.more').forEach((b) => {
  b.onclick = () => $('files').click();
});
addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('over');
});
addEventListener('dragleave', () => document.body.classList.remove('over'));
addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('over');
  const files = [...(e.dataTransfer?.files ?? [])];
  if ($('gate').hidden) add(files);
  else void load(files);
}); // dropped in the middle of a run, they play afterwards
addEventListener('keydown', (e) => {
  if (!run || !song || menu.open || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.code;
  if (k.startsWith('Arrow') || k === 'Space' || k === 'Escape') e.preventDefault();
  if (e.repeat) return;
  if (k === 'Escape') pause();
  else if (k === 'KeyH') $('guide').hidden = !$('guide').hidden;
  else if (k === 'KeyA' || k === 'ArrowLeft') run.side(-1);
  else if (k === 'KeyD' || k === 'ArrowRight') run.side(1);
  else if (k === 'KeyW' || k === 'ArrowUp' || k === 'Space') run.jump();
  else if (k === 'KeyS' || k === 'ArrowDown') run.duck();
});
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => document.hidden && pause()); // phones don't always send blur
$('halt').onclick = pause;
// One swipe is one move, made as soon as its direction is clear. A second finger takes over from the first.
let finger = { id: -1, x: 0, y: 0 };
addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse') finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
addEventListener('pointermove', (e) => {
  if (e.pointerId !== finger.id || !run || !$('gate').hidden || document.querySelector('dialog[open]'))
    return;
  const x = e.clientX - finger.x,
    y = e.clientY - finger.y;
  if (Math.max(Math.abs(x), Math.abs(y)) < 24) return;
  finger.id = -1;
  if (Math.abs(x) > Math.abs(y)) run.side(Math.sign(x));
  else if (y < 0) run.jump();
  else run.duck();
});
