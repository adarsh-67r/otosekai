// A click track of known tempo. The quiet half, if any, comes first, so the big moment is known too.
export function clicks(bpm: number, seconds: number, sr = 44100, loudFrom = 0) {
  const x = new Float32Array(sr * seconds),
    step = 60 / bpm;
  for (let k = 0; 0.5 + k * step < seconds - 1; k++) {
    const o = Math.round((0.5 + k * step) * sr),
      v = 0.5 + k * step < loudFrom - 0.01 ? 0.12 : 0.85;
    for (let i = 0; i < 2500; i++) x[o + i] += v * Math.cos(i * (k % 4 ? 0.12 : 0.03)) * Math.exp(-i / 400);
  }
  return x;
}

// A small band, so it is known what is heard when. Every sound is built from scratch, the same each time.
export type Sounds = { t: number; k: 'kick' | 'snare' | 'hat' | 'note'; v?: number; hz?: number }[];
export function band(sounds: Sounds, seconds: number, sr = 44100) {
  const x = new Float32Array(sr * seconds);
  let seed = 1;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const { t, k, v = 1, hz = 330 } of sounds) {
    const o = Math.round(t * sr),
      long = Math.round(sr * { kick: 0.25, snare: 0.18, hat: 0.05, note: 0.4 }[k]);
    for (let i = 0; i < long && o + i < x.length; i++) {
      const s = i / sr,
        w = 2 * Math.PI * s;
      x[o + i] +=
        v *
        (k === 'kick'
          ? 0.8 * Math.sin(2 * Math.PI * (50 * s + 4 * (1 - Math.exp(-s * 30)))) * Math.exp(-s * 14)
          : k === 'snare'
            ? (0.35 * noise() + 0.2 * Math.sin(w * 190)) * Math.exp(-s * 20)
            : k === 'hat'
              ? 0.12 * noise() * Math.exp(-s * 70)
              : 0.25 *
                (Math.sin(w * hz) + 0.4 * Math.sin(2 * w * hz)) *
                Math.exp(-s * 5) *
                Math.min(1, s * 200));
    }
  }
  return x;
}
// Kick on the first beat, snare on the others that need one, hi-hats at the given points of every beat.
export function groove(beats: number[], meter = 4, hats = [0, 0.5]): Sounds {
  return beats.flatMap((t, i) => {
    const long = (beats[i + 1] ?? t + 0.5) - t,
      p = i % meter,
      list: Sounds = hats.map((u) => ({ t: t + u * long, k: 'hat' }));
    if (p === 0 || (meter === 4 && p === 2)) list.push({ t, k: 'kick', v: p ? 0.7 : 1 });
    else list.push({ t, k: 'snare', v: meter === 3 ? 0.5 : 1 });
    return list;
  });
}
export function beatsOf(bpm: (t: number) => number, seconds: number) {
  const list: number[] = [];
  for (let t = 0.5; t < seconds - 1; t += 60 / bpm(t)) list.push(t);
  return list;
}
