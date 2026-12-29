import { expect, test } from 'vitest';
import { analyse, findMoments } from '../src/analysis';
import { printOf } from '../src/prints';
import { makeTrack, Run } from '../src/run';
import { journey, KINDS } from '../src/journey';
import { along, setPace, when } from '../src/kit';
import { band, beatsOf, clicks, groove } from './clicks';

const close = (t: number, list: number[], by = 0.05) => list.some((q) => Math.abs(q - t) < by),
  share = (list: number[], ref: number[], by?: number) =>
    list.filter((t) => close(t, ref, by)).length / list.length;

test.each([84, 120, 143])('%i bpm: tempo and beats', (bpm) => {
  const x = clicks(bpm, 40),
    a = analyse(x, 44100),
    step = 60 / bpm;
  expect(Math.abs(a.bpm - bpm)).toBeLessThan(0.3);
  for (const t of a.beats.slice(2, -2)) {
    const p = (t - 0.5) / step;
    expect(Math.abs(p - Math.round(p)) * step).toBeLessThan(0.025);
  }
});

test('the big moment is where the song gets loud', () => {
  const at = 0.5 + 64 * 0.5; // beat 64 at 120 bpm
  const a = analyse(clicks(120, 60, 44100, at), 44100);
  expect(Math.abs(findMoments(a)[0] - at)).toBeLessThan(0.05);
});

test.each([70, 96, 130, 175])('%i bpm: every obstacle can be passed, and the notes show how', (bpm) => {
  const a = analyse(clicks(bpm, 60, 44100, 30), 44100),
    track = makeTrack(a, [30]),
    times = [...new Set(track.blocks.map((b) => b.t))];
  for (const level of ['easy', 'hard'] as const) {
    const n = new Set(makeTrack(a, [30], level).blocks.map((b) => b.t)).size;
    expect(level === 'easy' ? n <= times.length : n >= times.length).toBe(true);
  }
  expect(times.length).toBeGreaterThan(5);
  expect(makeTrack(a, [30])).toEqual(track);
  times.slice(1).forEach((t, i) => expect(t - times[i]).toBeGreaterThan(0.8));
  track.path.slice(1).forEach((l, i) => expect(Math.abs(l - track.path[i])).toBeLessThanOrEqual(1));
  // A perfect player: follows the notes, and jumps or slides just before each obstacle in the way.
  const run = new Run(track),
    hits: number[] = [];
  run.onHit = (i) => hits.push(i);
  const done = new Set<number>();
  for (let t = 0; t < a.duration; t += 1 / 60) {
    const beat = a.beats.findLastIndex((b) => b <= t + 0.16);
    run.lane = track.path[Math.max(0, Math.min(track.path.length - 1, beat))];
    track.blocks.forEach((b, i) => {
      if (!done.has(i) && b.lane === run.lane && b.t - t < 0.27 && b.t > t) {
        done.add(i);
        if (b.kind === 'low') run.jump();
        if (b.kind === 'high') run.duck();
      }
    });
    run.step(t, 1 / 60);
  }
  expect(hits).toEqual([]);
  expect(run.hits).toEqual([]);
  expect(run.got.size / run.seen).toBeGreaterThan(0.97);
  // Someone who never touches a key does get hit.
  const still = new Run(track);
  let bumps = 0;
  still.onHit = () => bumps++;
  for (let t = 0; t < a.duration; t += 1 / 60) still.step(t, 1 / 60);
  expect(bumps).toBeGreaterThan(0);
});

test('any song has a shape, even a very short or silent one', () => {
  for (const x of [clicks(120, 6), clicks(90, 60), new Float32Array(44100 * 20)]) {
    const p = printOf(analyse(x, 44100), 1);
    expect(p.loud).toMatch(/^[0-9a-z]{420}$/);
    expect(p.bpm).toBeGreaterThan(0);
  }
});

test('you keep getting faster, and distance and time agree', () => {
  for (const seconds of [24, 180, 600]) {
    setPace(seconds);
    let last = 0;
    for (let t = 1; t < seconds; t += 7) {
      expect(when(along(t))).toBeCloseTo(t, 4);
      const v = along(t) - along(t - 1);
      expect(v).toBeGreaterThan(last);
      expect(v).toBeLessThan(24);
      last = v;
    }
  }
  expect(when(along(-3))).toBeCloseTo(-3, 6);
});

test('a song is split into parts that cover all of it, and never visits a place twice before it has to', () => {
  const x = clicks(120, 120, 44100, 60),
    a = analyse(x, 44100),
    parts = journey(a);
  expect(parts[0].from).toBe(0);
  expect(parts[parts.length - 1].to).toBe(a.duration);
  expect(parts.length).toBeGreaterThan(1);
  parts.slice(1).forEach((p, i) => {
    expect(p.from).toBe(parts[i].to);
    expect(p.to - p.from).toBeGreaterThan(8);
  });
  expect(new Set(parts.map((p) => p.kind)).size).toBe(Math.min(parts.length, KINDS.length));
  expect(journey(a)).toEqual(parts);
  expect(journey(a, 'snow').every((p) => p.kind === 'snow')).toBe(true);
});

test('equipment: the jetpack flies over everything, a shield takes one hit, a magnet reaches every lane', () => {
  const at = (kind: 'jetpack' | 'magnet' | 'shield') => ({
    blocks: [
      { t: 3, lane: 0, kind: 'full' as const },
      { t: 6, lane: 0, kind: 'full' as const },
    ],
    notes: [{ t: 2, x: 1, y: 0.95 }],
    path: [0],
    beats: [0, 1],
    gear: [{ t: 1, lane: 0, kind, until: 4 }],
  });
  const play = (kind: 'jetpack' | 'magnet' | 'shield') => {
    setPace(60);
    const run = new Run(at(kind));
    for (let t = 0; t < 7; t += 1 / 60) run.step(t, 1 / 60);
    return run;
  };
  expect(play('jetpack').hits).toEqual([6]);
  expect(play('shield').hits).toEqual([6]);
  expect(play('magnet').hits).toEqual([3, 6]);
  expect(play('magnet').got.size).toBe(1);
  expect(play('shield').got.size).toBe(0);
});

test('the side of a full obstacle is solid, and an early jump still counts', () => {
  setPace(60);
  const run = new Run({
    blocks: [{ t: 1, lane: 1, kind: 'full' }],
    notes: [],
    path: [0],
    beats: [0, 1],
    gear: [],
  });
  let bumps = 0;
  run.onBump = () => bumps++;
  for (let t = 0; t < 1.6; t += 1 / 60) {
    if (Math.abs(t - 1.05) < 0.008) run.side(1);
    run.step(t, 1 / 60);
  }
  expect(bumps).toBe(1);
  expect(run.lane).toBe(0);
  expect(Math.abs(run.x)).toBeLessThan(0.05);
  expect(run.hits).toEqual([]);
  run.jump();
  let t = 2,
    again = 0;
  for (; t < 3; t += 1 / 60) {
    run.step(t, 1 / 60);
    if (!again && t > 2.3 && run.y > 0 && run.y < 0.7) {
      run.jump();
      again = 1;
    } else if (again && run.y > 1.5) again = 2;
  }
  expect(again).toBe(2);
});

test('jumps are the same height and length on slow and fast computers', () => {
  const jump = (fps: number) => {
    const run = new Run({ blocks: [], notes: [], path: [0], beats: [0, 1], gear: [] });
    run.jump();
    let top = 0,
      t = 0;
    do {
      t += 1 / fps;
      run.step(t, 1 / fps);
      top = Math.max(top, run.y);
    } while (run.y > 0);
    return { top, t };
  };
  const slow = jump(24),
    fast = jump(144);
  expect(Math.abs(slow.top - fast.top)).toBeLessThan(0.12);
  expect(Math.abs(slow.t - fast.t)).toBeLessThan(0.045);
  expect(fast.top).toBeGreaterThan(1.7);
  expect(fast.t).toBeLessThan(0.7);
});

test('a kick, a snare and a note are told apart', () => {
  const beats = beatsOf(() => 110, 40),
    notes = beats.map((t, i) => ({
      t: t + (60 / 110) * 0.75,
      k: 'note' as const,
      hz: [330, 392, 440, 523][i % 4],
    })),
    a = analyse(band([...groove(beats), ...notes], 40), 44100);
  const at = (list: number[], k: 'kick' | 'snare' | 'tone') => {
    const found = list
      .filter((t) => t > 3)
      .map((t) => a.hits.find((h) => Math.abs(h.t - t) < 0.04)?.[k] ?? 0);
    return found.reduce((x, y) => x + y, 0) / found.length;
  };
  const kicks = beats.filter((_, i) => i % 4 === 0),
    snares = beats.filter((_, i) => i % 2),
    tones = notes.map((n) => n.t);
  expect(at(kicks, 'kick')).toBeGreaterThan(0.7);
  expect(at(kicks, 'kick')).toBeGreaterThan(at(kicks, 'snare') + 0.3);
  expect(at(snares, 'snare')).toBeGreaterThan(0.7);
  expect(at(snares, 'kick')).toBeLessThan(0.3);
  expect(at(tones, 'tone')).toBeGreaterThan(0.7);
  expect(at(tones, 'snare')).toBeLessThan(0.2);
});

test('fast songs, waltzes and songs that change speed are followed', () => {
  const fast = beatsOf(() => 174, 50);
  expect(share(fast.slice(8), analyse(band(groove(fast), 50), 44100).beats)).toBeGreaterThan(0.95);
  const waltz = beatsOf(() => 140, 50),
    a = analyse(band(groove(waltz, 3), 50), 44100),
    starts = a.beats.filter((t, i) => a.pos[i] === 0 && t > 5);
  expect(a.meter).toBe(3);
  expect(
    share(
      starts,
      waltz.filter((_, i) => i % 3 === 0),
    ),
  ).toBeGreaterThan(0.9);
  const two = beatsOf((t) => (t < 40 ? 95 : 130), 80);
  expect(share(two.slice(8), analyse(band(groove(two), 80), 44100).beats)).toBeGreaterThan(0.95);
});

test.each([
  ['thirds', [0, 1 / 3, 2 / 3], 3],
  ['quarters', [0, 0.25, 0.5, 0.75], 4],
] as const)('beats that divide into %s: notes are where the sound is', (_, hats, split) => {
  const beats = beatsOf(() => 104, 60),
    sounds = groove(beats, 4, [...hats]).map((s) => (s.k === 'hat' ? { ...s, v: 2.5 } : s)),
    a = analyse(band(sounds, 60), 44100),
    real = sounds.map((s) => s.t);
  expect(a.split.filter((x) => x === split).length / a.split.length).toBeGreaterThan(0.9);
  const count = (level: 'easy' | 'normal' | 'hard') => {
    const { notes } = makeTrack(a, [], level),
      times = [...new Set(notes.filter((n) => n.of === undefined).map((n) => n.t))];
    expect(share(times, real, 0.03)).toBeGreaterThan(0.97);
    return times.length;
  };
  const [easy, normal, hard] = [count('easy'), count('normal'), count('hard')];
  expect(easy).toBeLessThan(normal);
  expect(normal).toBeLessThanOrEqual(hard);
});

test('kicks are jumped and snares are slid under', () => {
  const beats = beatsOf(() => 100, 60),
    sounds = groove(beats),
    { blocks } = makeTrack(analyse(band(sounds, 60), 44100), []),
    of = (k: string) => sounds.filter((s) => s.k === k).map((s) => s.t);
  const low = blocks.filter((b) => b.kind === 'low').map((b) => b.t),
    high = blocks.filter((b) => b.kind === 'high').map((b) => b.t);
  expect(low.length).toBeGreaterThan(3);
  expect(high.length).toBeGreaterThan(3);
  expect(share(low, of('kick'))).toBeGreaterThan(0.8);
  expect(share(high, of('snare'))).toBeGreaterThan(0.8);
});

test('a song that never changes has no big moment, and can still be played', () => {
  const a = analyse(band(groove(beatsOf(() => 120, 60)), 60), 44100);
  expect(findMoments(a)).toEqual([]);
  expect(makeTrack(a, []).blocks.length).toBeGreaterThan(5);
});
