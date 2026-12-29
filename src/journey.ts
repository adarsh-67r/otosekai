// Reads a song: where it changes, and what each part sounds like. That decides the places you run through.
import { BANDS, type Song } from './analysis';
import { random } from './kit';

export type Reading = { loud: number; bright: number; bass: number; busy: number; glad: number }; // each 0 to 1
export type Part = Reading & { from: number; to: number; kind: Kind }; // in seconds
// Every place, and the sound that suits it: loud, bright, bass, busy, glad.
export const PLACES = {
  city: { name: 'City', run: 'in the city', like: [0.85, 0.7, 0.6, 0.9, 0.45] },
  tunnel: { name: 'Tunnel', run: 'in a tunnel', like: [0.62, 0.4, 0.8, 0.85, 0.35] },
  lava: { name: 'Lava field', run: 'across a lava field', like: [0.95, 0.4, 1, 0.6, 0.2] },
  canyon: { name: 'Canyon', run: 'through a canyon', like: [0.75, 0.6, 0.7, 0.4, 0.6] },
  fields: { name: 'Flower fields', run: 'through flower fields', like: [0.55, 0.8, 0.3, 0.6, 1] },
  sky: { name: 'Sky islands', run: 'across sky islands', like: [0.65, 1, 0.2, 0.4, 0.8] },
  snow: { name: 'Snow', run: 'in the snow', like: [0.3, 0.9, 0.15, 0.25, 0.4] },
  coast: { name: 'Coast', run: 'on the coast', like: [0.25, 0.5, 0.3, 0.2, 0.7] },
  reef: { name: 'Reef', run: 'under the sea', like: [0.35, 0.2, 0.5, 0.4, 0.6] },
  cave: { name: 'Crystal cave', run: 'in a crystal cave', like: [0.15, 0.1, 0.6, 0.15, 0.15] },
  shrine: { name: 'Shrine', run: 'through a shrine', like: [0.4, 0.5, 0.35, 0.5, 0.2] },
} as const;
export type Kind = keyof typeof PLACES;
export const KINDS = Object.keys(PLACES) as Kind[];

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length),
  clip = (x: number) => Math.max(0, Math.min(1, x)),
  gap = (a: number[], b: number[]) => Math.sqrt(a.reduce((sum, x, i) => sum + (x - b[i]) ** 2, 0));
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]; // how much each note is used in a key (Krumhansl)
const alike = (a: number[], b: number[]) => {
  const x = mean(a),
    y = mean(b);
  let p = 0,
    q = 1e-9,
    r = 1e-9;
  a.forEach((v, i) => {
    p += (v - x) * (b[i] - y);
    q += (v - x) ** 2;
    r += (b[i] - y) ** 2;
  });
  return p / Math.sqrt(q * r);
};
const best = (c: number[], key: number[]) =>
  Math.max(
    ...c.map((_, k) =>
      alike(
        c,
        key.map((_, i) => key[(i - k + 12) % 12]),
      ),
    ),
  );

export function measure(a: Song, from: number, to: number): Reading & { raw: number[] } {
  const f0 = Math.max(0, Math.floor(from * a.fps)),
    f1 = Math.min(a.frames, Math.max(f0 + 1, Math.ceil(to * a.fps))),
    n = f1 - f0;
  let loud = 0,
    bright = 0,
    busy = 0,
    low = 0,
    all = 1e-9;
  const c = Array<number>(12).fill(0);
  for (let f = f0; f < f1; f++) {
    loud += a.loud[f];
    bright += a.centroid[f];
    busy += a.onset[f];
    for (let b = 0; b < BANDS; b++) {
      const e = a.bands[f * BANDS + b];
      all += e;
      if (b < 6) low += e;
    }
    for (let i = 0; i < 12; i++) c[i] += a.chroma[f * 12 + i];
  }
  const raw = [loud / n, bright / n, low / all, busy / n, best(c, MAJOR) - best(c, MINOR)];
  // Known limit: the ranges were set by looking at five songs, widen them after trying many more
  return {
    loud: clip((raw[0] - 0.1) / 0.6),
    bright: clip((raw[1] - 900) / 2900),
    bass: clip((raw[2] - 0.11) / 0.16),
    busy: clip((raw[3] - 1) / 3.4),
    glad: clip(0.5 + raw[4] * 2.5),
    raw,
  };
}

export function journey(a: Song, only?: Kind): Part[] {
  // One line of numbers for each bar: its sound and its notes, compared with the rest of the song.
  const bars: number[] = [];
  a.pos.forEach((p, i) => {
    if (p === 0) bars.push(i);
  });
  const ends = [...bars.slice(1), a.beats.length - 1];
  const lines = bars.map((i, k) => {
    const f0 = a.beatF[i],
      f1 = Math.max(f0 + 1, a.beatF[ends[k]]),
      v = Array<number>(BANDS + 12).fill(0);
    for (let f = f0; f < f1; f++) {
      for (let b = 0; b < BANDS; b++) v[b] += a.bands[f * BANDS + b];
      for (let c = 0; c < 12; c++) v[BANDS + c] += a.chroma[f * 12 + c];
    }
    const all = mean(v.slice(BANDS)) || 1;
    return v.map((x, k) => (k < BANDS ? x / (f1 - f0) : x / all));
  });
  const N = lines.length,
    D = BANDS + 12,
    m = Array.from({ length: D }, (_, k) => mean(lines.map((l) => l[k]))),
    sd = m.map((x, k) => Math.sqrt(mean(lines.map((l) => (l[k] - x) ** 2))) || 1);
  const z = lines.map((l) => l.map((x, k) => ((x - m[k]) / sd[k]) * (k < BANDS ? 1 : 0.7))),
    over = (i: number, j: number) =>
      Array.from({ length: D }, (_, k) => mean(z.slice(Math.max(0, i), Math.min(N, j)).map((l) => l[k])));
  const change = z.map((_, i) =>
    i < 2 || i > N - 3 ? 0 : gap(over(i - 4, i), over(i, i + 4)) + 0.4 * gap(over(i - 1, i), over(i, i + 1)),
  );

  // Cut where the music changes most, never leaving a part too short to enjoy.
  const bar = a.period * a.meter,
    least = Math.max(4, Math.round(13 / bar)),
    most = Math.max(least * 2, Math.round(42 / bar)),
    cuts = [0, N],
    usual = mean(change);
  for (;;) {
    let at = -1,
      top = 0;
    for (let i = 1; i < N; i++) {
      const left = Math.max(...cuts.filter((c) => c <= i)),
        right = Math.min(...cuts.filter((c) => c > i));
      if (i - left < least || right - i < least) continue;
      const w = change[i] * ((i - left) % 4 ? 0.82 : 1) * (right - left > most ? 1.6 : 1);
      if (w > top) {
        top = w;
        at = i;
      }
    }
    if (at < 0 || top < usual * 1.25 || cuts.length > 11) break;
    cuts.push(at);
    cuts.sort((p, q) => p - q);
  }
  // Every part gets a place of its own, the one that suits its sound best. Parts are told apart by how they differ from the whole song.
  const rnd = random(Math.round(a.facts.rms * 1e6) ^ a.beats.length),
    taste = new Map(KINDS.map((k) => [k, rnd() * 0.22])),
    whole = measure(a, 0, a.duration);
  const parts = cuts.slice(0, -1).map((c, i) => {
    const from = i ? a.beats[bars[c]] : 0,
      to = i < cuts.length - 2 ? a.beats[bars[cuts[i + 1]]] : a.duration,
      r = measure(a, from, to),
      of = (k: keyof Reading) => clip(r[k] + 1.1 * (r[k] - whole[k]));
    return {
      from,
      to,
      loud: of('loud'),
      bright: of('bright'),
      bass: of('bass'),
      busy: of('busy'),
      glad: of('glad'),
      kind: only ?? KINDS[0],
    };
  });
  if (!only) {
    const free = new Set(KINDS);
    for (const p of [...parts].sort((p, q) => q.to - q.from - p.to + p.from)) {
      if (!free.size) KINDS.forEach((k) => free.add(k));
      const far = (k: Kind) =>
        gap(
          [p.loud * 1.3, p.bright, p.bass, p.busy, p.glad * 0.8],
          PLACES[k].like.map((x, i) => x * [1.3, 1, 1, 1, 0.8][i]),
        ) + taste.get(k)!;
      p.kind = [...free].sort((x, y) => far(x) - far(y))[0];
      free.delete(p.kind);
    }
  }
  return parts;
}

// What was found, in a few words.
export function words(a: Song, parts: Part[]) {
  const r = measure(a, 0, a.duration),
    say = (x: number, low: string, high: string) => (x < 0.38 ? low : x > 0.62 ? high : '');
  const found = [
    `${Math.round(a.bpm)} beats a minute`,
    say(r.bass, 'light bass', 'heavy bass'),
    say(r.bright, 'dark sound', 'bright sound'),
    say(r.glad, 'minor key', 'major key'),
  ]
    .filter(Boolean)
    .join(', ');
  return `${found}. ${parts.length} ${parts.length > 1 ? 'parts' : 'part'}: ${[...new Set(parts.map((p) => PLACES[p.kind].name.toLowerCase()))].join(', ')}.`;
}
