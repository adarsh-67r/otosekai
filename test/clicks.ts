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
