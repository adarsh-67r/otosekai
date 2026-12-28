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

  // Beats: dynamic programming (Ellis 2007), best chain of onsets near one period apart.
  const score = new Float32Array(frames),
    prev = new Int32Array(frames).fill(-1);
  for (let f = 0; f < frames; f++) {
    let b = 0,
      p = -1;
    for (let g = Math.max(0, Math.round(f - 2 * period)); g <= f - period / 2; g++) {
      const s = score[g] - 1000 * Math.log((f - g) / period) ** 2;
      if (s > b) {
        b = s;
        p = g;
      }
    }
    score[f] = flat[f] + b;
    prev[f] = p;
  }
  let end = frames - 1;
  for (let f = Math.max(0, Math.floor(frames - period)); f < frames; f++) if (score[f] > score[end]) end = f;
  const beatF: number[] = [];
  for (let f = end; f >= 0; f = prev[f]) beatF.unshift(f);
  // + WIN/2: a frame describes the sound at its middle
  const beats = beatF.map((f) => (f * HOP + WIN / 2) / sr);

  // Bar start: which of every 4 beats has the most bass attack. Assumes 4/4.
  const phase = [0, 0, 0, 0];
  beatF.forEach((f, i) => {
    for (let d = -2; d <= 2; d++) phase[i % 4] += low[f + d] || 0;
  });
  const downbeat = phase.indexOf(Math.max(...phase));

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
// Known limit: always finds at least one, even in a song that never really has one
export function findMoments(a: Song) {
  const { beatF, downbeat, bands, loud } = a,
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
  for (let i = downbeat; i + 16 <= n; i += 4) {
    if (i < 16 || i < n * 0.12 || i > n * 0.85) continue;
    const after = mean(i, i + 16),
      jump = after - mean(i - 8, i);
    found.push({ i, score: jump + 0.4 * after, jump });
  }
  found.sort((p, q) => q.score - p.score);
  const most = found[0];
  if (!most) return [a.beats[downbeat + 4 * Math.floor(n / 8)]];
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
