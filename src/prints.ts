// The shape of a song: its loudness from start to finish, in 420 steps from 0 to z.
import { energy, type Song } from './analysis';

export type Print = { bpm: number; seconds: number; moment: number; energy: number; loud: string };

export function printOf(a: Song, moment: number): Print {
  const steps = 420,
    s = Float32Array.from(a.loud).sort(),
    lo = s[Math.floor(s.length * 0.03)],
    hi = s[Math.floor(s.length * 0.98)];
  const loud = Array.from({ length: steps }, (_, i) => {
    const p = Math.floor((i / steps) * a.frames),
      q = Math.max(p + 1, Math.floor(((i + 1) / steps) * a.frames));
    let m = 0;
    for (let k = p; k < q; k++) m += a.loud[k];
    return Math.round(Math.max(0, Math.min(1, (m / (q - p) - lo) / (hi - lo || 1))) * 35).toString(36);
  }).join('');
  return {
    bpm: Math.round(a.bpm),
    seconds: Math.round(a.duration),
    moment: +(moment / a.duration).toFixed(3),
    energy: +energy(a.facts).toFixed(2),
    loud,
  };
}

// What the page shows until the visitor picks a song. Only the shape: no audio, no name.
export const FIRST: Print = {
  bpm: 130,
  seconds: 219,
  moment: 0.473,
  energy: 1.21,
  loud: '0000011221011111001223210106aeceegiortuyytrquvwvuuuuvxzzyvvvwuuuvuvwuonpttvussttuusllnstuvttttttyyvlebaaabccbbccekpoklpttsoosyzrjhhjjllihjmspmghgijjjgijmnjmottuuuuuuuvzyyvttuuttutuvzxsic9a99899aabelsuuuvttttttwstsuuuvuttuuvxtmkouvvuuuutuvzuspmfabipvrqpqjinroloruutpqvzzvtokmqtutqptyzwuqlmptttposywnea99999899878dfighjjhddbcc968hoqmmnrstrpqqmknstutttuuuvzzyussttsststtyyyvtttuttutuvxojiossusrrrrsvxxurqrtrqqqqruxwj2000000',
};
