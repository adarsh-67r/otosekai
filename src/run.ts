// The running game's rules. A song becomes three lanes of notes and obstacles, all on the beat, with one safe line through them.
import { BANDS, type Song } from './analysis';
import { along, random, when } from './kit';

export type Block = { t: number; lane: number; kind: 'low' | 'high' | 'full' }; // jump it, slide under it, or change lane
export type Note = { t: number; x: number; y: number; of?: number }; // of: only there once you have picked up this piece of equipment
export type Gear = { t: number; lane: number; kind: 'jetpack' | 'magnet' | 'shield'; until: number };
export type Track = { blocks: Block[]; notes: Note[]; path: number[]; gear: Gear[]; beats: number[] };
export const FLY = 3.3; // how high the jetpack takes you: over everything, under every roof

export type Level = 'easy' | 'normal' | 'hard';
const REACT = { easy: 1.6, normal: 0.85, hard: 0.6 }; // never less than this many seconds between obstacles

export function makeTrack(a: Song, moments: number[], level: Level = 'normal'): Track {
  const n = a.beats.length - 1,
    rnd = random(Math.round(a.facts.rms * 1e6) ^ n),
    blocks: Block[] = [],
    notes: Note[] = [],
    path: number[] = [];
  const sorted = Float32Array.from(a.loud).sort(),
    lo = sorted[Math.floor(sorted.length * 0.04)],
    hi = sorted[Math.floor(sorted.length * 0.97)];
  const over = (list: ArrayLike<number>, i: number, reach: number) => {
    let sum = 0,
      k = 0;
    for (let j = Math.max(0, i - reach); j <= Math.min(list.length - 1, i + reach); j++) {
      sum += list[j];
      k++;
    }
    return sum / k;
  };
  const loud = Array.from({ length: n }, (_, i) => {
    let sum = 0;
    for (let f = a.beatF[i]; f < a.beatF[i + 1]; f++) sum += a.loud[f];
    return Math.max(0, Math.min(1, (sum / Math.max(1, a.beatF[i + 1] - a.beatF[i]) - lo) / (hi - lo || 1)));
  });
  const pitch = Array.from({ length: n }, (_, i) => {
    let sum = 0,
      all = 1e-9;
    for (let f = a.beatF[i]; f < a.beatF[i + 1]; f++)
      for (let b = 8; b < 19; b++) {
        const e = a.bands[f * BANDS + b] ** 2;
        sum += e * b;
        all += e;
      }
    return sum / all;
  });

  // Louder parts put obstacles closer together, and so does getting further into the song.
  const actions = new Map<number, Block['kind'] | 'dodge'>();
  let next = Math.max(8, a.downbeat);
  for (let i = next; i < n - 3; i++) {
    const L = over(loud, i, 2) + 0.3 * (i / n - 0.4) + (level === 'hard' ? 0.2 : 0);
    let step = L < 0.35 ? 8 : L < 0.65 ? 4 : 2;
    while (step * a.period < REACT[level]) step *= 2;
    const drops = moments.map((m) => a.beats[i] - m); // the last breath before a drop is empty
    if (
      i < next ||
      (i - a.downbeat) % Math.min(step, 4) ||
      drops.some((d) => d > -3.5 * a.period && d < 1.5 * a.period)
    )
      continue;
    const r = rnd();
    actions.set(i, r < 0.34 ? 'low' : r < 0.56 ? 'high' : 'dodge');
    next = i + step;
  }
  // The safe line leans left for low notes and right for high ones. It never moves onto an obstacle's own beat.
  let lane = 0,
    moved = 0;
  for (let i = 0; i < n; i++) {
    const near = over(pitch, i, 8),
      spread =
        Math.sqrt(
          over(
            pitch.map((p, j) => (Math.abs(j - i) < 9 ? (p - near) ** 2 : 0)),
            i,
            8,
          ),
        ) || 1,
      z = (over(pitch, i, 1) - near) / spread;
    const want = z > 0.3 ? 1 : z < -0.3 ? -1 : 0;
    if (want !== lane && i - moved >= 2 && !actions.has(i)) {
      lane += Math.sign(want - lane);
      moved = i;
    }
    path.push(lane);
  }
  for (const [i, kind] of actions) {
    const t = a.beats[i],
      safe = path[i],
      others = [-1, 0, 1].filter((l) => l !== safe);
    if (kind === 'dodge') {
      const both = rnd() < 0.5,
        one = Math.floor(rnd() * 2);
      others.forEach((l, k) => {
        if (both || k === one) blocks.push({ t, lane: l, kind: 'full' });
      });
    } else {
      blocks.push({ t, lane: safe, kind });
      others.forEach((l) => {
        const r = rnd();
        if (r < 0.8) blocks.push({ t, lane: l, kind: r < 0.4 ? 'full' : kind });
      });
    }
  }
  for (let i = 2; i < n - 1; i++) {
    const y = (kind?: string) => (kind === 'low' ? 2.3 : kind === 'high' ? 0.55 : 0.95);
    notes.push({ t: a.beats[i], x: path[i], y: y(actions.get(i)) });
    if (loud[i] < 0.3) continue;
    const by = [actions.get(i), actions.get(i + 1)]; // halfway to or from a jump the notes are on their way up or down
    notes.push({
      t: (a.beats[i] + a.beats[i + 1]) / 2,
      x: (path[i] + path[i + 1]) / 2,
      y: by.includes('low') && a.period < 0.75 ? 1.55 : 0.95,
    });
  }
  // Equipment. A jetpack waits on every big drop. In between, loud parts have shields and calmer ones magnets, one lane away from the safe line.
  const gear: Gear[] = [],
    after = (i: number, seconds: number) =>
      Math.min(n - 1, i + 4 * Math.max(1, Math.round(seconds / a.period / 4)));
  for (const m of moments) {
    const i = a.beats.indexOf(m);
    if (i > 0 && i < n - 8)
      gear.push({ t: m, lane: path[i], kind: 'jetpack', until: a.beats[after(i, 7.5)] });
  }
  let last = 0;
  const quiet = (i: number) => [-2, -1, 0, 1, 2].every((k) => !actions.has(i + k));
  for (let i = 8; i < n - 12; i++) {
    const t = a.beats[i],
      far = (g: Gear) => t < g.t - 11 || t > g.until + 4;
    if (t < last + 17 || !quiet(i) || path[i] !== path[i + 1] || !gear.every(far)) continue;
    const kind = over(loud, i + 8, 8) > 0.62 ? 'shield' : 'magnet';
    gear.push({
      t,
      lane: path[i] ? 0 : rnd() < 0.5 ? -1 : 1,
      kind,
      until: a.beats[after(i, kind === 'shield' ? 18 : 9)],
    });
    last = t;
  }
  gear.sort((p, q) => p.t - q.t);
  // What it adds: a line of notes in the air for the jetpack, and notes in the other lanes for the magnet.
  gear.forEach((g, k) => {
    for (
      let i = a.beats.indexOf(g.t) + 1;
      g.kind !== 'shield' && i < n && a.beats[i] < g.until - (g.kind === 'jetpack' ? 0.7 : 0);
      i++
    )
      for (const half of [0, 0.5]) {
        const t = a.beats[i] + half * (a.beats[i + 1] - a.beats[i]),
          x = path[i] + half * ((path[i + 1] ?? path[i]) - path[i]);
        if (g.kind === 'jetpack') notes.push({ t, x, y: FLY + 0.95, of: k });
        else if (!half)
          for (const l of [-1, 0, 1]) if (l !== path[i]) notes.push({ t, x: l, y: 0.95, of: k });
      }
  });
  return {
    blocks: blocks.sort((p, q) => p.t - q.t),
    notes: notes.sort((p, q) => p.t - q.t),
    path,
    gear,
    beats: a.beats,
  };
}

export const SLIDE = 0.55;
const HIGH = 1.9,
  RISE = 0.29,
  PULL = (2 * HIGH) / RISE ** 2,
  SLACK = 0.08,
  TRUCK = 3.2; // jump height, time to the top, gravity, how early or late still counts, and how long a full obstacle is

export class Run {
  lane = 0;
  x = 0;
  y = 0;
  slide = 0;
  score = 0;
  streak = 0;
  longest = 0;
  got = new Set<number>();
  hits: number[] = []; // which notes, and when it went wrong
  onNote?: (i: number) => void;
  onHit?: (i: number) => void;
  onClear?: (i: number) => void;
  onGear?: (i: number) => void;
  worn = new Map<Gear['kind'], Gear>();
  taken = new Set<number>();
  seen = 0;
  flying = false; // seen: notes that were within reach
  onLand?: (hard: number) => void;
  onBump?: () => void;
  onSaved?: (i: number) => void;
  private up = 0;
  private push = 0;
  private was = 0;
  private wish = 0;
  private b = 0;
  private k = 0;
  private safe = -1;
  private fine = new Set<number>();
  private met = new Set<number>();
  constructor(readonly track: Track) {}
  get times() {
    return 1 + Math.min(3, Math.floor(this.streak / 25));
  } // a long streak is worth up to four times as much

  side(d: number) {
    this.was = this.lane;
    this.lane = Math.max(-1, Math.min(1, this.lane + d));
  }
  jump() {
    if (this.flying) return;
    if (this.y < 0.3) {
      this.up = (2 * HIGH) / RISE;
      this.y = Math.max(this.y, 0.01);
      this.slide = this.wish = 0;
    } else this.wish = 0.16;
  } // pressed a moment too early: jump on landing
  duck() {
    if (this.flying) return;
    if (this.y > 0) this.up = -22;
    this.slide = SLIDE;
    this.wish = 0;
  }

  step(t: number, dt: number) {
    const n = Math.max(1, Math.ceil(dt * 240)),
      h = dt / n,
      stiff = this.y > 0.1 ? 330 : 420; // small steps, so it moves the same at any frame rate, and steers a little softer in the air
    for (let k = 0; k < n; k++) {
      this.push += ((this.lane - this.x) * stiff - this.push * 34) * h;
      this.x += this.push * h;
    }
    const { blocks, notes, gear } = this.track;
    gear.forEach((g, i) => {
      if (this.taken.has(i) || Math.abs(t - g.t) > 0.09 || Math.abs(this.x - g.lane) > 0.6 || this.y > 2.6)
        return;
      this.taken.add(i);
      this.worn.set(g.kind, g);
      this.onGear?.(i);
    });
    for (const [kind, g] of this.worn) if (t > g.until) this.worn.delete(kind);
    const pack = this.worn.has('jetpack');
    if (pack) {
      this.flying = true;
      this.slide = this.up = 0;
      this.y += (FLY - this.y) * (1 - Math.exp(-dt * 7));
    } else if (this.flying) {
      this.y -= dt * 4.6;
      if (this.y <= 0) {
        this.y = 0;
        this.flying = false;
      }
    }
    if (this.flying)
      this.safe = t + 1; // time to look around after landing
    else
      for (let k = 0; k < n && (this.y > 0 || this.up > 0); k++) {
        // up slowly, a moment of hang at the top, down faster
        const g = PULL * (Math.abs(this.up) < 3 ? 0.62 : this.up > 0 ? 1 : 1.6);
        this.y += this.up * h - (g * h * h) / 2;
        this.up -= g * h;
        if (this.y <= 0) {
          this.onLand?.(Math.min(1, -this.up / 20));
          this.y = this.up = 0;
          if (this.wish > 0) this.jump();
        }
      }
    this.wish = Math.max(0, this.wish - dt);
    if (this.y === 0) this.slide = Math.max(0, this.slide - dt);
    for (let i = this.b; i < blocks.length && blocks[i].t - SLACK <= t; i++) {
      const c = blocks[i];
      if (this.met.has(i)) continue;
      if (t < this.safe) {
        this.met.add(i);
        continue;
      }
      const mine = Math.abs(this.x - c.lane) < 0.55;
      if ((mine && c.kind === 'low' && this.y > 0.6) || (mine && c.kind === 'high' && this.slide > 0))
        this.fine.add(i);
      if (c.kind === 'full' && !mine && t > c.t) {
        // beside it: its side is solid, so steering into it throws you back
        if (t > when(along(c.t) + TRUCK)) {
          this.met.add(i);
          continue;
        }
        if (this.lane === c.lane && Math.abs(this.x - c.lane) < 0.75) {
          this.lane = this.was === c.lane ? Math.sign(this.x - c.lane) + c.lane : this.was;
          this.push = Math.sign(this.x - c.lane) * 9;
          this.onBump?.();
        }
        continue;
      }
      if (t < c.t + SLACK) {
        if (!mine && t >= c.t) this.met.add(i);
        continue;
      } // you were beside it when it passed
      this.met.add(i);
      if (this.fine.has(i)) {
        this.score += 25 * this.times;
        this.onClear?.(i);
      } else if (mine && this.worn.delete('shield')) {
        this.safe = t + 0.6;
        this.onSaved?.(i);
      } else if (mine) {
        this.streak = 0;
        this.hits.push(c.t);
        this.onHit?.(i);
      }
    }
    while (this.b < blocks.length && this.met.has(this.b)) this.b++;
    const pull = this.worn.has('magnet') ? 0.16 : 0;
    for (; this.k < notes.length && notes[this.k].t - pull <= t; this.k++) {
      const c = notes[this.k],
        high = c.y > FLY;
      if ((c.of !== undefined && !this.taken.has(c.of)) || high !== (this.flying && this.y > 1.5)) continue;
      this.seen++;
      if (
        !pull &&
        (Math.abs(this.x - c.x) > 0.6 || Math.abs(this.y + (this.slide > 0 ? 0.5 : 0.95) - c.y) > 1.35)
      )
        continue;
      this.got.add(this.k);
      this.streak++;
      this.longest = Math.max(this.longest, this.streak);
      this.score += 10 * this.times;
      this.onNote?.(this.k);
    }
  }
}
