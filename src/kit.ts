// Shared by every place: what every shader knows about the song, and a few small helpers.
import * as THREE from 'three';

THREE.ColorManagement.enabled = false; // shaders do their own
// You start at an easy run and get faster all the way to the end. The song keeps its own tempo: only the ground goes by quicker.
const START = 11,
  MORE = 12;
let gain = 0; // units per second, and how much is added by the end of a song
export const setPace = (seconds: number) => {
  gain = Math.min(0.1, MORE / seconds);
};
export const along = (t: number) => (t < 0 ? START * t : START * t + (gain * t * t) / 2); // how far you are after t seconds
export const pace = (t: number) => START + gain * Math.max(0, t);
export const when = (s: number) =>
  s < 0 || !gain ? s / START : (Math.sqrt(START * START + 2 * gain * s) - START) / gain; // and back

export const U = {
  // shared by every material
  uTime: { value: 0 },
  uPlay: { value: 0 },
  uBeat: { value: 0 },
  uLevel: { value: new THREE.Vector4() },
  uKick: { value: 0 },
  uSnare: { value: 0 },
  uHigh: { value: 0 },
  uTone: { value: 0 },
  uPitch: { value: 0.5 },
  uSunDir: { value: new THREE.Vector3(0, 0.12, -1).normalize() },
  uFog: { value: 0.01 },
  uPx: { value: 1 },
  uTotal: { value: 1 },
  uMoment: { value: 0 },
  uFront: { value: 0 },
  uOpen: { value: 0 },
  uTense: { value: 0 },
  uWoke: { value: 0 },
  uPace: { value: START },
};
export const COMMON = `
  uniform float uTime, uPlay, uBeat, uFog, uPx, uTotal, uMoment, uFront, uOpen, uTense, uWoke, uPace;
  uniform float uKick, uSnare, uHigh, uTone, uPitch; // each jumps up when that sound is heard, and fades; the pitch is that of the last note
  uniform vec4 uLevel;
  uniform vec3 uSunDir;
  float hash(vec2 p){
    p=fract(p*vec2(123.34, 456.21));
    p+=dot(p, p+45.32);
    return fract(p.x*p.y);
  }
  float soft(vec2 p){
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2(1., 0.)), f.x), mix(hash(i+vec2(0., 1.)), hash(i+1.), f.x), f.y);
  }
  // Whether the first big moment's wave has passed this spot.
  float reveal(float s){
    return max(uWoke, smoothstep(0., 40., uFront-abs(s-uMoment)));
  }
  // Things with a number of their own, h: some move with the kick, the others each answer to one pitch, like the keys of a piano.
  float answer(float h){
    return h<.3?uKick:uTone*smoothstep(.2, .05, abs((h-.3)/.7-uPitch));
  }
  float crest(float s){
    return step(1., uFront)*exp(-abs(uFront-abs(s-uMoment))*.06)*.7;
  }
`;
// For things coloured as they should appear on screen: turned into light, so they sit right with everything else.
export const mat = (
  vertexShader: string,
  fragmentShader: string,
  extra: THREE.ShaderMaterialParameters = {},
) =>
  new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: COMMON + vertexShader,
    ...extra,
    fragmentShader:
      COMMON +
      fragmentShader.replace(/}\s*$/, 'gl_FragColor.rgb=pow(max(gl_FragColor.rgb,0.),vec3(2.2))*1.5;}'),
  });
export const GLOW: THREE.ShaderMaterialParameters = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
};

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const smooth = (a: number, b: number, x: number) => {
  x = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
