// The obstacles: every place has its own three, made of what belongs there. One to jump, one to slide under, one to run around.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Kind } from './journey';
import type { Block } from './run';

export type Solid = THREE.BufferGeometry;
// A piece of a shape: which material it has, and the middle of the piece it breaks into.
export const part = (g: Solid, n: number) => {
  const f = g.index ? g.toNonIndexed() : g,
    count = f.getAttribute('position').count;
  f.deleteAttribute('uv');
  if (!f.getAttribute('normal')) f.computeVertexNormals();
  f.computeBoundingBox();
  const mid = f.boundingBox!.getCenter(new THREE.Vector3());
  f.setAttribute('part', new THREE.BufferAttribute(new Float32Array(count).fill(n), 1));
  f.setAttribute(
    'chunk',
    new THREE.BufferAttribute(
      Float32Array.from({ length: count * 3 }, (_, i) => mid.getComponent(i % 3)),
      3,
    ),
  );
  return f;
};
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, n: number) =>
  part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), n);
export const rod = (r: number, long: number, y: number, n: number, x = 0, z = 0, flat = true) =>
  part(
    (flat
      ? new THREE.CylinderGeometry(r, r, long, 12).rotateZ(Math.PI / 2)
      : new THREE.CylinderGeometry(r * 0.8, r, long, 10)
    ).translate(x, y, z),
    n,
  );
// Something round that stands at y, with any number of sides.
const drum = (r1: number, r2: number, h: number, x: number, y: number, z: number, n: number, sides = 6) =>
  part(new THREE.CylinderGeometry(r1, r2, h, sides).translate(x, y + h / 2, z), n);
// A pointed shard growing from its foot, leaning over.
const shard = (h: number, r: number, x: number, z: number, tx: number, tz: number, n = 0, y = -0.05) =>
  part(
    mergeGeometries([
      new THREE.CylinderGeometry(r, r * 0.8, h, 6).toNonIndexed(),
      new THREE.ConeGeometry(r, r * 1.9, 6).translate(0, h / 2 + r * 0.95, 0).toNonIndexed(),
    ])!
      .translate(0, h / 2, 0)
      .rotateX(tx)
      .rotateZ(tz)
      .translate(x, y, z),
    n,
  );
const spike = (r: number, long: number, x: number, top: number, n: number, z = 0) =>
  part(new THREE.ConeGeometry(r, long, 6).rotateX(Math.PI).translate(x, top - long / 2, z), n);
// A lump of rock, never quite the same.
function lump(size: number[], at: number[], seed: number, n = 0, fine = 4) {
  const ball = new THREE.IcosahedronGeometry(1, fine);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  const g = mergeVertices(ball),
    p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)],
      k =
        1 +
        0.13 * Math.sin(x * 3.1 + y * 2 + seed) +
        0.1 * Math.sin(z * 4.3 - y * 3 + seed * 2) +
        0.04 * Math.sin(x * 11 + z * 9 + seed);
    p.setXYZ(i, x * k * size[0] + at[0], y * k * size[1] + at[1], z * k * size[2] + at[2]);
  }
  g.computeVertexNormals();
  return part(g, n);
}
// A big lump has no pieces of its own, so its faces are shared out between a dozen points inside it.
function crack(g: Solid) {
  const p = g.getAttribute('position'),
    chunk = g.getAttribute('chunk'),
    c = new THREE.Vector3(),
    seeds = Array.from({ length: 12 }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / 12,
        r = Math.sqrt(1 - y * y);
      return new THREE.Vector3(Math.cos(i * 2.4) * r * 0.8, 0.9 + y, Math.sin(i * 2.4) * r * 0.8 - 1);
    });
  for (let i = 0; i < p.count; i += 3) {
    c.set(0, 0, 0);
    for (let k = 0; k < 3; k++) c.add(new THREE.Vector3().fromBufferAttribute(p, i + k));
    c.divideScalar(3);
    const s = seeds.reduce((a, b) => (a.distanceToSquared(c) < b.distanceToSquared(c) ? a : b));
    for (let k = 0; k < 3; k++) chunk.setXYZ(i + k, s.x, s.y, s.z);
  }
  return g;
}

type Three = Record<Block['kind'], Solid>;
const join = (list: Solid[]) => mergeGeometries(list)!;
const sides = [-1, 1];
// The same signs in every place: a light line where you jump, one where you slide, and a red ring around what you can't pass.
const EDGE = () => rod(0.03, 2.3, 1.48, 1),
  RING = () =>
    part(new THREE.TorusGeometry(1.32, 0.035, 6, 40).rotateX(Math.PI / 2).translate(0, 0.12, -1), 1),
  posts = (r = 0.12, n = 0) => sides.map((x) => rod(r, 2.6, 1.2, n, x * 1.27, 0, false));

// Parts: 0 what it is made of, 1 its warning light, 2 striped, 3 black, 4 its second material, 5 a paper lantern.
const SHAPES: Record<Kind, () => Three> = {
  city: () => ({
    low: join([
      box(2.3, 0.34, 0.1, 0, 0.72, 0, 2),
      box(2.3, 0.16, 0.1, 0, 0.34, 0, 2),
      box(2.36, 0.05, 0.14, 0, 0.93, 0, 1),
      ...[-0.95, 0.95].flatMap((x) => [
        box(0.09, 0.9, 0.09, x, 0.45, 0, 0),
        box(0.12, 0.06, 0.7, x, 0.03, 0, 0),
      ]),
    ]),
    high: join([
      box(2.5, 0.85, 0.22, 0, 1.92, 0, 0),
      box(2.5, 0.07, 0.26, 0, 1.47, 0, 1),
      box(2.5, 0.07, 0.26, 0, 2.36, 0, 1),
      ...[-1.27, 1.27].map((x) => box(0.1, 2.7, 0.1, x, 1.35, 0, 0)),
    ]),
    full: join([
      box(2.05, 2.1, 2.5, 0, 1.4, -1.35, 0),
      box(1.9, 1.5, 0.8, 0, 1.05, -2.9, 0),
      box(0.03, 1.75, 0.06, 0, 1.5, -0.08, 3),
      ...[-0.22, 0.22].map((x) => box(0.035, 1.7, 0.07, x, 1.5, -0.06, 0)),
      ...sides.flatMap((x) => [0.75, 1.5, 2.2].map((y) => box(0.1, 0.07, 0.08, x, y, -0.07, 3))),
      box(2.1, 0.16, 0.16, 0, 0.42, -0.12, 2),
      box(0.46, 0.13, 0.05, 0, 0.62, -0.06, 1),
      box(2.1, 0.06, 0.1, 0, 2.47, -0.08, 1),
      ...[-0.85, 0.85].flatMap((x) => [
        box(0.18, 0.42, 0.1, x, 0.85, -0.08, 1),
        ...[-0.7, -2.6].map((z) =>
          part(
            new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14).rotateZ(Math.PI / 2).translate(x, 0.36, z),
            3,
          ),
        ),
      ]),
    ]),
  }),
  // A concrete road barrier; the sign and the lorry are the city's.
  tunnel: () => {
    const wall = new THREE.Shape(
      [
        [-0.34, 0],
        [0.34, 0],
        [0.34, 0.12],
        [0.15, 0.36],
        [0.1, 0.84],
        [-0.1, 0.84],
        [-0.15, 0.36],
        [-0.34, 0.12],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
    );
    return {
      ...SHAPES.city(),
      low: join([
        ...[-0.6, 0.6].map((x) =>
          part(
            new THREE.ExtrudeGeometry(wall, { depth: 1.16, bevelEnabled: false })
              .rotateY(Math.PI / 2)
              .translate(x - 0.58, 0, 0),
            4,
          ),
        ),
        box(2.3, 0.16, 0.02, 0, 0.62, 0.135, 2),
        ...[-0.9, 0, 0.9].map((x) => box(0.16, 0.1, 0.12, x, 0.89, 0, 1)),
      ]),
    };
  },
  // Driftwood, lanterns on a beam, and cargo washed ashore.
  coast: () => {
    const barrel = (x: number, y: number, z: number) => [
      part(
        new THREE.LatheGeometry(
          [0, 0.36, 0.43, 0.46, 0.43, 0.36, 0].map(
            (r, i) => new THREE.Vector2(r, [0, 0, 0.28, 0.55, 0.82, 1.1, 1.1][i]),
          ),
          16,
        ).translate(x, y, z),
        0,
      ),
      ...[0.2, 0.9].map((h) =>
        part(new THREE.TorusGeometry(0.42, 0.025, 6, 20).rotateX(Math.PI / 2).translate(x, y + h, z), 3),
      ),
    ];
    const crate = (k: number, x: number, y: number, z: number, turn: number) => {
      const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y + k / 2, z);
      return [
        part(new THREE.BoxGeometry(k, k, k).applyMatrix4(m), 0),
        ...sides.flatMap((e) => [
          part(
            new THREE.BoxGeometry(k * 1.05, k * 0.13, k * 1.05).translate(0, e * k * 0.44, 0).applyMatrix4(m),
            4,
          ),
          part(new THREE.BoxGeometry(k * 0.13, k, k * 1.05).translate(e * k * 0.44, 0, 0).applyMatrix4(m), 4),
        ]),
      ];
    };
    return {
      low: join([
        rod(0.3, 2.4, 0.42, 0),
        rod(0.12, 0.9, 0.8, 0, -0.5),
        rod(0.035, 2.2, 0.76, 1),
        ...[-0.9, 0.9].map((x) => rod(0.13, 0.7, 0.13, 0, x, 0, false)),
      ]),
      high: join([
        rod(0.13, 2.9, 2.35, 0),
        EDGE(),
        ...posts(),
        ...[-0.8, -0.27, 0.27, 0.8].flatMap((x) => [
          part(new THREE.SphereGeometry(0.2, 18, 14).scale(1, 1.2, 1).translate(x, 1.85, 0), 5),
          box(0.17, 0.05, 0.17, x, 2.09, 0, 3),
          box(0.15, 0.04, 0.15, x, 1.61, 0, 3),
          box(0.02, 0.24, 0.02, x, 2.22, 0, 3),
        ]),
      ]),
      full: join([
        ...crate(1.2, -0.42, 0, -1, 0.12),
        ...crate(0.92, -0.25, 1.22, -1.05, -0.35),
        ...barrel(0.68, 0, -0.75),
        ...barrel(0.62, 0, -1.65),
        RING(),
      ]),
    };
  },
  // Broken ledges, a miners' frame hung with boards, and stones balanced on each other.
  canyon: () => ({
    low: join([
      lump([0.62, 0.34, 0.42], [-0.66, 0.3, 0], 1),
      lump([0.55, 0.42, 0.45], [0.08, 0.34, -0.1], 4),
      lump([0.58, 0.32, 0.4], [0.72, 0.28, 0.02], 7),
      rod(0.03, 2.2, 0.8, 1),
    ]),
    high: join([
      rod(0.15, 3, 2.38, 0),
      EDGE(),
      ...posts(0.15),
      ...sides.map((x) =>
        part(new THREE.CylinderGeometry(0.06, 0.06, 0.85, 7).rotateZ(x * 0.8).translate(x * 0.98, 2.1, 0), 0),
      ),
      ...[-0.62, 0, 0.62].flatMap((x, i) => [
        box(0.54, 0.4, 0.07, x, 1.76 + 0.03 * i, 0, 4),
        ...sides.map((e) => box(0.02, 0.4, 0.02, x + e * 0.2, 2.13, 0, 3)),
      ]),
    ]),
    full: join([
      lump([1, 0.5, 0.95], [0, 0.4, -1], 2),
      lump([0.62, 0.42, 0.6], [0.08, 1.02, -1], 5),
      lump([0.82, 0.36, 0.78], [-0.05, 1.55, -1], 8),
      lump([0.46, 0.34, 0.45], [0.1, 2.08, -1], 3),
      RING(),
    ]),
  }),
  // Six-sided basalt, as lava leaves it when it cools.
  lava: () => {
    const row = (h: number[], r: number, z: number) =>
      h.map((y, i) => drum(r, r, y, (i - (h.length - 1) / 2) * r * 1.76, 0, z + (i % 2 ? r * 0.5 : 0), 0));
    return {
      low: join([
        ...row([0.5, 0.74, 0.62, 0.8, 0.56, 0.72, 0.48], 0.2, -0.05),
        ...row([0.34, 0.46, 0.4, 0.5, 0.36], 0.2, 0.28),
        rod(0.03, 2.2, 0.88, 1),
      ]),
      high: join([
        ...sides.flatMap((x) => [
          drum(0.2, 0.24, 2.3, x * 1.3, 0, 0, 0),
          drum(0.17, 0.18, 1.2, x * 1.56, 0, 0.1, 0),
        ]),
        part(new THREE.CylinderGeometry(0.24, 0.24, 3.1, 6).rotateZ(Math.PI / 2).translate(0, 2.45, 0), 0),
        ...[-0.9, -0.52, -0.16, 0.22, 0.58, 0.94].map((x, i) =>
          spike(0.14, [0.6, 0.78, 0.55, 0.74, 0.62, 0.7][i], x, 2.32, 0),
        ),
        EDGE(),
      ]),
      full: join([
        ...row([1.2, 1.9, 2.3, 1.7, 1.1], 0.27, -1.35),
        ...row([1.5, 2.05, 1.75, 1.3], 0.27, -0.95),
        ...row([0.7, 1.1, 1.35, 0.9, 0.6], 0.27, -0.5),
        RING(),
      ]),
    };
  },
  // Blocks of ice, a beam full of icicles, and frozen spires.
  snow: () => ({
    low: join([
      ...[-0.76, 0, 0.76].map((x, i) =>
        part(
          new THREE.BoxGeometry(0.72, 0.66 + 0.08 * (i % 2), 0.6)
            .rotateY([0.12, -0.08, 0.16][i])
            .translate(x, 0.35, 0),
          0,
        ),
      ),
      rod(0.03, 2.2, 0.8, 1),
    ]),
    high: join([
      ...sides.map((x) => drum(0.16, 0.24, 2.4, x * 1.3, 0, 0, 0, 7)),
      part(new THREE.CylinderGeometry(0.2, 0.2, 3, 7).rotateZ(Math.PI / 2).translate(0, 2.42, 0), 0),
      ...Array.from({ length: 11 }, (_, i) =>
        spike(0.075, 0.42 + 0.36 * Math.abs(Math.sin(i * 2.3)), -1 + i * 0.2, 2.3, 0, 0.05 * Math.sin(i * 5)),
      ),
      EDGE(),
    ]),
    full: join([
      shard(1.75, 0.42, 0, -1.05, 0, 0.05),
      shard(1.2, 0.34, -0.5, -0.8, 0.1, 0.28),
      shard(1.35, 0.32, 0.5, -1.1, -0.1, -0.25),
      shard(0.8, 0.27, 0.35, -0.5, 0.35, -0.3),
      shard(0.7, 0.25, -0.35, -0.45, 0.4, 0.2),
      lump([1.05, 0.3, 0.85], [0, 0.1, -0.9], 3, 4),
      RING(),
    ]),
  }),
  // Straw bales, a garland of flowers, and a stack of straw.
  fields: () => {
    const bale = (r: number, long: number, x: number, y: number, z: number, across: boolean) => {
      const g = new THREE.CylinderGeometry(r, r, long, 26);
      return part((across ? g.rotateZ(Math.PI / 2) : g.rotateX(Math.PI / 2)).translate(x, y, z), 0);
    };
    return {
      low: join([
        ...[-0.57, 0.57].flatMap((x) => [
          bale(0.4, 1.08, x, 0.4, 0, true),
          ...[-0.25, 0.25].map((e) =>
            part(
              new THREE.TorusGeometry(0.405, 0.012, 5, 28).rotateY(Math.PI / 2).translate(x + e, 0.4, 0),
              3,
            ),
          ),
        ]),
        rod(0.03, 2.2, 0.85, 1),
      ]),
      high: join([
        rod(0.1, 2.9, 2.35, 3),
        EDGE(),
        ...posts(0.1, 3),
        ...Array.from({ length: 46 }, (_, i) => {
          const x = -1.2 + (2.4 * i) / 45;
          return part(
            new THREE.IcosahedronGeometry(0.1 + 0.05 * Math.abs(Math.sin(i * 7)), 1).translate(
              x,
              2.33 + 0.1 * Math.sin(i * 3.7),
              0.1 * Math.cos(i * 5.1),
            ),
            4,
          );
        }),
        ...[-0.9, -0.45, 0, 0.45, 0.9].flatMap((x, k) =>
          Array.from({ length: 5 - (k % 2) }, (_, i) =>
            part(
              new THREE.IcosahedronGeometry(0.085, 1).translate(
                x + 0.03 * Math.sin(i * 4),
                2.18 - i * 0.14,
                0,
              ),
              4,
            ),
          ),
        ),
      ]),
      full: join([
        bale(0.56, 1.5, -0.56, 0.56, -1, false),
        bale(0.56, 1.5, 0.56, 0.56, -1, false),
        bale(0.56, 1.5, 0, 1.53, -1, false),
        RING(),
      ]),
    };
  },
  // What is left of a temple: a fallen column, a lintel with banners, and a broken pillar.
  sky: () => ({
    low: join([
      ...[-0.78, 0, 0.78].map((x, i) =>
        part(
          new THREE.CylinderGeometry(0.34, 0.34, 0.74, 20)
            .rotateZ(Math.PI / 2)
            .rotateY([0.05, -0.04, 0.1][i])
            .translate(x, 0.36, [0, 0.03, -0.03][i]),
          0,
        ),
      ),
      box(0.12, 0.8, 0.8, -1.2, 0.4, 0, 4),
      rod(0.03, 2.2, 0.76, 1),
    ]),
    high: join([
      ...sides.flatMap((x) => [
        drum(0.15, 0.18, 2.05, x * 1.3, 0.12, 0, 0, 16),
        box(0.46, 0.14, 0.46, x * 1.3, 0.07, 0, 4),
        box(0.44, 0.14, 0.44, x * 1.3, 2.23, 0, 4),
      ]),
      box(3.2, 0.26, 0.46, 0, 2.43, 0, 4),
      box(3.36, 0.09, 0.56, 0, 2.6, 0, 4),
      ...[-0.7, 0, 0.7].map((x) => box(0.5, 0.74, 0.03, x, 1.92, 0, 5)),
      EDGE(),
    ]),
    full: join([
      box(1.9, 0.26, 1.7, 0, 0.13, -1, 4),
      drum(0.7, 0.74, 0.72, 0, 0.26, -1, 0, 24),
      part(new THREE.CylinderGeometry(0.67, 0.7, 0.7, 24).rotateY(0.3).translate(0.05, 1.33, -1), 0),
      part(new THREE.CylinderGeometry(0.64, 0.67, 0.55, 24).rotateZ(0.13).translate(-0.02, 1.95, -1), 0),
      lump([0.36, 0.26, 0.3], [0.85, 0.22, -0.35], 6, 4),
      RING(),
    ]),
  }),
  // Coral, a ship's beam with weed, and a great brain coral.
  reef: () => ({
    low: join([
      lump([0.44, 0.36, 0.4], [-0.74, 0.3, 0], 1, 0, 6),
      lump([0.5, 0.42, 0.42], [0.04, 0.3, -0.05], 5, 4, 6),
      lump([0.42, 0.34, 0.4], [0.78, 0.28, 0.02], 9, 0, 6),
      ...[-0.38, 0.42].flatMap((x) =>
        [0, 1, 2].map((i) => drum(0.09, 0.06, 0.55 + 0.12 * i, x + (i - 1) * 0.13, 0, 0.18 - 0.1 * i, 4, 9)),
      ),
      rod(0.03, 2.2, 0.82, 1),
    ]),
    high: join([
      rod(0.15, 3, 2.38, 3),
      ...posts(0.14, 3),
      ...Array.from({ length: 13 }, (_, i) =>
        part(
          new THREE.ConeGeometry(0.075, 0.5 + 0.32 * Math.abs(Math.sin(i * 1.9)), 5)
            .scale(1, 1, 0.3)
            .rotateX(Math.PI)
            .translate(-1.02 + i * 0.17, 2.05, 0.04 * Math.sin(i * 3)),
          2.5,
        ),
      ),
      ...sides.map((x) => lump([0.2, 0.16, 0.2], [x * 1.27, 1.1, 0.06], x + 3, 0, 3)),
      EDGE(),
    ]),
    full: join([
      crack(lump([1.05, 0.98, 1], [0, 0.85, -1], 2, 0, 14)),
      ...[0, 1, 2, 3, 4].map((i) =>
        drum(
          0.17,
          0.1,
          0.55 + 0.14 * (i % 3),
          Math.cos(i * 1.3) * 0.34,
          1.6,
          -1 + Math.sin(i * 1.3) * 0.3,
          4,
          10,
        ),
      ),
      RING(),
    ]),
  }),
  // Crystals: a low row, a bridge of rock they hang from, and a tall cluster.
  cave: () => ({
    low: join([
      ...[-0.95, -0.6, -0.25, 0.12, 0.48, 0.86].map((x, i) =>
        shard(
          [0.34, 0.44, 0.36, 0.46, 0.38, 0.36][i],
          0.15,
          x,
          0,
          0.15 * Math.sin(i * 3),
          0.3 * Math.sin(i * 2),
        ),
      ),
      ...[-0.8, 0, 0.7].map((x, i) => lump([0.4, 0.17, 0.3], [x, 0.08, 0], i, 4, 3)),
      rod(0.03, 2.2, 0.84, 1),
    ]),
    high: join([
      ...sides.map((x) => lump([0.24, 1.25, 0.26], [x * 1.34, 1.15, 0], x + 2, 4, 5)),
      lump([1.75, 0.22, 0.3], [0, 2.42, 0], 5, 4, 8),
      ...[-0.86, -0.52, -0.18, 0.16, 0.5, 0.84].map((x, i) =>
        spike(0.12, [0.66, 0.5, 0.78, 0.56, 0.74, 0.6][i], x, 2.32, 0),
      ),
      EDGE(),
    ]),
    full: join([
      shard(1.75, 0.36, 0.05, -1.05, 0, 0.06),
      shard(1.35, 0.28, -0.42, -0.95, 0.06, 0.3),
      shard(1.25, 0.27, 0.48, -1, -0.05, -0.32),
      shard(0.85, 0.22, -0.2, -0.45, 0.42, 0.12),
      shard(0.7, 0.2, 0.4, -0.5, 0.4, -0.35),
      lump([1, 0.28, 0.85], [0, 0.08, -0.95], 4, 4),
      RING(),
    ]),
  }),
  // A red railing, a small gate with a rope, and a stone lantern.
  shrine: () => ({
    low: join([
      box(2.4, 0.11, 0.11, 0, 0.76, 0, 0),
      box(2.4, 0.08, 0.08, 0, 0.42, 0, 0),
      ...[-1.05, -0.35, 0.35, 1.05].flatMap((x, i) => [
        box(0.12, 0.8, 0.12, x, 0.4, 0, 0),
        ...(i % 3 ? [] : [part(new THREE.SphereGeometry(0.1, 10, 8).translate(x, 0.9, 0), 3)]),
      ]),
      rod(0.025, 2.2, 0.84, 1),
    ]),
    high: join([
      ...posts(0.12),
      ...sides.map((x) => drum(0.16, 0.17, 0.3, x * 1.27, 0, 0, 3, 12)),
      box(3, 0.13, 0.16, 0, 2.32, 0, 0),
      box(3.3, 0.14, 0.24, 0, 2.6, 0, 0),
      box(3.45, 0.08, 0.34, 0, 2.7, 0, 3),
      ...Array.from({ length: 9 }, (_, i) => {
        const x = -1 + i * 0.25;
        return part(
          new THREE.SphereGeometry(0.13, 10, 8).scale(1.15, 1, 1).translate(x, 2.02 + 0.13 * x * x, 0),
          4,
        );
      }),
      ...[-0.72, -0.24, 0.24, 0.72].flatMap((x) =>
        [0, 1, 2].map((i) => box(0.13, 0.13, 0.015, x + (i % 2 ? 0.06 : -0.02), 1.86 - i * 0.125, 0.03, 5)),
      ),
      EDGE(),
    ]),
    full: join([
      drum(0.85, 0.95, 0.24, 0, 0, -1, 4),
      drum(0.3, 0.36, 0.86, 0, 0.24, -1, 4, 12),
      drum(0.72, 0.42, 0.22, 0, 1.1, -1, 4),
      drum(0.42, 0.42, 0.44, 0, 1.32, -1, 5),
      ...Array.from({ length: 6 }, (_, i) =>
        box(
          0.1,
          0.44,
          0.1,
          Math.sin((i * Math.PI) / 3) * 0.44,
          1.54,
          -1 + Math.cos((i * Math.PI) / 3) * 0.44,
          4,
        ),
      ),
      drum(0.2, 1, 0.4, 0, 1.76, -1, 4),
      part(new THREE.SphereGeometry(0.15, 12, 10).scale(1, 1.3, 1).translate(0, 2.3, -1), 4),
      RING(),
    ]),
  }),
};
export const shapes = (kind: Kind) => SHAPES[kind]();

// The colour of the loose stone in a place, or of a banner.
export const STUFF: Partial<Record<Kind, number[]>> = {
  canyon: [0.5, 0.23, 0.11],
  lava: [0.06, 0.05, 0.055],
  snow: [0.42, 0.52, 0.66],
  sky: [0.52, 0.49, 0.44],
  reef: [0.62, 0.2, 0.15],
  cave: [0.17, 0.15, 0.18],
  shrine: [0.27, 0.28, 0.27],
};

// How they are painted. Each sets `base`, and may add light of its own in `extra` or bend the normal n.
const WOOD = (tone: string) =>
  `${tone}*(.45+.6*soft(abs(vL.x)>1.1&&vL.y<2.2?vec2((vL.x+vL.z)*17., vL.y*1.6):vec2((vL.y+vL.z)*17., vL.x*1.6))+.45*soft(vL.xy*23.+vL.z*19.))`;
const STONE = `vHue*(.35+2.6*dot(vec3(.4), stone(vL*4.5, n, m)));n=m;`;
const MOSS = `base=mix(base, vec3(.10, .15, .045)*(.6+.8*soft(vL.xz*9.)), smoothstep(.35, .7, n.y+.35*(soft(vL.xz*4.+vL.y*2.)-.5))*.8);`;
const ICE = `
  float deep=soft(vL.xy*3.+vL.z*2.)*.6+.4, line_=smoothstep(.04, 0., abs(soft(vL.xy*2.6+vL.z*1.7)-.5));
  base=vec3(.30, .47, .62)*(.55+.5*deep);
  extra=(haze(reflect(v, n))*.55+vec3(.5, .66, .8)*(rim*.35+line_*.12+.05+.16*uTone))*(.4+.6*deep);
`;
const TRUCK = `
  if(vP<.5)base=uAs>1.5?vHue*(abs(n.x)>.7?.8+.3*smoothstep(-.4, .4, sin(vL.z*26.)):1.)*(1.-.45*smoothstep(1.3, .4, vL.y+.5*soft(vL.xz*5.+vL.y*3.))):vec3(.07, .075, .085);
`;
export const PAINTED: Record<Kind, string> = {
  city: TRUCK,
  tunnel: `${TRUCK} if(vP>3.5)base=vec3(.34, .33, .31)*(.6+.5*soft(vL.xy*7.)+.25*soft(vL.xz*31.))*(.7+.3*smoothstep(0., .4, vL.y));`,
  coast: `
    if(vP<.5){
      base=${WOOD('vec3(.25, .17, .10)')};
      if(uAs>1.5)base*=.55+.6*smoothstep(.0, .07, abs(fract(vL.x*4.6)-.5));
      if(uAs<.5&&abs(n.x)>.85)base=vec3(.46, .33, .2)*(.75+.25*sin(length(vL.yz-vec2(.42, 0.))*75.));
      base=mix(base, vec3(.5, .4, .28), smoothstep(.5, .8, n.y+.35*(soft(vL.xz*4.)-.5))*.45);
    }
    if(vP>3.5&&vP<4.5)base=vec3(.33, .23, .14)*(.6+.6*soft(vL.xy*19.));
  `,
  canyon: `
    if(vP<.5){
      if(uAs>.5&&uAs<1.5)base=${WOOD('vec3(.30, .17, .09)')};
      else{
        base=${STONE}
        base*=mix(vec3(1.), vec3(1.5, 1.35, 1.2), smoothstep(.4, .7, soft(vec2(vL.y*6.+soft(vL.xz*2.)*1.5, 3.))));
      }
      base=mix(base, vec3(.62, .33, .17), smoothstep(.5, .8, n.y)*.45);
    }
    if(vP>3.5)base=${WOOD('vec3(.36, .2, .11)')}*(.6+.4*smoothstep(.02, .05, abs(abs(vL.y-1.78)-.1)));
  `,
  lava: `
    if(vP<.5){
      base=${STONE}
      float hot=net(vL.xy*vec2(2.2, 1.3)+vL.z*vec2(.9, 1.3));
      extra=vec3(1.9, .32, .03)*hot*smoothstep(1.9, .1, vL.y)*(.3+1.1*beat+.35*uLevel.x);
    }
  `,
  snow: `
    if(vP<.5){
      ${ICE}
      float cap=smoothstep(.55, .85, n.y+.25*(soft(vL.xz*5.)-.5));
      base=mix(base, vec3(.78, .84, .95), cap);
      extra*=1.-cap;
    }
    if(vP>3.5)base=vec3(.78, .84, .95);
  `,
  fields: `
    if(vP<.5){
      vec2 face=uAs>1.5?vL.xy-(vL.y>1.1?vec2(0., 1.53):vec2(sign(vL.x)*.56, .56)):vL.zy-vec2(0., .4);
      float end=uAs>1.5?abs(n.z):abs(n.x), r=length(face), a=atan(face.y, face.x);
      float straw=end>.8?.6+.4*sin(r*46.+a+soft(face*9.)*4.):.55+.6*soft(vec2(a*34., (uAs>1.5?vL.z:vL.x)*5.));
      base=mix(vec3(.42, .27, .09), vec3(.74, .55, .24), straw)*(.75+.4*soft(vL.xy*17.+vL.z*13.));
    }
    if(vP>3.5){
      float h=vOwn;
      base=(h<.3?vec3(.8, .16, .12):h<.5?vec3(.9, .68, .2):h<.7?vec3(.92, .88, .8):h<.85?vec3(.5, .4, .78):vec3(.14, .26, .07))*(.6+.6*soft(vL.xy*40.));
      extra=base*.3*uTone;
    }
    if(vP>2.5&&vP<3.5)base=vec3(.22, .15, .09);
  `,
  sky: `
    if(vP<.5||vP>3.5&&vP<4.5){
      base=${STONE}
      if(vP<.5){
        float a=uAs<.5?atan(vL.y-.36, vL.z):uAs<1.5?atan(vL.z, abs(vL.x)-1.3):atan(vL.z+1., vL.x);
        if(max(abs(n.y), uAs<.5?abs(n.x):0.)<.9)base*=.62+.38*abs(sin(a*8.));
      }
      ${MOSS}
    }
    if(vP>4.5)base=mix(cMid, vec3(.75, .7, .62), .35)*(.75+.25*sin(vL.x*9.))*(vL.y<1.62?1.5:1.);
  `,
  reef: `
    if(vP<.5||vP>3.5){
      vec3 tone=vP<.5?vHue:vec3(.75, .5, .2);
      float maze=smoothstep(.10, .22, abs(soft(vL.xy*7.+soft(vL.zy*5.)*2.)-.5));
      base=tone*(.55+.75*(uAs>1.5&&vP<.5||uAs<.5&&vP<.5?maze:soft(vL.xy*vec2(26., 4.))));
      extra=base*(.12+.35*uTone)+base*cSun*net(vW.xz*.6+vW.y*.4+uTime*.12)*.9*max(n.y+.3, 0.);
    }
    if(vP>2.2&&vP<2.8)base=mix(vec3(.05, .13, .05), vec3(.26, .32, .08), smoothstep(1.5, 2.3, vL.y));
    if(vP>2.8&&vP<3.5)base=vec3(.13, .10, .07)*(.6+.8*soft(vL.xy*vec2(5., 14.)))+vec3(.2, .22, .18)*step(.72, soft(vL.xy*9.));
  `,
  cave: `
    if(vP<.5){
      vec3 tone=mix(cMid, vec3(.8, .78, .82), .4);
      float deep=soft(vL.xy*5.+vL.z*3.)*.6+.4;
      base=tone*.25;
      extra=tone*(.10+.16*deep+.3*rim+(.5*uTone+.2*beat)*deep)+vec3(.5)*pow(max(dot(reflect(v, n), normalize(uOrb-vW)), 0.), 8.);
    }
    if(vP>3.5){base=${STONE}}
  `,
  shrine: `
    if(vP<.5)base=vec3(.60, .08, .035)*(.75+.35*soft(vL.xy*vec2(3., 21.)+vL.z*9.));
    if(vP>3.5&&vP<4.5){
      if(uAs>.5&&uAs<1.5)base=vec3(.62, .5, .3)*(.6+.4*abs(sin((vL.x+vL.y)*26.)));
      else{base=${STONE}${MOSS}}
    }
    if(vP>4.5&&uAs<1.5)base=vec3(.86, .85, .8);
  `,
};
