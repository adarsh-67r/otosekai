// Rocks, grass and uneven ground, shared by every place that isn't built by people.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smooth } from './kit';

export const hashed = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
export const noise = (x: number, y: number) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = smooth(0, 1, x - i),
    v = smooth(0, 1, y - j);
  return (
    (hashed(i, j) * (1 - u) + hashed(i + 1, j) * u) * (1 - v) +
    (hashed(i, j + 1) * (1 - u) + hashed(i + 1, j + 1) * u) * v
  );
};
// A colour leaning towards one of the song's, but just as bright as before.
export const rgb = ([r, g, b]: number[], hex: string, much: number) => {
  const l = r * 0.3 + g * 0.6 + b * 0.1,
    t = new THREE.Color(hex).convertSRGBToLinear(),
    k = l / Math.max(0.02, t.r * 0.3 + t.g * 0.6 + t.b * 0.1);
  return new THREE.Color(r, g, b).lerp(t.multiplyScalar(k), much);
};

// Three weathered rocks.
export const rocks = () =>
  [1, 2, 3].map((k) => {
    const g = new THREE.IcosahedronGeometry(1, 14),
      p = g.getAttribute('position'),
      v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = Math.atan2(v.z, v.x),
        y = v.y;
      const n = (f: number, o: number) => noise(v.x * f + 9 * k + o, v.z * f + y * f * 1.3 + o * 3);
      const r =
        (0.66 + 0.42 * n(1.3, 1) + 0.32 * n(3.1, 4) + 0.16 * n(8, 7)) *
        (1 - 0.22 * Math.max(0, y)) *
        (1 + 0.05 * Math.sin(y * 17 + 3 * n(2, 2)) + 0.05 * Math.cos(a * 3 + k));
      p.setXYZ(i, v.x * r, y * (0.8 + 0.3 * n(2, 5)), v.z * r);
    }
    g.computeVertexNormals();
    return g;
  });
const blade = (i: number) => {
  const a = i * 2.4,
    r = 0.05 + 0.05 * i,
    h = 0.55 + 0.5 * hashed(i, 1),
    w = 0.022,
    lean = 0.22 + 0.25 * hashed(i, 2),
    c = Math.cos(a),
    z = Math.sin(a),
    g = new THREE.BufferGeometry(),
    p: number[] = [];
  for (const [t, k] of [
    [0, 1],
    [0.55, 0.8],
    [1, 0],
  ])
    for (const e of k ? [-1, 1] : [0])
      p.push(c * (r + lean * t * t) - z * w * k * e, h * t, z * (r + lean * t * t) + c * w * k * e);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  return g;
};
export const tuft = (blades = 11) => mergeGeometries(Array.from({ length: blades }, (_, i) => blade(i)))!;
