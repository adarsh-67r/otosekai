// Song analysis: tempo, beats, loudness, brightness and the biggest moments.
const HOP = 512,
  WIN = 1024;
export const BANDS = 24;

export type Song = ReturnType<typeof analyse>;
export type Facts = { bpm: number; rms: number; brightness: number; attack: number; bass: number };

function fftMag(re: Float32Array, im: Float32Array, n: number) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const t = re[i];
      re[i] = re[j];
      re[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos((-2 * Math.PI * k) / len),
        s = Math.sin((-2 * Math.PI * k) / len);
      for (let i = k; i < n; i += len) {
        const j = i + half,
          r = re[j] * c - im[j] * s,
          q = re[j] * s + im[j] * c;
        re[j] = re[i] - r;
        im[j] = im[i] - q;
        re[i] += r;
        im[i] += q;
      }
    }
  }
}

// One thing you hear start, and how much of it is a kick, a snare, a high sound or a note, each 0 to 1.
export type Hit = {
  t: number;
  f: number;
  force: number;
  kick: number;
  snare: number;
  high: number;
  tone: number;
  pitch: number;
};
export const SOUNDS = ['kick', 'snare', 'high', 'tone'] as const;

// A hit is a peak in the onsets. What it is shows a moment later: a kick leaves lows, a snare leaves noise everywhere,
// a hi-hat only highs, and a note a few bands and not the rest.
function findHits(
  bands: Float32Array,
  flat: Float32Array,
  frames: number,
  fps: number,
  time: (f: number) => number,
) {
  const at: number[] = [],
    gap = Math.max(3, Math.round(fps * 0.05));
  for (let f = gap; f < frames - gap - 2; f++) {
    if (flat[f] < 0.9) continue;
    let top = true;
    for (let d = 1; d <= gap && top; d++) top = flat[f] >= flat[f - d] && flat[f] > flat[f + d];
    if (top) at.push(f);
  }
  const raw = at.map((f) => {
    const rise = Array.from({ length: BANDS }, (_, b) => {
      const v = (g: number) => bands[g * BANDS + b];
      return Math.max(0, (v(f + 1) + v(f + 2) + v(f + 3)) / 3 - (v(f - 2) + v(f - 3)) / 2);
    });
    const mean = (a: number, b: number) => rise.slice(a, b).reduce((x, y) => x + y, 0) / (b - a),
      noise = Math.min(mean(7, 13), mean(13, 18), mean(18, 23)),
      middle = rise.slice(7, 18);
    return {
      kick: Math.max(0, mean(0, 5) - 0.5 * mean(6, 8)), // the body of a snare sits just above a kick
      snare: noise,
      high: Math.max(0, mean(19, 24) - 0.6 * mean(7, 16)),
      tone: Math.max(0, Math.max(...middle) - 1.5 * noise),
      pitch: middle.indexOf(Math.max(...middle)) / (middle.length - 1),
    };
  });
  // Each sound is measured against the strong ones of its own kind in this song.
  const full = Object.fromEntries(
    SOUNDS.map((k) => {
      const v = raw.map((r) => r[k]).sort((p, q) => p - q);
      return [k, Math.max(0.35, v[Math.floor(v.length * 0.9)] || 0)];
    }),
  ) as Record<(typeof SOUNDS)[number], number>;
  const strong = at.map((f) => flat[f]).sort((p, q) => p - q),
    most = strong[Math.floor(strong.length * 0.9)] || 1;
  return at.map((f, i): Hit => {
    const of = (k: (typeof SOUNDS)[number]) => Math.min(1, raw[i][k] / full[k]);
    return {
      t: time(f),
      f,
      force: Math.min(1, flat[f] / most),
      kick: of('kick'),
      snare: of('snare'),
      high: of('high'),
      tone: of('tone'),
      pitch: raw[i].pitch,
    };
  });
}

// mono: Float32Array of samples
export function analyse(mono: Float32Array, sr: number) {
  const fps = sr / HOP,
    frames = Math.floor((mono.length - WIN) / HOP);
  const bands = new Float32Array(frames * BANDS),
    rms = new Float32Array(frames);
  const centroid = new Float32Array(frames),
    onset = new Float32Array(frames),
    low = new Float32Array(frames),
    chroma = new Float32Array(frames * 12);
  const hann = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIN));
  const binHz = sr / WIN,
    bandOf = new Int8Array(WIN / 2);
  for (let b = 1; b < WIN / 2; b++)
    bandOf[b] = Math.max(
      0,
      Math.min(BANDS - 1, Math.floor((BANDS * Math.log((b * binHz) / 40)) / Math.log(12000 / 40))),
    );
  const re = new Float32Array(WIN),
    im = new Float32Array(WIN);
  for (let f = 0; f < frames; f++) {
    let e = 0;
    for (let i = 0; i < WIN; i++) {
      const s = mono[f * HOP + i];
      e += s * s;
      re[i] = s * hann[i];
      im[i] = 0;
    }
    rms[f] = Math.sqrt(e / WIN);
    fftMag(re, im, WIN);
    let num = 0,
      den = 1e-9;
    for (let b = 1; b < WIN / 2; b++) {
      const m = Math.hypot(re[b], im[b]);
      num += m * b * binHz;
      den += m;
      const at = f * BANDS + bandOf[b];
      if (m > bands[at]) bands[at] = m;
    }
    centroid[f] = num / den;
    for (let b = 0; b < BANDS; b++) {
      const at = f * BANDS + b;
      bands[at] = Math.log1p(bands[at]);
      const d = f ? bands[at] - bands[at - BANDS] : 0;
      if (d > 0) {
        onset[f] += d;
        if (b < 6) low[f] += d;
      }
    }
  }

  // Which of the twelve notes are sounding, C first. Telling notes apart takes a longer look at the sound.
  const LONG = 4096,
    wide = new Float32Array(LONG),
    zero = new Float32Array(LONG),
    note = Int8Array.from({ length: LONG / 2 }, (_, b) => {
      const hz = (b * sr) / LONG;
      return hz < 200 || hz > 2400 ? -1 : (((Math.round(12 * Math.log2(hz / 440)) + 9) % 12) + 12) % 12;
    });
  for (let f = 0; f < frames; f += 4) {
    const from = Math.max(0, Math.min(mono.length - LONG, f * HOP - LONG / 2));
    if (from + LONG > mono.length) break;
    for (let i = 0; i < LONG; i++) {
      wide[i] = mono[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / LONG));
      zero[i] = 0;
    }
    fftMag(wide, zero, LONG);
    for (let b = 1; b < LONG / 2; b++)
      if (note[b] >= 0) {
        const m = Math.hypot(wide[b], zero[b]);
        for (let k = f; k < Math.min(frames, f + 4); k++) chroma[k * 12 + note[b]] += m;
      }
  }

  // Remove slow drift, so quiet passages still have usable beats.
  const flat = new Float32Array(frames),
    r = Math.round(fps * 0.5);
  let sum = 0,
    sumSq = 0;
  for (let f = -r; f < frames; f++) {
    if (f + r < frames) {
      sum += onset[f + r];
      sumSq += onset[f + r] ** 2;
    }
    if (f - r - 1 >= 0) {
      sum -= onset[f - r - 1];
      sumSq -= onset[f - r - 1] ** 2;
    }
    if (f < 0) continue;
    const n = Math.min(frames - 1, f + r) - Math.max(0, f - r) + 1,
      mean = sum / n;
    flat[f] = Math.max(0, onset[f] - mean) / (Math.sqrt(Math.max(0, sumSq / n - mean * mean)) + 0.3);
  }

  // Tempo: strongest repeat in the onsets, gently preferring ~115 BPM.
  const ac = (lag: number) => {
    let s = 0;
    const i = Math.floor(lag),
      t = lag - i;
    for (let f = 0; f + i + 1 < frames; f++) s += flat[f] * (flat[f + i] * (1 - t) + flat[f + i + 1] * t);
    return s / (frames - i);
  };
  let period = 0,
    best = -1;
  for (let bpm = 60; bpm <= 190; bpm += 0.5) {
    const lag = (60 * fps) / bpm;
    const score =
      (ac(lag) + 0.5 * ac(2 * lag) + 0.5 * ac(4 * lag)) * Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.8) ** 2);
    if (score > best) {
      best = score;
      period = lag;
    }
  }

  // Refine: over 16, then 64 beats a small tempo error becomes a big, easy to see one.
  for (const [span, step] of [
    [16, 0.00025],
    [64, 0.00005],
  ]) {
    if (span * period > frames / 2) break; // too short a song to see that far
    const rough = period;
    best = -1;
    for (let k = -40; k <= 40; k++) {
      const lag = rough * (1 + k * step),
        c = ac(span * lag);
      if (c > best) {
        best = c;
        period = lag;
      }
    }
  }

  // The tempo along the song. It stays at the one found above unless a stretch clearly goes at another speed.
  const pace = new Float32Array(frames).fill(period);
  {
    const look = Math.round(fps * 12),
      hop = Math.round(fps * 3),
      states = Array.from({ length: 33 }, (_, i) => 1.02 ** (i - 16)),
      spots = Math.max(1, Math.ceil((frames - look) / hop) + 1);
    const back: number[][] = [];
    let total = states.map(() => 0);
    for (let w = 0; w < spots; w++) {
      const f0 = Math.max(0, Math.min(w * hop, frames - look)),
        f1 = Math.min(frames, f0 + look);
      const like = (lag: number) => {
        let s = 0,
          e = 1e-9;
        const i = Math.floor(lag),
          t = lag - i;
        for (let f = f0; f + i + 1 < f1; f++) {
          s += flat[f] * (flat[f + i] * (1 - t) + flat[f + i + 1] * t);
          e += flat[f] ** 2;
        }
        return s / e;
      };
      const from: number[] = [];
      total = states.map((k, j) => {
        let top = -1e9,
          at = 0;
        total.forEach((t, i) => {
          const v = t - Math.min(1.5, 0.12 * Math.abs(i - j));
          if (v > top) {
            top = v;
            at = i;
          }
        });
        from.push(at);
        const lag = period * k;
        return top + like(lag) + 0.5 * like(2 * lag) + 0.5 * like(4 * lag) + (j === 16 ? 0.05 : 0);
      });
      back.push(from);
    }
    let j = total.indexOf(Math.max(...total));
    for (let w = spots - 1; w >= 0; w--) {
      if (Math.abs(j - 16) > 2) {
        const mid = w * hop + look / 2;
        for (
          let f = Math.max(0, w ? Math.round(mid - hop / 2) : 0);
          f < (w === spots - 1 ? frames : Math.min(frames, mid + hop / 2));
          f++
        )
          pace[f] = period * states[j];
      }
      j = back[w][j];
    }
  }

  // Beats: dynamic programming (Ellis 2007), best chain of onsets near one period apart.
  const follow = () => {
    const score = new Float32Array(frames),
      prev = new Int32Array(frames).fill(-1);
    for (let f = 0; f < frames; f++) {
      let b = 0,
        p = -1;
      const P = pace[f];
      for (let g = Math.max(0, Math.round(f - 2 * P)); g <= f - P / 2; g++) {
        const s = score[g] - 1000 * Math.log((f - g) / P) ** 2;
        if (s > b) {
          b = s;
          p = g;
        }
      }
      score[f] = flat[f] + b;
      prev[f] = p;
    }
    let end = frames - 1;
    for (let f = Math.max(0, Math.floor(frames - pace[frames - 1])); f < frames; f++)
      if (score[f] > score[end]) end = f;
    const list: number[] = [];
    for (let f = end; f >= 0; f = prev[f]) list.push(f);
    return list.reverse();
  };
  const hits = findHits(bands, flat, frames, fps, (f) => (f * HOP + WIN / 2) / sr);
  let beatF = follow();
  // A drum on every beat and another halfway between all of them: the song really goes twice as fast.
  const drum = new Float32Array(frames);
  for (const h of hits)
    for (let d = -3; d <= 3; d++) drum[h.f + d] = Math.max(drum[h.f + d], h.kick, h.snare);
  const share = (at: number) => {
    let n = 0;
    for (let i = 0; i + 1 < beatF.length; i++)
      if (drum[Math.round(beatF[i] + at * (beatF[i + 1] - beatF[i]))] > 0.35) n++;
    return n / Math.max(1, beatF.length - 1);
  };
  if ((60 * fps) / period < 98 && share(0) > 0.7 && share(0.5) > 0.7 && share(0.25) + share(0.75) < 0.5) {
    period /= 2;
    for (let f = 0; f < frames; f++) pace[f] /= 2;
    beatF = follow();
  }
  // + WIN/2: a frame describes the sound at its middle
  const beats = beatF.map((f) => (f * HOP + WIN / 2) / sr);

  // Where each beat stands in its bar, 0 first. New bars have a kick and a new chord; a bar can be cut short.
  const turn = beatF.map((f, i) => {
    if (!i || i + 1 >= beatF.length) return 0;
    const sums = [Array<number>(12).fill(0), Array<number>(12).fill(0)];
    for (let g = beatF[i - 1]; g < beatF[i + 1]; g++)
      for (let c = 0; c < 12; c++) sums[g < f ? 0 : 1][c] += chroma[g * 12 + c];
    const [x, y] = sums.map((v) => Math.hypot(...v) || 1);
    return 1 - sums[0].reduce((s, v, c) => s + (v / x) * (sums[1][c] / y), 0);
  });
  const attack = beatF.map((f) => {
    let s = 0;
    for (let d = -2; d <= 2; d++) s += low[f + d] || 0;
    return s;
  });
  const even = (v: number[]) => {
    const m = v.reduce((x, y) => x + y, 0) / v.length,
      sd = Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / v.length) || 1;
    return v.map((x) => Math.max(-2, Math.min(2, (x - m) / sd)));
  };
  const [bass, chord] = [even(attack), even(turn)],
    first = bass.map((x, i) => x + 0.7 * chord[i]);
  const fit = (m: number) =>
    Math.max(
      ...Array.from({ length: m }, (_, p) => {
        let s = 0,
          n = 0;
        for (let i = p; i < first.length; i += m) {
          s += first[i];
          n++;
        }
        return s / Math.sqrt(n || 1);
      }),
    );
  const meter = fit(3) > 1.25 * fit(4) + 2 ? 3 : 4;
  const pos: number[] = [];
  {
    const CUT = 12,
      back: number[][] = [];
    let total = Array<number>(meter).fill(0);
    for (const x of first) {
      const top = total.indexOf(Math.max(...total)),
        from: number[] = [];
      total = total.map((_, p) => {
        const was = (p + meter - 1) % meter,
          jump = total[top] - CUT > total[was];
        from.push(jump ? top : was);
        return (jump ? total[top] - CUT : total[was]) + (p ? 0 : x);
      });
      back.push(from);
    }
    let p = total.indexOf(Math.max(...total));
    for (let i = first.length - 1; i >= 0; i--) {
      pos[i] = p;
      p = back[i][p];
    }
  }
  const downbeat = Math.max(0, pos.indexOf(0));

  // Whether each beat divides into three or four, from where the hits around it fall.
  const thirds = beatF.map(() => 0);
  {
    let i = 0;
    for (const h of hits) {
      while (i + 1 < beatF.length && beatF[i + 1] <= h.f) i++;
      if (i + 1 >= beatF.length || h.f < beatF[i]) continue;
      const u = (h.f - beatF[i]) / (beatF[i + 1] - beatF[i]),
        near = (list: number[]) => Math.min(...list.map((q) => Math.abs(u - q)));
      if (near([0, 1]) < 0.12) continue;
      thirds[i] += h.force * (near([1 / 3, 2 / 3]) < near([0.25, 0.5, 0.75]) ? 1 : -1);
    }
  }
  const split = thirds.map((_, i) => {
    let s = 0;
    for (let j = Math.max(0, i - 8); j < Math.min(thirds.length, i + 9); j++) s += thirds[j];
    return s > 0 ? 3 : 4;
  });

  const mean = (a: Float32Array) => a.reduce((x, y) => x + y, 0) / a.length;
  const sorted = Float32Array.from(rms).sort(),
    loudRef = sorted[Math.floor(frames * 0.98)] || 1;
  // Smooth loudness (about 1.5 s), 0..1: this becomes the shape of the land.
  const loud = new Float32Array(frames),
    w = Math.round(fps * 0.75);
  let acc = 0;
  for (let f = -w; f < frames; f++) {
    if (f + w < frames) acc += rms[f + w];
    if (f - w - 1 >= 0) acc -= rms[f - w - 1];
    if (f >= 0) loud[f] = Math.min(1, acc / (Math.min(frames - 1, f + w) - Math.max(0, f - w) + 1) / loudRef);
  }
  return {
    sr,
    fps,
    frames,
    bands,
    chroma,
    centroid,
    onset,
    loud,
    beats,
    beatF,
    downbeat,
    meter,
    pos,
    split,
    hits,
    bpm: (60 * fps) / period,
    period: period / fps,
    duration: mono.length / sr,
    facts: {
      bpm: (60 * fps) / period,
      rms: mean(rms),
      brightness: mean(centroid),
      attack: mean(onset),
      bass: mean(low),
    },
  };
}

// How energetic a song is. From 0.9 up it becomes the city.
// Known limit: weights and the line were set by looking at five songs, revisit with many more
export const energy = (f: Facts) =>
  (f.attack / 3.1) * 0.5 + (f.brightness / 2400) * 0.3 + (f.rms / 0.33) * 0.2;

// The big moments: the bars where loudness and bass jump the most, compared with just before. The biggest comes first.
// A song that stays the same all the way has none.
export function findMoments(a: Song) {
  const { beatF, pos, bands, loud } = a,
    n = beatF.length - 1;
  const bass = beatF.slice(0, n).map((f, i) => {
    let s = 0;
    for (let g = f; g < beatF[i + 1]; g++) for (let b = 0; b < 6; b++) s += bands[g * BANDS + b];
    return s / (beatF[i + 1] - f);
  });
  const top = Math.max(...bass) || 1;
  const force = bass.map(
    (b, i) => (0.4 * b) / top + 0.6 * loud[Math.min(a.frames - 1, (beatF[i] + beatF[i + 1]) >> 1)],
  );
  const mean = (from: number, to: number) => {
    let s = 0;
    for (let i = from; i < to; i++) s += force[i];
    return s / (to - from);
  };
  const found: { i: number; score: number; jump: number }[] = [];
  for (let i = 0; i + 16 <= n; i++) {
    if (pos[i] || i < 16 || i < n * 0.12 || i > n * 0.85) continue;
    const after = mean(i, i + 16),
      jump = after - mean(i - 8, i);
    found.push({ i, score: jump + 0.4 * after, jump });
  }
  found.sort((p, q) => q.score - p.score);
  const most = found[0];
  if (!most || most.jump < 0.05) return [];
  const kept = [most];
  for (const f of found)
    if (
      kept.length < 5 &&
      f.jump > 0.1 &&
      f.jump > most.jump * 0.4 &&
      kept.every((k) => Math.abs(a.beats[k.i] - a.beats[f.i]) > 22)
    )
      kept.push(f);
  return kept.map((k) => a.beats[k.i]);
}

// What the ground moves to: every kick that is heard, and the beat itself where there are no kicks for a while.
export type Pulse = { t: number; force: number };
export function pulses(a: Song): Pulse[] {
  const kicks = a.hits
      .filter((h) => h.kick > 0.4)
      .map((h) => ({ t: h.t, force: h.kick * (0.5 + 0.5 * h.force) })),
    bare = a.beats
      .filter((t) => !kicks.some((k) => Math.abs(k.t - t) < 2.5 * a.period))
      .map((t) => ({ t, force: 0.6 })),
    list: Pulse[] = [];
  for (const p of [...kicks, ...bare].sort((p, q) => p.t - q.t)) {
    const last = list[list.length - 1];
    if (last && p.t - last.t < 0.22) {
      if (p.force > last.force * 1.3) list[list.length - 1] = p; // too close to tell apart: keep the stronger one
    } else list.push(p);
  }
  return list;
}
