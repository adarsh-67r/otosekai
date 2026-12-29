// The other places a part of a song can become. Each one builds its own stretch of the way and moves with the music in its own manner.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Song } from './analysis';
import type { Shore } from './coast';
import type { Tones } from './field';
import type { Kind } from './journey';
import { along, GLOW, smooth } from './kit';
import { noise, rgb, rocks, tuft } from './nature';
import { CAST, lit, ROCK, WATER, type Built, type Leg, type Mood, type Stage } from './stage';

type Site = { kit: Stage; art: Shore; leg: Leg; song: Song; tones: Tones; rnd: () => number };
type Size = [number, number, number];
const from = (a: number, b: number, n: number, power = 1) =>
  Array.from({ length: n }, (_, i) => a + (b - a) * (i / (n - 1)) ** power);
const both = (cols: number[]) => [...cols.map((c) => -c).reverse(), ...cols]; // the same on either side of the way
const ridge = (x: number, y: number) => 1 - Math.abs(2 * noise(x, y) - 1);
// Marks which piece of a shape is which, so one material can paint them all.
const part = (g: THREE.BufferGeometry, n: number) => {
  const f = g.index ? g.toNonIndexed() : g;
  f.deleteAttribute('uv');
  f.setAttribute(
    'part',
    new THREE.BufferAttribute(new Float32Array(f.getAttribute('position').count).fill(n), 1),
  );
  return f;
};
const join = (list: THREE.BufferGeometry[]) => mergeGeometries(list)!;
const plain = (g: THREE.BufferGeometry) => part(g, 0);
const pole = (r1: number, r2: number, h: number, x: number, y: number, z: number, n: number, sides = 10) =>
  part(new THREE.CylinderGeometry(r1, r2, h, sides).translate(x, y, z), n);
const slab = (w: number, h: number, d: number, x: number, y: number, z: number, n: number) =>
  part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), n);

// The tools every place uses: how it looks at a spot on the ground, and how it stands things on it.
function site({ kit, art, leg, song, rnd }: Site) {
  const { solid, many, grid, beside } = kit,
    a = leg.from,
    b = leg.to,
    own = { rock: { value: art.rock }, bumps: { value: art.bumps } };
  const calm = (s: number) => smooth(0, 16, Math.min(s - a, b - s)); // every place is flat where it meets the next
  const PULSE = `
    float wave=abs(length(vW.xz-uOrb.xz)-(1.-uBeat)*30.);
    vec3 pulse=mix(cMid, cGlint, .3)*smoothstep(1.3, 0., wave)*uKick;
  `; // each beat runs out from your feet
  const ground = (
    cols: number[],
    height: (d: number, s: number, L: number) => number,
    paint: string,
    helpers = '',
  ) =>
    solid(
      grid(cols, a - 14, b + 14, height),
      lit(
        `
          attribute vec2 at;
          varying vec3 vW, vN;
          varying vec2 vA;
          void main(){
            vW=position;
            vN=normal;
            vA=at;
            gl_Position=projectionMatrix*viewMatrix*vec4(position, 1.);
          }
        `,
        WATER +
          ROCK +
          helpers +
          `
            varying vec3 vW, vN;
            varying vec2 vA;
            void main(){
              vec3 n=normalize(vN), m=n, c=vec3(0.);
              if(n.y<0.)n=-n;
              float d=vA.x, s=vA.y, far=distance(vW, cameraPosition), near=exp(-far*.06), grain=soft(vW.xz*31.)*.5+soft(vW.xz*13.)*.5;
              ${PULSE} ${paint}c*=shade(vW);
              c+=pulse*.12*smoothstep(1., .8, uBeat);
              c*=mix(.8, 1.12, reveal(s));
              c+=cMid*crest(s)*.25;
              gl_FragColor=vec4(mist(c, vW), 1.);
            }
          `,
        own,
        { side: THREE.DoubleSide },
      ),
    );
  // In `move`, p is the point in its own space and vH a number of its own. In `paint`, vL is that point and vP the piece it belongs to.
  const thing = (paint: string, move = '', extra: THREE.ShaderMaterialParameters = {}) =>
    lit(
      `
        attribute float part;
        varying vec3 vW, vN, vL;
        varying float vP, vH;
        void main(){
          vP=part;
          vL=position;
          vH=hash(instanceMatrix[3].xz*.37);
          vec3 p=position, o=vec3(0.), nn=normal;
          ${move} vec4 w=instanceMatrix*vec4(p, 1.);
          w.xyz+=o;
          vW=w.xyz;
          vec3 q=vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2]));
          vN=normalize(mat3(instanceMatrix)*(nn/(q*q)));
          gl_Position=projectionMatrix*viewMatrix*w;
        }
      `,
      WATER +
        ROCK +
        `
          varying vec3 vW, vN, vL;
          varying float vP, vH;
          void main(){
            vec3 n=normalize(vN), m=n, c=vec3(0.), v=normalize(vW-cameraPosition), tone=vH<.34?cLow:vH<.67?cMid:cGlint;
            float s=-vW.z, gone=uPlay-s, flare=gone>0.?exp(-gone*.12):exp(gone*.5), lvl=vH<.34?uLevel.x:vH<.67?uLevel.y:uLevel.z;
            ${paint}c+=cMid*crest(s)*.25;
            gl_FragColor=vec4(mist(c, vW), 1.);
          }
        `,
      own,
      extra,
    );
  const stand = (g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4[]) => {
    if (!at.length) return;
    const o = many(g, m, at);
    if (!m.transparent) o.layers.enable(CAST);
  };
  // The three rocks, scattered: `where` says how often, how far out and how big.
  const boulders = (
    paint: string,
    step: number,
    where: (s: number) => { d: number; y: number; size: Size } | undefined,
  ) => {
    const at: THREE.Matrix4[][] = [[], [], []];
    for (let s = a + 6; s < b - 6; s += step * (0.5 + rnd()))
      for (const side of [-1, 1]) {
        const w = where(s);
        if (w) at[Math.floor(rnd() * 3)].push(beside(s, side * w.d, w.y, w.size, rnd() * 6.28));
      }
    const m = thing(`vec3 a=stone(vW,n,m);${paint}`);
    rocks().forEach((g, i) => stand(plain(g), m, at[i]));
  };
  const bars = (gap: number) => {
    const bar = along(song.period * 4),
      skip = Math.max(1, Math.round(gap / bar));
    return song.beats
      .filter((_, i) => song.pos[i] === 0)
      .filter((t, i) => i % skip === 0 && along(t) > a + 5 && along(t) < b - 5)
      .map(along);
  };
  // Lights on posts for the first beat of each bar.
  const lamps = (
    shape: THREE.BufferGeometry,
    up: number,
    d: number,
    land: (d: number, s: number) => number,
  ) => {
    const at = bars(14).map((s, i) => ({ s, d: i % 2 ? d : -d }));
    stand(
      shape,
      thing(
        `
          c=vP<.5?sunlit(vec3(.2, .17, .14)*(.7+.5*soft(vL.xy*vec2(30., 6.))), n)+cLamp*.03:cLamp*(1.1+1.1*flare+.5*uSnare);
        `,
      ),
      at.map((p) => beside(p.s, p.d, land(p.d, p.s), [1, 1, 1])),
    );
    if (at.length)
      many(
        new THREE.PlaneGeometry(1, 1),
        lit(
          `
            varying vec2 vU;
            varying float vS, vD;
            void main(){
              vU=uv*2.-1.;
              vec4 c=instanceMatrix*vec4(0., 0., 0., 1.);
              vS=-c.z;
              vec4 m=viewMatrix*c;
              vD=-m.z;
              m.xy+=position.xy*(2.4+vD*.03);
              gl_Position=projectionMatrix*m;
            }
          `,
          `
            varying vec2 vU;
            varying float vS, vD;
            void main(){
              float q=uPlay-vS, a=.5+1.6*(q>0.?exp(-q*.12):exp(q*.9)), r=length(vU);
              gl_FragColor=vec4(cLamp*pow(max(0., 1.-r), 4.)*.7*a*exp(-pow(vD*uFog, 1.5)), 1.);
            }
          `,
          {},
          GLOW,
        ),
        at.map((p) => beside(p.s, p.d, land(p.d, p.s) + up, [1, 1, 1])),
      );
  };
  const post = join([pole(0.05, 0.075, 1.7, 0, 0.85, 0, 0, 7), slab(0.26, 0.34, 0.26, 0, 1.8, 0, 1)]);
  return { ...kit, a, b, calm, ground, thing, stand, boulders, bars, lamps, post };
}
const mood = (m: Partial<Mood> & Pick<Mood, 'top' | 'haze'>): Mood => ({
  sun: new THREE.Color(0, 0, 0),
  lamp: new THREE.Color(1, 0.55, 0.2),
  dir: new THREE.Vector3(-0.5, 0.3, -1).normalize(),
  fog: 0.005,
  rain: 0,
  cloud: 0,
  stars: 0,
  aurora: 0,
  ...m,
});
const sun = (x: number, y: number, z = -1) => new THREE.Vector3(x, y, z).normalize(),
  col = (r: number, g: number, b: number) => new THREE.Color(r, g, b);

// Red rock walls in steps, with stone arches over the way.
function canyon(at: Site): Built {
  const { a, b, calm, ground, thing, stand, boulders, beside, strew, air, loud } = site(at),
    { leg, tones, rnd } = at,
    dusk = leg.bright < 0.5;
  const land = (d: number, s: number, L: number) => {
    const e = Math.abs(d),
      foot = 13 + 10 * noise(s * 0.021, d > 0 ? 3 : 8) + 5 * noise(s * 0.09, d > 0 ? 1 : 6),
      t = Math.max(0, Math.min(0.999, (e - foot) / 34)) * 5,
      high = (9 + 58 * L ** 1.3) * (0.65 + 0.6 * noise(s * 0.017, d > 0 ? 11 : 17));
    return (
      calm(s) *
      ((e < foot ? 0 : ((Math.floor(t) + smooth(0, 0.34, t % 1)) / 5) * high) +
        smooth(6, 14, e) * noise(d * 0.2, s * 0.13) * 1.6 +
        0.06 * noise(d * 0.8, s * 0.8))
    );
  };
  ground(
    both([...from(0, 10, 8), ...from(11.5, 66, 46), ...from(72, 220, 9)]),
    land,
    `
      float low=dot(vec3(.4), stone(vW, n, m)), band=soft(vec2(vW.y*.75+soft(vW.xz*.05)*4., 2.))*.65+soft(vec2(vW.y*2.6+soft(vW.xz*.05)*9., 7.))*.35;
      vec3 rock_=mix(vec3(.52, .17, .075), mix(vec3(.8, .42, .2), vec3(.86, .66, .44), smoothstep(.6, .85, band)), smoothstep(.25, .6, band))*(.35+1.9*low);
      vec3 sand=vec3(.62, .33, .17)*(.7+.35*soft(vW.xz*.35)+.35*(grain-.5)*(.3+near));
      float steep=smoothstep(.93, .75, n.y);
      c=mix(sunlit(sand, normalize(n+vec3((grain-.5)*.3, 0., sin(d*4.+soft(vW.xz*.6)*8.)*.06*near))), sunlit(rock_, m), steep);
      c+=orb(vW)*sand+rock_*mix(cGlint, vec3(1., .8, .5), .6)*steep*uTone*1.6*smoothstep(2.6, 0., abs(vW.y-3.-20.*uPitch));
    `,
  );
  const arch = new THREE.TorusGeometry(1, 0.19, 14, 60, Math.PI),
    p = arch.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      k = 1 + 0.22 * (noise(x * 3 + 5, y * 3 + z * 2) - 0.4) + 0.07 * noise(x * 11, y * 11 + z * 7);
    p.setXYZ(i, x * k, y * k, z * (1 + 1.1 * noise(x * 2, y * 2 + 9)));
  }
  arch.computeVertexNormals();
  const arches: THREE.Matrix4[] = [];
  for (let s = a + 46 + rnd() * 30; s < b - 25; s += 70 + rnd() * 90) {
    const r = 15 + 7 * loud(s) + rnd() * 5;
    arches.push(beside(s, 0, -1.5, [r, r * (0.75 + 0.3 * rnd()), r * 1.15]));
  }
  const STRATA = `
    float low=dot(vec3(.4), a), band=soft(vec2(vW.y*.75+vH*9., 2.))*.65+soft(vec2(vW.y*2.6, 7.))*.35;
    c=sunlit(mix(vec3(.52, .17, .075), vec3(.8, .42, .2), smoothstep(.25, .7, band))*(.35+1.9*low), m)+orb(vW)*.3;
  `;
  stand(plain(arch), thing(`vec3 a=stone(vW,n,m);${STRATA}`), arches);
  boulders(STRATA, 13, (s) => {
    const z = 0.3 + rnd() ** 3 * 2.6,
      d = 7 + rnd() * 11;
    return { d, y: land(d, s, loud(s)) + z * 0.1, size: [z * 1.3, z, z] };
  });
  const cactus = join([
      part(new THREE.CapsuleGeometry(0.24, 3, 6, 12).translate(0, 1.6, 0), 0),
      ...[
        [-1, 1.5, 1.2],
        [1, 2.1, 0.9],
      ].flatMap(([x, y, h]) => [
        part(new THREE.CapsuleGeometry(0.15, 0.5, 5, 10).rotateZ(Math.PI / 2).translate(x * 0.35, y, 0), 0),
        part(new THREE.CapsuleGeometry(0.16, h, 5, 10).translate(x * 0.68, y + h / 2, 0), 0),
      ]),
    ]),
    cacti: THREE.Matrix4[] = [];
  for (let s = a + 12; s < b - 12; s += 16 + rnd() * 34) {
    const d = (rnd() < 0.5 ? -1 : 1) * (6.4 + rnd() * 6),
      k = 0.7 + rnd() * 0.9;
    cacti.push(beside(s, d, land(d, s, 0) - 0.1, [k, k, k], rnd() * 6.28));
  }
  stand(
    cactus,
    thing(
      `
        float rib=.6+.4*sin(atan(vL.z, vL.x-(abs(vL.x)>.45?sign(vL.x)*.68:0.))*12.);
        c=sunlit(vec3(.12, .2, .07)*rib, n)*1.5+orb(vW)*.1;
      `,
    ),
    cacti,
  );
  strew(
    tuft(9),
    thing(
      `
        c=(mix(cHaze, cTop, .5)*1.2+cSun*.4)*mix(vec3(.25, .17, .07), vec3(.6, .45, .2), smoothstep(0., .8, vL.y));
      `,
      `
        p.x+=(soft(vec2(instanceMatrix[3].z*.07+uTime*.6, 2.))*.5+uTone*.2+uSnare*.45)*p.y*p.y;
        o=brush(instanceMatrix[3].xyz, p.y);
      `,
      { side: THREE.DoubleSide },
    ),
    a,
    b,
    90,
    (s) => {
      const d = (rnd() < 0.5 ? -1 : 1) * (4.8 + rnd() * 12),
        k = 0.6 + rnd() * 0.7;
      return beside(s, d, land(d, s, 0) - 0.04, [k, k, k], rnd() * 6);
    },
  );
  air(
    240,
    0.02,
    `p.x+=uTime*(1.4+h);p.y+=sin(uTime+h*9.)*.6;`,
    `gl_FragColor=vec4((cSun*.25+cHaze)*smoothstep(1.,.2,r)*fade*.6,1.);`,
  );
  return {
    land: (d, s) => land(d, s, 0),
    mood: dusk
      ? mood({
          top: rgb([0.05, 0.05, 0.15], tones.low, 0.3),
          haze: rgb([0.46, 0.19, 0.13], tones.glint, 0.1),
          sun: col(2.3, 0.8, 0.3),
          dir: sun(-0.35 + rnd() * 0.7, 0.07),
          cloud: 0.5,
          stars: 0.3,
          fog: 0.0046,
        })
      : mood({
          top: rgb([0.09, 0.19, 0.4], tones.low, 0.15),
          haze: rgb([0.62, 0.42, 0.3], tones.glint, 0.06),
          sun: col(2.5, 1.6, 0.9),
          dir: sun(-0.6, 0.42),
          cloud: 0.35,
          fog: 0.0034,
        }),
  };
}

// A black plain between rivers of lava that surge with the bass.
function lava(at: Site): Built {
  const { a, b, calm, ground, solid, grid, thing, stand, boulders, beside, air, loud } = site(at),
    { tones, rnd } = at;
  const bank = (d: number, s: number) => Math.abs(d) - 9 - 3.5 * noise(s * 0.05, d > 0 ? 2 : 6),
    land = (d: number, s: number, L: number) => {
      const e = Math.abs(d),
        k = bank(d, s);
      return (
        calm(s) *
        (-2.2 * smooth(-2, 2, k) +
          smooth(17, 36, k) * (3 + (10 + 50 * L) * ridge(d * 0.022, s * 0.024) ** 2.2) +
          0.5 * noise(d * 0.5, s * 0.45) * smooth(4, 8, e) +
          0.05 * noise(d, s))
      );
    };
  const HOT = `vec3 hot(float x){return vec3(2.1,.3,.02)*x+vec3(1.6,.9,.2)*pow(max(x-.6,0.),2.)*2.;}`;
  ground(
    both([...from(0, 34, 34), ...from(37, 80, 18), ...from(90, 230, 9)]),
    land,
    `
      vec3 a=stone(vW, n, m)*vec3(.17, .15, .16);
      c=sunlit(a, m)+a*orb(vW)*2.;
      float line_=net(vW.xz*.33+(vec2(soft(vW.xz*.6), soft(vW.xz*.6+9.))-.5)*1.4), bankd=smoothstep(.4, -1.9, vW.y)*smoothstep(40., 24., abs(d));
      float open_=(smoothstep(5., 9., abs(d))*smoothstep(34., 18., abs(d))+.10)*smoothstep(.35, .7, soft(vW.xz*.09)+.1);
      c+=hot(line_*open_*(.14+.3*uKick+.55*uTone*smoothstep(.25, .0, abs(fract(s*.03)-uPitch))+.12*uLevel.y)*(.3+near*1.4))+hot(.22+.2*uLevel.x)*bankd*.5;
      c+=hot(.2)*smoothstep(9., 0., vW.y)*smoothstep(16., 30., abs(d))*.12;
    `,
    HOT,
  );
  solid(
    grid(both(from(5, 48, 16)), a - 14, b + 14, () => -0.75),
    lit(
      `
        attribute vec2 at;
        varying vec3 vW;
        varying vec2 vA;
        void main(){
          vA=at;
          vec3 p=position;
          p.y+=.16*sin(at.y*.35+uTime)+.25*uKick*sin(at.y*.2-uTime*3.);
          vW=p;
          gl_Position=projectionMatrix*viewMatrix*vec4(p, 1.);
        }
      `,
      HOT +
        `
          varying vec3 vW;
          varying vec2 vA;
          void main(){
            vec2 g=vec2(vA.x*.5, vA.y*.22-uTime*.35);
            g+=(vec2(soft(g*1.4), soft(g*1.4+7.))-.5)*1.6;
            float f=soft(g)*.5+soft(g*2.3+uTime*.05)*.3+soft(g*5.)*.2, x=smoothstep(.36, .68, f);
            gl_FragColor=vec4(mist(vec3(.03, .012, .008)+hot(x*(.36+.35*uLevel.x+.12*uKick)), vW), 1.);
          }
        `,
    ),
  );
  boulders(
    `
      a*=vec3(.2, .17, .18);
      c=sunlit(a, m)+a*orb(vW)*2.+vec3(3., .5, .05)*(.05+.08*uLevel.x)*smoothstep(5., 0., vW.y)*(.5-.5*n.y);
    `,
    15,
    (s) => {
      const far = rnd() < 0.5,
        tall = far ? 4 + 26 * loud(s) * rnd() : 0.6 + rnd();
      return {
        d: far ? 27 + rnd() * 34 : 5.6 + rnd() * 2.4,
        y: far ? -1 : 0,
        size: far ? [2 + tall * 0.25, tall, 2 + tall * 0.22] : [tall, tall * 0.8, tall],
      };
    },
  );
  // Volcanoes on the horizon, alight down their sides.
  const cone = new THREE.CylinderGeometry(0.12, 1, 1, 60, 26, true).translate(0, 0.5, 0),
    p = cone.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      t = Math.atan2(z, x),
      k = 1 + 0.34 * (noise(t * 3 + 20, y * 2) - 0.5) + 0.12 * noise(t * 9 + 40, y * 6);
    p.setXYZ(
      i,
      x * k * (1.25 - 0.7 * y + 0.45 * y * y),
      y * (1 + 0.06 * noise(t * 4, 3)),
      z * k * (1.25 - 0.7 * y + 0.45 * y * y),
    );
  }
  cone.computeVertexNormals();
  const peaks: THREE.Matrix4[] = [];
  for (let s = a + 90; s < b + 60; s += 150 + rnd() * 80) {
    const side = rnd() < 0.5 ? -1 : 1,
      h = 55 + rnd() * 55;
    peaks.push(
      beside(Math.min(s, b + 40), side * (150 + rnd() * 50), -6, [h * 1.05, h, h * 1.05], rnd() * 6),
    );
  }
  const hill = thing(
    `
      vec3 a=stone(vW*.3, n, m)*.15;
      float t=atan(vL.z, vL.x), run=smoothstep(.62, .8, soft(vec2(t*5.+soft(vec2(vL.y*7., t))*1.3, vL.y*1.5+3.)))*smoothstep(.15, 1., vL.y);
      c=sunlit(a, m)+hot(run*(.5+.5*uLevel.x)+smoothstep(.93, 1.02, vL.y)*(.8+uKick+uSnare));
    `,
  );
  hill.fragmentShader = hill.fragmentShader.replace('void main()', HOT + 'void main()');
  hill.uniforms.uEnds.value.set(-1e9, 1e9);
  stand(plain(cone), hill, peaks);
  hill.uniforms.uEnds.value = new THREE.Vector2(-1e9, 1e9);
  air(
    420,
    0.035,
    `p.y+=uTime*(1.2+h*2.);p.x+=sin(uTime*.7+h*40.)*1.2;`,
    `
      gl_FragColor=vec4(vec3(3., .7, .1)*smoothstep(1., .1, r)*fade*(.6+.8*uLevel.x)*(.5+.5*sin(uTime*(3.+vH*5.)+vH*60.)), 1.);
    `,
  );
  return {
    land: (d, s) => land(d, s, 0),
    mood: mood({
      top: rgb([0.012, 0.008, 0.014], tones.low, 0.3),
      haze: rgb([0.15, 0.042, 0.026], tones.glint, 0.06),
      sun: col(0.35, 0.07, 0.02),
      lamp: col(1, 0.3, 0.06),
      dir: sun(0.2, 0.03),
      cloud: 0.9,
      fog: 0.0052,
    }),
  };
}

// A snowy pass between mountains.
function snow(at: Site): Built {
  const { a, b, calm, ground, thing, stand, boulders, beside, lamps, post, air, loud } = site(at),
    { leg, tones, rnd } = at,
    night = leg.bright < 0.72 || leg.glad < 0.3;
  const land = (d: number, s: number, L: number) => {
    const e = Math.abs(d),
      side = d > 0 ? 0 : 40;
    return (
      calm(s) *
      (smooth(5, 16, e) * (1 + 2.2 * noise(d * 0.09, s * 0.07)) +
        smooth(20, 120, e) *
          (22 + 85 * L) *
          (0.25 +
            0.5 * ridge(d * 0.012 + side, s * 0.014) ** 1.5 +
            0.28 * ridge(d * 0.035, s * 0.035 + side) +
            0.1 * noise(d * 0.1, s * 0.1)) +
        0.05 * noise(d * 0.6, s * 0.6))
    );
  };
  ground(
    both([...from(0, 20, 13), ...from(22, 90, 30), ...from(95, 240, 24)]),
    land,
    `
      vec3 a=stone(vW, n, m)*vec3(.5, .52, .6);
      float cover=smoothstep(.62, .8, n.y+.22*(soft(vW.xz*.12)-.5)+.12*(grain-.5)*near);
      vec3 sn=normalize(n+vec3((grain-.5)*.22, 0., (soft(vW.xz*17.)-.5)*.22)*near+vec3(soft(vW.xz*vec2(.5, .16))-.5, 0., 0.)*.22);
      vec3 white=vec3(.78, .84, .95);
      c=mix(sunlit(a, m), sunlit(white, sn)+white*cTop*.35, cover);
      vec2 g=vW.xz*24.;
      c+=cover*step(.985, hash(floor(g)))*smoothstep(.45, .1, length(fract(g)-.5))*smoothstep(13., 5., far)*(.25+uLevel.z*.5+3.*uHigh)*(cSun*.5+cHaze*2.);
      c+=orb(vW)*white*.8;
      c+=cover*mix(cLow, cGlint, .5)*uAurora*uOpen*.02;
    `,
  );
  const ice = join(
      [0, 1, 2, 3].map((i) =>
        part(
          new THREE.ConeGeometry(0.3 - i * 0.04, 2 - i * 0.3, 6)
            .translate(0, 1 - i * 0.15, 0)
            .rotateZ([0, 0.5, -0.45, 0.2][i])
            .rotateY(i * 1.7),
          0,
        ),
      ),
    ),
    shards: THREE.Matrix4[] = [];
  for (let s = a + 10; s < b - 10; s += 9 + rnd() * 22) {
    const d = (rnd() < 0.5 ? -1 : 1) * (7 + rnd() * 9),
      k = 0.5 + rnd() * 1.5 * (0.4 + loud(s));
    shards.push(beside(s, d, land(d, s, loud(s)) - 0.1, [k, k * 1.3, k], rnd() * 6));
  }
  stand(
    ice,
    thing(
      `
        float rim=pow(1.-abs(dot(v, n)), 2.);
        c=sunlit(vec3(.35, .55, .75), n)*.7+haze(reflect(v, n))*.6+vec3(.55, .72, .85)*(rim*.25+.08+.6*answer(vH)+.12*flare)*(.35+.65*smoothstep(0., 2., vL.y));
      `,
    ),
    shards,
  );
  boulders(
    `
      float cover=smoothstep(.45, .75, n.y+.2*(soft(vW.xz*2.)-.5));
      c=mix(sunlit(a*vec3(.5, .52, .6), m), sunlit(vec3(.78, .84, .95), n), cover)+orb(vW)*a;
    `,
    17,
    (s) => {
      const z = 0.4 + rnd() ** 2 * 3,
        d = 7.5 + rnd() * 18;
      return { d, y: land(d, s, loud(s)), size: [z * 1.3, z, z] };
    },
  );
  lamps(post, 1.8, 5.7, (d, s) => land(d, s, 0));
  air(
    1500,
    0.028,
    `p.y-=uTime*(1.1+h*.9);p.x+=sin(uTime*.6+h*30.)*.8+uTime*.7;`,
    `gl_FragColor=vec4((cHaze*1.6+cSun*.12+cLamp*.05)*smoothstep(1.,.3,r)*fade,1.);`,
  );
  return {
    land: (d, s) => land(d, s, 0),
    mood: night
      ? mood({
          top: rgb([0.007, 0.014, 0.036], tones.low, 0.35),
          haze: rgb([0.04, 0.065, 0.115], tones.glint, 0.3),
          sun: col(0.35, 0.45, 0.62),
          dir: sun(-0.5, 0.32),
          stars: 1,
          aurora: 1.15,
          fog: 0.0044,
        })
      : mood({
          top: rgb([0.12, 0.22, 0.42], tones.low, 0.12),
          haze: rgb([0.5, 0.5, 0.6], tones.glint, 0.1),
          sun: col(1.9, 1.4, 1.1),
          dir: sun(-0.55, 0.22),
          cloud: 0.4,
          fog: 0.004,
        }),
  };
}

// Meadows in bloom under wind turbines that turn with the bars.
function fields(at: Site): Built {
  const { a, b, calm, ground, thing, stand, beside, strew, air, loud } = site(at),
    { leg, tones, rnd } = at,
    gold = leg.bright < 0.62;
  const land = (d: number, s: number, L: number) => {
    const e = Math.abs(d);
    return (
      calm(s) *
      (smooth(4.5, 11, e) * 0.5 +
        smooth(10, 60, e) * (3 + 20 * L) * noise(d * 0.02 + (d > 0 ? 0 : 30), s * 0.018) +
        smooth(80, 230, e) * 30 * noise(d * 0.012, s * 0.01) +
        0.05 * noise(d * 0.7, s * 0.7))
    );
  };
  ground(
    both([...from(0, 14, 12), ...from(16, 80, 26), ...from(88, 235, 12)]),
    land,
    `
      vec3 green=mix(vec3(.10, .2, .035), vec3(.24, .3, .07), soft(vW.xz*.05))*(.6+.55*soft(vW.xz*vec2(1.3, .9))+.4*(grain-.5)*near), path=vec3(.42, .32, .21)*(.75+.35*soft(vW.xz*.6)+.35*(grain-.5)*(.3+near));
      float row=soft(vec2(d*.06+3., s*.02)), patch_=smoothstep(.42, .6, soft(vW.xz*vec2(.055, .03)+7.))*smoothstep(7., 13., abs(d));
      vec3 bloom=row<.4?vec3(.62, .2, .13):row<.6?vec3(.75, .68, .5):vec3(.36, .3, .55);
      green=mix(green, bloom*.6, patch_*(.35+.45*soft(vW.xz*vec2(5., 3.)))*smoothstep(6., 40., far));
      c=sunlit(mix(path, green, smoothstep(3.9, 5.4, abs(d)+1.6*(soft(vW.xz*.9)-.5))), normalize(n+vec3((grain-.5)*.25, 0., 0.)))*1.25+orb(vW)*green*.8;
    `,
  );
  const petals = Array.from({ length: 6 }, (_, i) =>
      part(
        new THREE.CircleGeometry(0.085, 5)
          .scale(1, 0.62, 1)
          .translate(0.095, 0, 0)
          .rotateX(-1.2)
          .rotateY((i * Math.PI) / 3)
          .translate(0, 0.62, 0),
        1,
      ),
    ),
    flower = join([
      part(new THREE.ConeGeometry(0.012, 0.62, 3).translate(0, 0.31, 0), 0),
      part(new THREE.ConeGeometry(0.05, 0.3, 3).rotateZ(0.7).translate(-0.08, 0.16, 0), 0),
      part(new THREE.IcosahedronGeometry(0.045, 0).translate(0, 0.63, 0), 2),
      ...petals,
    ]);
  const SWAY = `
    float gust=soft(instanceMatrix[3].xz*.06+vec2(uTime*.6, 0.));
    p.x+=(gust*.45+.05*sin(uTime*2.+vH*20.)+.5*uSnare*(.4+gust))*p.y*p.y;
    p.y*=1.+.22*uKick*step(.4, fract(vH*7.));
    o=brush(instanceMatrix[3].xyz, p.y*1.3);
  `;
  const spot = (s: number, k: number) => {
    const d = (rnd() < 0.5 ? -1 : 1) * (4.9 + rnd() ** 1.5 * 24);
    return noise(d * 0.13, s * 0.1) + rnd() * 0.3 < 0.42
      ? undefined
      : beside(s, d, land(d, s, loud(s)) - 0.03, [k, k, k], rnd() * 6.28);
  };
  strew(
    flower,
    thing(
      `
        vec3 petal=vH<.25?vec3(.8, .16, .1):vH<.45?vec3(.9, .7, .2):vH<.62?vec3(.42, .36, .75):vH<.78?mix(cMid, vec3(.9), .3):vec3(.92, .88, .8);
        vec3 a=vP<.5?vec3(.1, .2, .04):vP<1.5?petal*petal*(.75+2.*length(vL.xz)):vec3(.9, .6, .1);
        if(vP>.5&&n.y<0.)n=-n;
        c=a*(mix(cHaze, cTop, .5)*1.4+cSun*(.35+.4*pow(max(dot(v, uSunDir), 0.), 2.)))+a*orb(vW)+petal*step(.5, vP)*.8*answer(vH);
      `,
      SWAY,
      { side: THREE.DoubleSide },
    ),
    a,
    b,
    Math.round(850 + 500 * leg.busy),
    (s) => spot(s, 1 + rnd() * 0.8),
  );
  strew(
    tuft(8),
    thing(
      `
        c=(mix(cHaze, cTop, .5)*1.3+cSun*(.25+.7*pow(max(dot(v, uSunDir), 0.), 3.)))*mix(vec3(.04, .09, .015), vec3(.3, .4, .1), smoothstep(0., .8, vL.y));
      `,
      SWAY,
      { side: THREE.DoubleSide },
    ),
    a,
    b,
    620,
    (s) => spot(s, 0.5 + rnd() * 0.5),
  );
  const wing = (i: number) =>
      part(
        new THREE.ConeGeometry(0.75, 15, 5)
          .scale(1, 1, 0.22)
          .translate(0.3, 7.8, 1.5)
          .rotateZ((i * Math.PI * 2) / 3),
        1,
      ),
    mill = join([
      pole(0.42, 0.95, 30, 0, -15, 0, 0, 14),
      slab(1.3, 1.3, 3.4, 0, 0, 0, 0),
      wing(0),
      wing(1),
      wing(2),
      part(new THREE.SphereGeometry(0.8, 12, 8).translate(0, 0, 1.6), 0),
      part(new THREE.SphereGeometry(0.28, 8, 6).translate(0, 1, -1), 2),
    ]),
    mills: THREE.Matrix4[] = [];
  for (let s = a + 60 + rnd() * 40; s < b; s += 65 + rnd() * 70) {
    const d = (rnd() < 0.5 ? -1 : 1) * (38 + rnd() * 70),
      k = 0.75 + rnd() * 0.5;
    mills.push(beside(s, d, land(d, s, loud(s)) + 29 * k, [k, k, k], (rnd() - 0.5) * 0.7));
  }
  stand(
    mill,
    thing(
      `c=vP>1.5?vec3(1.,.08,.04)*(.4+5.*uBeat):sunlit(vec3(.82),n)*1.15;`,
      `
        if(part>.5&&part<1.5){
          float t=uRoll*6.2832+uTime*.35+vH*6., cs=cos(t), sn=sin(t);
          p.xy=mat2(cs, sn, -sn, cs)*p.xy;
          nn.xy=mat2(cs, sn, -sn, cs)*nn.xy;
        }
      `,
    ),
    mills,
  );
  air(
    260,
    0.03,
    `p.x+=uTime*(.7+h)+sin(uTime+h*20.)*.6;p.y+=sin(uTime*.8+h*30.)*.8;`,
    `
      gl_FragColor=vec4(mix(vec3(1., .9, .7), cGlint, vH)*smoothstep(1., .2, r)*fade*(.25+.6*uLevel.z), 1.);
    `,
  );
  return {
    land: (d, s) => land(d, s, 0),
    mood: gold
      ? mood({
          top: rgb([0.09, 0.13, 0.28], tones.low, 0.22),
          haze: rgb([0.6, 0.36, 0.22], tones.glint, 0.1),
          sun: col(2.5, 1.25, 0.5),
          dir: sun(-0.4 + rnd() * 0.5, 0.13),
          cloud: 0.65,
          fog: 0.0036,
        })
      : mood({
          top: rgb([0.09, 0.22, 0.5], tones.low, 0.1),
          haze: rgb([0.36, 0.47, 0.6], tones.glint, 0.07),
          sun: col(2, 1.7, 1.2),
          dir: sun(-0.7, 0.5),
          cloud: 0.8,
          fog: 0.0029,
        }),
  };
}

// A stone way high above the clouds, between floating islands that rise and sink with the song.
function sky(at: Site): Built {
  const { a, b, ground, solid, grid, thing, stand, beside, strew, lamps, air, loud } = site(at),
    { leg, tones, rnd } = at,
    late = leg.bright < 0.7;
  const edge = (d: number, s: number) =>
      Math.abs(d) + 1.7 * (noise(s * 0.3, d > 0 ? 3 : 9) - 0.5) + 0.8 * (noise(s * 1.1, d > 0 ? 5 : 1) - 0.5),
    land = (d: number, s: number) =>
      -6 * smooth(6.6, 10.5, edge(d, s)) ** 0.6 + 0.05 * noise(d * 0.8, s * 0.8);
  ground(
    both(from(0, 10.5, 16)),
    land,
    `
      vec2 g=vec2(d*.62, s*.42+.5*step(1., mod(floor(d*.62), 2.))), f=fract(g);
      float k=hash(floor(g)), gap=smoothstep(.0, .05, min(min(f.x, 1.-f.x)/.62*.62, min(f.y, 1.-f.y))), paved=smoothstep(4.9, 4.3, abs(d)+.8*(soft(vW.xz)-.5));
      vec3 a=stone(vW, n, m), tile_=vec3(.6, .56, .52)*(.6+.4*k)*(.35+.65*gap)*(.75+.5*soft(vW.xz*3.)), grass=mix(vec3(.09, .19, .05), vec3(.26, .32, .09), soft(vW.xz*.8))*(.7+.6*grain);
      c=mix(sunlit(mix(grass, tile_, paved), n), sunlit(a*.7, m), smoothstep(.75, .45, n.y))*1.15+orb(vW)*tile_;
      c+=mix(cMid, cGlint, k)*paved*gap*uTone*1.2*smoothstep(.16, .05, abs(k-uPitch))*exp(-abs(s-uPlay-14.)*.06);
    `,
  );
  const isle = new THREE.IcosahedronGeometry(1, 12),
    p = isle.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      n = noise(x * 2.3 + 5, z * 2.3 + y) * 0.5 + noise(x * 6, z * 6 + y * 5) * 0.22 + 0.62;
    p.setXYZ(
      i,
      x * n * (y < 0 ? 1 - 0.35 * -y : 1),
      y > 0 ? y * 0.13 * n : -((-y) ** 1.3) * 1.25 * (0.6 + 0.7 * noise(x * 4 + 3, z * 4)),
      z * n * (y < 0 ? 1 - 0.35 * -y : 1),
    );
  }
  isle.computeVertexNormals();
  const isles: THREE.Matrix4[] = [];
  for (let s = a + 12; s < b + 10; s += 7 + rnd() * 13) {
    const near = rnd() < 0.35,
      d = (rnd() < 0.5 ? -1 : 1) * (near ? 17 + rnd() * 14 : 36 + rnd() * 120),
      k = near ? 2.5 + rnd() * 4 : 6 + rnd() * 17;
    isles.push(
      beside(
        s,
        d,
        near ? -5 + rnd() * 7 + 6 * loud(s) : -14 + rnd() * 22 + 38 * loud(s) * rnd(),
        [k * 1.25, k, k],
        rnd() * 6,
      ),
    );
  }
  stand(
    plain(isle),
    thing(
      `
        vec3 a=stone(vW, n, m);
        float top=smoothstep(.55, .8, n.y)*step(-.05, vL.y);
        vec3 grass=mix(vec3(.1, .2, .05), vec3(.28, .33, .1), soft(vW.xz*.4));
        c=sunlit(mix(a*.85, grass, top), mix(m, n, top))*1.15+tone*answer(vH)*.4*smoothstep(-.3, -1.2, vL.y);
      `,
      `o.y=(sin(uTime*(.3+vH*.3)+vH*30.)*.5+uKick*.45)*(1.+vH);`,
    ),
    isles,
  );
  const clouds = solid(
    grid(both([...from(0, 60, 14), ...from(70, 600, 18, 1.5)]), a - 14, b + 330, () => -19, 5),
    lit(
      `
        attribute vec2 at;
        varying vec3 vW;
        varying float vK;
        void main(){
          vec3 p=position;
          vec2 g=p.xz*.022+vec2(uTime*.02, 0.);
          vK=soft(g)*.55+soft(g*2.3+4.)*.3+soft(g*5.)*.15;
          p.y+=(vK-.5)*15.;
          vW=p;
          gl_Position=projectionMatrix*viewMatrix*vec4(p, 1.);
        }
      `,
      `
        varying vec3 vW;
        varying float vK;
        void main(){
          vec3 n=normalize(cross(dFdx(vW), dFdy(vW)));
          if(n.y<0.)n=-n;
          float puff=soft(vW.xz*.16+uTime*.05)*.6+soft(vW.xz*.4)*.4;
          vec3 v=normalize(vW-cameraPosition), c=(mix(cHaze, cTop, .25)*(.62+.75*vK+.25*puff)+cSun*(.05+.3*max(dot(n, uSunDir), 0.)+.16*pow(max(dot(v, uSunDir), 0.), 6.)));
          c+=cMid*uKick*.05*puff;
          gl_FragColor=vec4(mist(c, vW), 1.);
        }
      `,
    ),
  );
  (clouds.material as THREE.ShaderMaterial).uniforms.uEnds.value.y = 1e9;
  strew(
    tuft(8),
    thing(
      `
        c=(mix(cHaze, cTop, .5)*1.2+cSun*.35)*mix(vec3(.05, .1, .02), vec3(.34, .4, .14), smoothstep(0., .8, vL.y));
      `,
      `
        p.x+=(soft(vec2(instanceMatrix[3].z*.1+uTime*.8, 1.))*.6+uTone*.2+uSnare*.45)*p.y*p.y;
        o=brush(instanceMatrix[3].xyz, p.y);
      `,
      { side: THREE.DoubleSide },
    ),
    a,
    b,
    300,
    (s) => {
      const d = (rnd() < 0.5 ? -1 : 1) * (4.7 + rnd() * 2.2),
        k = 0.4 + rnd() * 0.5;
      return edge(d, s) > 7 ? undefined : beside(s, d, land(d, s) - 0.03, [k, k, k], rnd() * 6);
    },
  );
  lamps(
    join([
      pole(0.3, 0.36, 0.3, 0, 0.15, 0, 0, 8),
      pole(0.17, 0.22, 2.1, 0, 1.2, 0, 0, 10),
      pole(0.32, 0.2, 0.26, 0, 2.35, 0, 0, 8),
      part(new THREE.OctahedronGeometry(0.26).translate(0, 2.95, 0), 1),
    ]),
    2.95,
    5.6,
    land,
  );
  air(
    300,
    0.03,
    `p.x+=uTime*(1.+h);p.y+=sin(uTime+h*20.)*.7;`,
    `
      gl_FragColor=vec4(mix(vec3(1.), cGlint, vH*.7)*smoothstep(1., .2, r)*fade*(.15+.4*uLevel.z), 1.);
    `,
  );
  return {
    land,
    mood: late
      ? mood({
          top: rgb([0.09, 0.1, 0.3], tones.low, 0.3),
          haze: rgb([0.62, 0.33, 0.36], tones.glint, 0.12),
          sun: col(2.3, 1.1, 0.7),
          dir: sun(0.3 - rnd() * 0.7, 0.1),
          cloud: 0.55,
          stars: 0.3,
          fog: 0.0032,
        })
      : mood({
          top: rgb([0.1, 0.25, 0.56], tones.low, 0.1),
          haze: rgb([0.36, 0.46, 0.66], tones.glint, 0.08),
          sun: col(1.7, 1.45, 1.1),
          dir: sun(-0.6, 0.45),
          cloud: 0.45,
          fog: 0.0026,
        }),
  };
}

// The sea floor: coral, kelp, jellyfish that swim on the beat, and light coming down from the waves.
function reef(at: Site): Built {
  const { a, b, calm, ground, solid, grid, thing, stand, boulders, beside, strew, air, loud } = site(at),
    { leg, tones, rnd } = at;
  const land = (d: number, s: number, L: number) => {
    const e = Math.abs(d),
      foot = 24 + 12 * noise(s * 0.03, d > 0 ? 2 : 7);
    return (
      calm(s) *
      (smooth(6, 14, e) * 2.4 * noise(d * 0.13, s * 0.11) +
        smooth(foot, foot + 22, e) * (5 + 34 * L) * (0.5 + 0.8 * noise(d * 0.06, s * 0.05)) +
        0.1 * noise(d * 0.6, s * 0.6))
    );
  };
  ground(
    both([...from(0, 16, 13), ...from(18, 70, 28), ...from(78, 200, 8)]),
    land,
    `
      vec3 sand=vec3(.5, .46, .36)*(.7+.3*soft(vW.xz*.4)+.3*(grain-.5)*near), a=stone(vW, n, m)*vec3(.6, .7, .65);
      float rib=sin(s*3.+soft(vW.xz*.5)*8.);
      float caust=net(vW.xz*.42+vec2(uTime*.12, 0.))*.6+net(vW.xz*.7-uTime*.1)*.4, steep=smoothstep(.85, .6, n.y);
      vec3 grow=mix(cMid, cLow, soft(vW.xz*.3))*smoothstep(.55, .8, soft(vW.xz*.55))*.5;
      c=sunlit(mix(sand, a+grow*.35, max(steep, smoothstep(11., 18., abs(d))*.7)), normalize(mix(n, m, steep)+vec3(0., 0., rib*.1*near)));
      c+=cSun*caust*.35*max(n.y, 0.)*sand*(1.+uLevel.y)+orb(vW)*sand;
    `,
  );
  solid(
    grid(both([...from(0, 60, 12), 100, 180, 300]), a - 14, b + 14, () => 25, 6),
    lit(
      `
        varying vec3 vW;
        void main(){
          vec3 p=position;
          p.y+=soft(p.xz*.09+uTime*.2)*2.5;
          vW=p;
          gl_Position=projectionMatrix*viewMatrix*vec4(p, 1.);
        }
      `,
      WATER +
        `
          varying vec3 vW;
          void main(){
            float l=net(vW.xz*.16+uTime*.05)*.6+net(vW.xz*.31-uTime*.07)*.4;
            gl_FragColor=vec4(mist(mix(cHaze*1.6, cSun, .25)+cSun*l*(.8+.7*uTone), vW), 1.);
          }
        `,
      {},
      { side: THREE.DoubleSide },
    ),
  );
  // Coral grows by branching.
  const limbs: THREE.BufferGeometry[] = [],
    grow = (m: THREE.Matrix4, long: number, thick: number, deep: number) => {
      limbs.push(
        part(
          new THREE.CylinderGeometry(thick * 0.7, thick, long, 6).translate(0, long / 2, 0).applyMatrix4(m),
          deep,
        ),
      );
      if (!deep) {
        limbs.push(
          part(new THREE.SphereGeometry(thick * 0.95, 6, 5).translate(0, long, 0).applyMatrix4(m), -1),
        );
        return;
      }
      for (let i = 0; i < 3; i++)
        grow(
          m
            .clone()
            .multiply(new THREE.Matrix4().makeTranslation(0, long * 0.95, 0))
            .multiply(new THREE.Matrix4().makeRotationY(i * 2.1 + deep))
            .multiply(new THREE.Matrix4().makeRotationZ(0.42 + 0.18 * noise(i * 3, deep * 5))),
          long * 0.74,
          thick * 0.7,
          deep - 1,
        );
    };
  grow(new THREE.Matrix4(), 0.8, 0.16, 3);
  const tubes = join(
    Array.from({ length: 9 }, (_, i) => {
      const h = 0.7 + 1.5 * noise(i * 7, 3);
      return part(
        new THREE.CylinderGeometry(0.17, 0.11, h, 9, 1, true)
          .translate(0, h / 2, 0)
          .rotateZ(0.32 * Math.cos(i * 2.4))
          .rotateX(0.32 * Math.sin(i * 2.4))
          .translate(Math.cos(i * 2.4) * 0.06 * i, 0, Math.sin(i * 2.4) * 0.06 * i),
        1 - (i % 2),
      );
    }),
  );
  const near = (big: number) => (s: number) => {
      const d = (rnd() < 0.5 ? -1 : 1) * (6 + rnd() ** 1.3 * 20),
        k = big * (0.5 + rnd());
      return beside(s, d, land(d, s, loud(s)) - 0.08, [k, k, k], rnd() * 6.28);
    },
    CORAL = `
      vec3 a=mix(tone, vH<.5?vec3(1., .32, .22):vec3(1., .62, .32), .75);
      c=sunlit(a*(.6+.3*vL.y), n)*2.6+a*vec3(.16, .15, .14)+a*orb(vW)+a*.9*answer(vH)*smoothstep(.2, 2.2, vL.y)+cSun*a*.25*max(n.y, 0.)*net(vW.xz*.5+uTime*.12);
    `;
  strew(join(limbs), thing(CORAL), a, b, Math.round(26 + 22 * leg.busy), near(1));
  strew(tubes, thing(CORAL, '', { side: THREE.DoubleSide }), a, b, 26, near(1.1));
  boulders(
    `
      a*=vec3(.6, .7, .65);
      vec3 grow=mix(cMid, cLow, vH)*smoothstep(.5, .8, soft(vW.xz*1.3+vW.y))*.5;
      c=sunlit(a+grow*.5, m)+orb(vW)*a+cSun*a*.4*max(n.y, 0.)*net(vW.xz*.4+uTime*.12);
    `,
    9,
    (s) => {
      const z = 0.4 + rnd() ** 2 * 3,
        d = 6.5 + z + rnd() * 16;
      return { d, y: land(d, s, loud(s)), size: [z * 1.2, z * (0.7 + rnd()), z] };
    },
  );
  const leaf = new THREE.PlaneGeometry(0.42, 1, 2, 14).translate(0, 0.5, 0),
    kelp = join(
      [0, 1, 2, 3].map((i) =>
        part(
          leaf
            .clone()
            .translate(0.35, 0, 0)
            .rotateY(i * 1.7),
          0,
        ),
      ),
    );
  strew(
    kelp,
    thing(
      `
        c=sunlit(mix(vec3(.05, .13, .05), vec3(.28, .34, .08), vL.y), vec3(0., 1., 0.))*1.6+cSun*.05*vL.y+orb(vW)*.05;
      `,
      `
        float w_=p.y*p.y;
        p.xz*=mix(1., .72+.28*sin(p.y*30.+vH*9.), .6);
        p.xz*=1.-w_*p.y;
        p.x+=(sin(uTime*.8+p.y*5.+vH*20.)*.9+uKick*.7)*w_*1.1;
        p.z+=cos(uTime*.6+p.y*4.+vH*9.)*w_*.8;
        {
          vec2 d=instanceMatrix[3].xz-uOrb.xz;
          o.xz=d/max(1., length(d))*exp(-dot(d, d)*.02)*w_*2.5;
        }
      `,
      { side: THREE.DoubleSide },
    ),
    a,
    b,
    34,
    (s) => {
      const d = (rnd() < 0.5 ? -1 : 1) * (10 + rnd() * 24);
      return beside(s, d, land(d, s, loud(s)) - 0.2, [1.1, 6 + rnd() * 9, 1.1], rnd() * 6);
    },
  );
  // Shoals of small fish circle over the way.
  const fish = join([
      part(new THREE.OctahedronGeometry(1).scale(0.05, 0.11, 0.26), 0),
      part(
        new THREE.ConeGeometry(0.1, 0.18, 3)
          .rotateX(Math.PI / 2)
          .scale(0.3, 1, 1)
          .translate(0, 0, 0.3),
        1,
      ),
    ]),
    shoal: THREE.Matrix4[] = [];
  for (let s = a + 20; s < b - 10; s += 26 + rnd() * 30)
    for (let i = 0, d = (rnd() - 0.5) * 26, y = 5 + rnd() * 7; i < 34; i++)
      shoal.push(
        beside(s + (rnd() - 0.5) * 7, d + (rnd() - 0.5) * 7, y + (rnd() - 0.5) * 3, [1.5, 1.5, 1.5]),
      );
  stand(
    fish,
    thing(
      `c=sunlit(mix(vec3(.75),tone,.45),n)*1.8+haze(reflect(v,n))*.5+tone*answer(vH)*.5;`,
      `
        float t=uTime*.5+instanceMatrix[3].y*.4;
        p.x+=sin(uTime*11.+vH*40.+p.z*5.)*.07*(p.z+.3);
        o=vec3(cos(t)*5., sin(t*1.7+vH*6.)*.5+uKick*.4*(vH-.5), sin(t)*5.);
        float cs=cos(-t), sn=sin(-t);
        p.xz=mat2(cs, sn, -sn, cs)*p.xz;
        vec3 fd=instanceMatrix[3].xyz+o-uOrb;
        o+=normalize(fd)*4.5*exp(-dot(fd, fd)*.035);
        o.xz*=1.+.22*uSnare; // the shoal bursts apart and closes again
      `,
    ),
    shoal,
  );
  const jelly = join([
      part(new THREE.SphereGeometry(1, 22, 10, 0, 6.2832, 0, 1.7), 0),
      ...Array.from({ length: 9 }, (_, i) =>
        part(
          new THREE.CylinderGeometry(0.035, 0.008, 3.2, 4, 10).translate(
            Math.cos(i * 0.7) * 0.6,
            -1.7,
            Math.sin(i * 0.7) * 0.6,
          ),
          1,
        ),
      ),
    ]),
    swarm: THREE.Matrix4[] = [];
  for (let s = a + 15; s < b; s += 13 + rnd() * 22) {
    const k = 0.5 + rnd() * 1.1;
    swarm.push(beside(s, (rnd() < 0.5 ? -1 : 1) * (4 + rnd() * 18), 5.5 + rnd() * 9, [k, k, k]));
  }
  stand(
    jelly,
    thing(
      `
        float rim=pow(1.-abs(dot(v, n)), 1.6);
        c=mix(tone, vec3(1.), .15)*(vP<.5?.08+rim*.5+.6*answer(vH):.14)*(.7+.4*lvl);
      `,
      `
        float sq=max(uSnare, uKick*.6)*.8;
        if(part<.5)p.xz*=1.-.28*sq*smoothstep(1., -.2, p.y);
        else{
          p.x+=sin(uTime*1.6+p.y*2.+vH*9.)*.16*-p.y*.5;
          p.z+=cos(uTime*1.3+p.y*2.)*.1*-p.y*.5;
        }
        o.y=sin(uTime*.4+vH*20.)*1.2+sq*.5;
      `,
      { ...GLOW, side: THREE.DoubleSide },
    ),
    swarm,
  );
  // Shafts of light.
  const shaft: THREE.Matrix4[] = [];
  for (let s = a + 8; s < b; s += 8 + rnd() * 12)
    shaft.push(beside(s, (rnd() - 0.5) * 60, 12, [2 + rnd() * 5, 30, 1], (rnd() - 0.5) * 0.5));
  stand(
    part(new THREE.PlaneGeometry(1, 1).rotateZ(0.22), 0),
    thing(
      `
        float x=vL.x+vL.y*.22;
        c=cSun*(.05+.06*uLevel.y)*smoothstep(.5, .0, abs(x))*smoothstep(-.5, .45, vL.y)*(.5+.5*sin(uTime*.5+vH*30.));
      `,
      '',
      { ...GLOW, side: THREE.DoubleSide },
    ),
    shaft,
  );
  air(
    260,
    0.05,
    `p.y+=uTime*(.8+h);p.x+=sin(uTime*2.+h*40.)*.2;`,
    `
      gl_FragColor=vec4((cSun*.5+.05)*(smoothstep(.18, .02, abs(r-.75))+smoothstep(.3, .1, length(u-vec2(-.3, .3))))*fade*.6, 1.);
    `,
  );
  return {
    land: (d, s) => land(d, s, 0),
    mood: mood({
      top: rgb([0.022, 0.15, 0.2], tones.low, 0.18),
      haze: rgb(leg.bright > 0.45 ? [0.012, 0.1, 0.15] : [0.007, 0.045, 0.085], tones.glint, 0.12),
      sun: col(0.55, 1.05, 1),
      dir: sun(-0.25, 1, -0.7),
      fog: 0.0125,
    }),
  };
}

// A round passage through the ground. It opens like a horn at both ends, so from outside it is a wall with a way in.
function bore({ kit, leg }: Site, wide: number, high: number, rough: number) {
  const a = leg.from,
    b = leg.to,
    N = 56,
    pos: number[] = [],
    at: number[] = [],
    idx: number[] = [],
    rows: number[] = [];
  for (const e of [0, 0.5, 1.1, 1.8, 2.8, 4, 6]) rows.push(a + e);
  for (let s = a + 8; s < b - 7; s += 2) rows.push(s);
  for (const e of [6, 4, 2.8, 1.8, 1.1, 0.5, 0]) rows.push(b - e);
  for (const s of rows) {
    const x = kit.centre(s),
      L = kit.loud(s),
      horn = 1 + 9 * Math.exp(-Math.min(s - a, b - s) / 0.9),
      swell = rough ? 0.75 + 0.8 * L * noise(s * 0.03, 4) + 0.35 * noise(s * 0.09, 9) : 1;
    for (let i = 0; i <= N; i++) {
      const t = -0.35 + ((Math.PI + 0.7) * i) / N,
        c = Math.cos(t),
        sn = Math.sin(t),
        r =
          horn *
          (1 + rough * (noise(i * 0.42, s * 0.16) - 0.45) + rough * 0.5 * (noise(i * 1.1, s * 0.45) - 0.5));
      pos.push(x + c * Math.max(8.4, wide * swell * r), Math.max(-0.6, sn * high * swell * r), -s);
      at.push(i / N, s);
    }
  }
  for (let r = 0; r < rows.length - 1; r++)
    for (let c = 0; c < N; c++) {
      const i = r * (N + 1) + c;
      idx.push(i, i + N + 1, i + 1, i + 1, i + N + 1, i + N + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('at', new THREE.Float32BufferAttribute(at, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const TUBE = `
  attribute vec2 at;
  varying vec3 vW, vN;
  varying vec2 vA;
  void main(){
    vW=position;
    vN=normal;
    vA=at;
    gl_Position=projectionMatrix*viewMatrix*vec4(position, 1.);
  }
`;
const whole = (
  m: THREE.ShaderMaterial,
  solid: (g: THREE.BufferGeometry, m: THREE.Material) => unknown,
  g: THREE.BufferGeometry,
) => {
  solid(g, m);
  m.uniforms.uEnds.value = new THREE.Vector2(-1e9, 1e9);
};

// Crystals that light up with the notes: low ones with the bass, tall ones with the melody.
function cave(at: Site): Built {
  const { a, b, ground, solid, thing, stand, beside, air, loud } = site(at),
    { art, leg, tones, rnd } = at,
    wide = 13 + 5 * leg.bass,
    high = 9 + 7 * leg.loud,
    land = (d: number, s: number) =>
      smooth(4.5, 10, Math.abs(d)) * (0.3 + 1.7 * noise(d * 0.25, s * 0.2)) + 0.06 * noise(d * 0.8, s * 0.8);
  const GLOWS = `
    vec3 glows(vec3 w){
      float k=soft(vec2(w.z*.07, 3.+step(0., w.x)*5.));
      return(mix(vec3(.5, .46, .42), cMid, smoothstep(.3, .7, k)*.35)*(.26+.16*uLevel.x*(.3+uBeat))+vec3(.5, .55, .65)*.12*uLevel.y*soft(w.zy*.2))*(.5+k);
    }
  `;
  whole(
    lit(
      TUBE,
      ROCK +
        GLOWS +
        `
          varying vec3 vW, vN;
          varying vec2 vA;
          void main(){
            vec3 n=normalize(vN), m;
            if(dot(n, vW-cameraPosition)>0.)n=-n;
            vec3 a=stone(vW, n, m)*vec3(.75, .78, .9);
            vec3 c=a*glows(vW)*(1.4-vW.y*.05)*(.6+.6*m.y*m.y+.4*abs(m.x))+a*orb(vW)*1.6+a*mix(cHaze, cTop, .5);
            float vein=smoothstep(.04, .0, abs(soft(vW.zy*.35+vW.x*.2)-.5))*smoothstep(.5, .7, soft(vW.zy*.09+4.));
            c+=vec3(.6, .58, .5)*vein*(.04+.5*uHigh);
            gl_FragColor=vec4(mist(c+cMid*crest(-vW.z)*.4, vW), 1.);
          }
        `,
      { rock: { value: art.rock }, bumps: { value: art.bumps } },
      { side: THREE.DoubleSide },
    ),
    solid,
    bore(at, wide, high, 0.55),
  );
  ground(
    both(from(0, 26, 20)),
    land,
    `
      vec3 a=stone(vW, n, m)*vec3(.7, .73, .85);
      c=a*glows(vW)*1.5+a*orb(vW)*1.8+a*mix(cHaze, cTop, .5);
      float pool=smoothstep(.5, .62, soft(vW.xz*vec2(.16, .1)+5.))*smoothstep(.5, .1, vW.y);
      vec3 w=ripple(vW.xz, .6), v=normalize(vW-cameraPosition);
      c=mix(c, a*.1+glows(vW+w*9.)*(.18+1.2*pow(1.-max(-v.y, 0.), 4.))+orb(vW)*.05, pool*.9);
    `,
    GLOWS,
  );
  const shard = (h: number, r: number, tx: number, tz: number) =>
      part(
        mergeGeometries([
          new THREE.CylinderGeometry(r, r * 0.8, h, 6).toNonIndexed(),
          new THREE.ConeGeometry(r, r * 2.2, 6).translate(0, h / 2 + r * 1.1, 0).toNonIndexed(),
        ])!
          .translate(0, h / 2, 0)
          .rotateX(tx)
          .rotateZ(tz),
        0,
      ),
    crystal = join([
      shard(2.2, 0.26, 0, 0.08),
      shard(1.4, 0.2, 0.5, 0.3),
      shard(1.7, 0.17, -0.4, -0.35),
      shard(1, 0.15, 0.3, -0.7),
      shard(0.8, 0.14, -0.6, 0.6),
      shard(1.1, 0.12, 0.8, 0),
    ]);
  crystal.computeVertexNormals();
  const up: THREE.Matrix4[] = [],
    flip = new THREE.Matrix4().makeRotationX(Math.PI);
  for (let s = a + 5; s < b - 5; s += 1.6 + rnd() * (5 - 3 * leg.busy)) {
    const side = rnd() < 0.5 ? -1 : 1,
      L = loud(s),
      k = 0.4 + rnd() ** 2 * 2.2 * (0.5 + L),
      d = side * (6.2 + k * 0.6 + rnd() * (wide - 9));
    up.push(beside(s, d, land(d, s) - 0.15, [k, k * (0.8 + 0.7 * rnd()), k], rnd() * 6));
    if (rnd() < 0.5) {
      const z = 0.6 + rnd() * 1.7,
        x = side * -(4 + rnd() * 2.5);
      up.push(beside(s, x, high * 0.84, [z, z * 1.3, z], rnd() * 6).multiply(flip));
    }
  }
  stand(
    crystal,
    thing(
      `
        float rim=pow(1.-abs(dot(v, n)), 1.8), deep=soft(vL.xy*5.+vH*9.)*.6+.4;
        vec3 t=mix(tone, vec3(.8, .78, .82), .45);
        c=t*(.10+.16*deep+.25*rim+.12*n.y+(.8*answer(vH)+.12*lvl)*deep+.3*flare*deep)+vec3(.6)*pow(max(dot(reflect(v, n), normalize(uOrb-vW)), 0.), 8.);
      `,
    ),
    up,
  );
  air(
    260,
    0.03,
    `p.y+=sin(uTime*.5+h*30.)*.8+uTime*.15;p.x+=sin(uTime*.3+h*50.);`,
    `gl_FragColor=vec4(vec3(.8,.75,.65)*smoothstep(1.,.1,r)*fade*(.1+.25*uLevel.z),1.);`,
  );
  return {
    land,
    mood: mood({
      top: rgb([0.006, 0.006, 0.009], tones.low, 0.15),
      haze: rgb([0.018, 0.018, 0.024], tones.low, 0.2),
      fog: 0.0085,
      lamp: col(0.7, 0.8, 1),
    }),
  };
}

// A road tunnel: a ring of light on every beat, and walls that show the sound like the bars on a stereo.
function tunnel(at: Site): Built {
  const { a, b, ground, solid, stand, beside, thing, air } = site(at),
    { leg, song, tones } = at,
    wide = 9.4,
    high = 8.2,
    land = (d: number) => (Math.abs(d) > 6.9 ? 0.22 : 0);
  whole(
    lit(
      TUBE,
      `
        varying vec3 vW, vN;
        varying vec2 vA;
        void main(){
          vec3 n=normalize(vN);
          if(dot(n, vW-cameraPosition)>0.)n=-n;
          float s=vA.y, u=min(vA.x, 1.-vA.x)*2., far=distance(vW, cameraPosition);
          vec2 g=vec2(s*.8, u*34.), f=fract(g);
          float bar=hash(vec2(floor(g.x), 7.)), lvl=bar<.34?uLevel.x:bar<.67?uLevel.y:uLevel.z, row=floor(g.y)/34., reach=.16+.74*lvl*(.35+.65*abs(sin(floor(g.x)*.9+uTime*1.3)))*(.9+.1*uBeat);
          float dot_=smoothstep(.08, .16, f.x)*smoothstep(.92, .84, f.x)*smoothstep(.1, .25, f.y)*smoothstep(.9, .75, f.y), on=step(row, reach)*step(.15, row), seam=smoothstep(.0, .05, abs(fract(s/8.)-.5));
          vec3 tone=cLamp*mix(vec3(.8, .8, .85), vec3(1.), row);
          vec3 wall=vec3(.16, .155, .145)*(.55+.5*soft(vec2(s*.5, u*9.))+.2*soft(vec2(s*3., u*2.)))*seam;
          float inside=smoothstep(1., 3., min(s-uFrom, uTo-s));
          vec3 c=wall*(cLamp*(.5+.05*uKick)+orb(vW)*1.2)+tone*dot_*(on*(.3+.9*answer(bar))+.012)*inside*mix(1., .55, smoothstep(20., 90., far));
          c=mix(vec3(.05, .05, .055)*(haze(n)*4.+.05)*(.7+.5*soft(vW.xy*.6)), c, inside);
          // close walls on every side would flash with the wave, so here it only shows on the road
          gl_FragColor=vec4(mix(mist(c+cMid*crest(s)*.5, vW), c, .75*exp(-far*uFog)), 1.);
        }
      `
        .replace(/uFrom/g, `(${a.toFixed(2)})`)
        .replace(/uTo/g, `(${b.toFixed(2)})`),
      {},
      { side: THREE.DoubleSide },
    ),
    solid,
    bore(at, wide, high, 0),
  );
  const beats = song.beats
      .map((t, i) => ({ s: along(t), first: song.pos[i] === 0 }))
      .filter((q) => q.s > a + 4 && q.s < b - 4),
    show =
      beats.length && (beats[1]?.s ?? 99) - beats[0].s < 5.2
        ? beats.filter((q, i) => q.first || i % 2 === 0)
        : beats;
  const arc = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(
      Array.from({ length: 25 }, (_, i) => {
        const t = -0.02 + ((Math.PI + 0.04) * i) / 24;
        return new THREE.Vector3(Math.cos(t) * (wide - 0.35), Math.max(0.1, Math.sin(t) * (high - 0.3)), 0);
      }),
    ),
    60,
    0.09,
    6,
  );
  stand(
    plain(arc),
    thing(`c=mix(cLamp,vec3(1.),.35)*(.55+.9*flare+.05*uKick+.25*uSnare);`),
    show.map((q) => beside(q.s, 0, 0, [1, 1, q.first ? 2.6 : 1])),
  );
  ground(
    both([0, 1.5, 3, 4.5, 6, 6.85, 6.95, 9.6]),
    land,
    `
      float tar=.5+.5*grain, line_=step(abs(abs(d)-1.35), .07)*step(.5, fract(s*.12))+step(abs(abs(d)-5.9), .08);
      vec3 v=normalize(vW-cameraPosition);
      c=mix(vec3(.028, .03, .035)*tar, vec3(.4), line_*.6)*(cLamp*(.68+.05*uKick)+orb(vW)+haze(vec3(0., .3, -1.)));
      float gloss=pow(1.-max(-v.y, 0.), 3.), x=d/6.9, wet=.6+.4*soft(vW.xz*.7);
      c+=cLamp*(.04+.16*uLevel.y*smoothstep(.2, 1., abs(x))+(.05+.12*uKick)*smoothstep(.5, .95, abs(sin(s*.31))))*gloss*wet;
    `,
  );
  air(
    120,
    0.02,
    `p.z+=uTime*2.;`,
    `gl_FragColor=vec4(mix(cMid,vec3(1.),.5)*smoothstep(1.,.2,r)*fade*.4*uLevel.z,1.);`,
  );
  return {
    land,
    mood: mood({
      top: rgb([0.008, 0.008, 0.01], tones.low, 0.1),
      haze: rgb([0.03, 0.027, 0.024], tones.mid, 0.1),
      lamp: leg.glad > 0.45 ? col(1, 0.66, 0.36) : col(0.85, 0.9, 1),
      fog: 0.0058,
    }),
  };
}

// Red gates over a stone path, across a still lake.
function shrine(at: Site): Built {
  const { a, b, calm, ground, solid, many, grid, thing, stand, boulders, bars, lamps, beside, air, loud } =
      site(at),
    { leg, tones, rnd } = at,
    night = leg.bright < 0.45;
  const land = (d: number, s: number, L: number) => {
    const e = Math.abs(d);
    return (
      calm(s) *
      (-1.5 * smooth(5.6, 8.2, e + 0.8 * (noise(s * 0.3, d > 0 ? 2 : 5) - 0.5)) +
        smooth(70, 150, e) * (6 + 60 * L) * (0.3 + ridge(d * 0.014, s * 0.013)) +
        0.03 * noise(d, s))
    );
  };
  ground(
    both([...from(0, 10, 14), 14, 30, 60, ...from(70, 235, 20)]),
    land,
    `
      vec2 g=vec2(d*.55+.5, s*.7+.5*mod(floor(d*.55+.5), 2.)), f=fract(g);
      float k=hash(floor(g)), gap=smoothstep(.0, .06, min(min(f.x, 1.-f.x), min(f.y, 1.-f.y)));
      vec3 a=stone(vW, n, m), slab_=vec3(.36, .36, .37)*(.6+.45*k)*(.3+.7*gap)*(.75+.5*soft(vW.xz*4.))*(.8+.4*(grain-.5)), moss=vec3(.09, .13, .045)*(.6+.8*soft(vW.xz*2.));
      slab_=mix(slab_, moss, smoothstep(.5, .75, soft(vW.xz*.7+3.))*.55+(1.-gap)*.4);
      vec3 body=mix(mix(slab_, moss*1.1, smoothstep(4.3, 5.4, abs(d))), a*vec3(.35, .4, .45), smoothstep(40., 75., abs(d)));
      c=sunlit(body, smoothstep(40., 75., abs(d))>.5?m:n)*1.2+orb(vW)*body*1.4+cLamp*body*.1;
      c+=haze(vec3(0., .25, -1.))*pow(1.-max(-normalize(vW-cameraPosition).y, 0.), 4.)*.25*gap*step(abs(d), 5.);
    `,
  );
  solid(
    grid(both([...from(5, 70, 18), 110, 200, 400]), a - 14, b + 14, () => -0.45, 4),
    lit(
      `
        varying vec3 vW;
        void main(){
          vW=position;
          gl_Position=projectionMatrix*viewMatrix*vec4(position, 1.);
        }
      `,
      WATER +
        `
          varying vec3 vW;
          void main(){
            float far=distance(vW, cameraPosition);
            vec3 n=ripple(vW.xz, .55/(1.+far*.03));
            float ring=abs(length(vW.xz-uOrb.xz)-(1.-uBeat)*34.);
            n=normalize(n+vec3(.12, 0., .12)*smoothstep(1.2, 0., ring)*uBeat);
            vec3 c=water(vW, n, cTop*.12+vec3(.002, .005, .006));
            c+=mix(cMid, cGlint, .4)*smoothstep(1., 0., ring)*uKick*.22+orb(vW)*.06;
            gl_FragColor=vec4(mist(c+cMid*crest(-vW.z)*.3, vW), 1.);
          }
        `,
    ),
  );
  const roof = (w: number, h: number, dd: number, y: number, n: number) => {
    const g = new THREE.BoxGeometry(w, h, dd, 24, 1, 1),
      p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (w / 2);
      p.setY(i, p.getY(i) + 0.55 * Math.abs(x) ** 3);
    }
    g.computeVertexNormals();
    return part(g.translate(0, y, 0), n);
  };
  const gate = join([
    ...[-1, 1].flatMap((x) => [
      pole(0.27, 0.33, 7, x * 5.3, 3.5, 0, 0, 16),
      pole(0.4, 0.44, 0.9, x * 5.35, 0.3, 0, 1, 16),
    ]),
    slab(12, 0.42, 0.34, 0, 5.75, 0, 0),
    roof(13.6, 0.42, 0.6, 7.1, 0),
    roof(14.4, 0.26, 0.86, 7.44, 1),
    slab(0.7, 1.05, 0.22, 0, 6.4, 0, 2),
  ]);
  const gates = bars(leg.busy > 0.5 ? 12 : 20);
  stand(
    gate,
    thing(
      `
        vec3 a=vP<.5?vec3(.62, .075, .03)*(.8+.3*soft(vL.xy*vec2(9., 1.5))):vP<1.5?vec3(.018, .017, .018):vec3(.5, .32, .08);
        c=sunlit(a, n)*1.35+a*orb(vW)*1.3+a*cLamp*(.2+1.1*flare+1.3*uTone)*(.35+.65*smoothstep(8., 1., vW.y))+haze(reflect(v, n))*pow(1.-abs(dot(v, n)), 4.)*.4;
      `,
    ),
    gates.map((s) => beside(s, 0, 0, [1, 0.92 + 0.3 * loud(s), 1])),
  );
  lamps(
    join([
      pole(0.34, 0.42, 0.28, 0, 0.14, 0, 0, 6),
      pole(0.13, 0.17, 0.9, 0, 0.7, 0, 0, 8),
      pole(0.36, 0.2, 0.2, 0, 1.22, 0, 0, 6),
      pole(0.21, 0.21, 0.38, 0, 1.5, 0, 1, 6),
      pole(0.08, 0.5, 0.32, 0, 1.84, 0, 0, 6),
    ]),
    1.5,
    4.6,
    (d, s) => land(d, s, 0),
  );
  // Paper lanterns drift on the water and brighten with the beat.
  const float_: THREE.Matrix4[] = [];
  for (let s = a + 6; s < b - 6; s += 2.4 + rnd() * 6) {
    const k = 0.8 + rnd() * 0.6;
    float_.push(beside(s, (rnd() < 0.5 ? -1 : 1) * (9.5 + rnd() ** 1.6 * 42), -0.4, [k, k, k], rnd() * 6));
  }
  stand(
    join([slab(0.7, 0.06, 0.7, 0, 0.03, 0, 0), slab(0.46, 0.6, 0.46, 0, 0.36, 0, 1)]),
    thing(
      `
        vec3 t=vH<.55?cLamp:mix(tone, vec3(1.), .2);
        c=vP<.5?vec3(.03):t*(.5+.3*smoothstep(.7, .1, vL.y)+1.1*answer(vH)+.4*flare);
      `,
      `
        float gap=length(instanceMatrix[3].xz-uOrb.xz), wake=exp(-gap*.09)*sin(gap*.8-uTime*6.);
        o.y=.05*sin(uTime*1.2+vH*30.)+.16*wake;
        o.x=.3*sin(uTime*.2+vH*50.);
        float tip=.28*wake;
        p.xy=mat2(cos(tip), sin(tip), -sin(tip), cos(tip))*p.xy;
      `,
    ),
    float_,
  );
  many(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    SHINE(),
    float_.map((q) => {
      const k = q.clone();
      k.elements[13] = -0.42;
      return k;
    }),
  );
  boulders(
    `
      a*=vec3(.4, .42, .45);
      a=mix(a, vec3(.08, .12, .04), smoothstep(.5, .85, n.y)*.8);
      c=sunlit(a, m)*1.2+orb(vW)*a+haze(reflect(v, m))*.15*smoothstep(.6, -.2, vW.y);
    `,
    22,
    () => {
      const z = 0.5 + rnd() ** 2 * 2.6;
      return { d: 9.5 + rnd() * 34, y: -0.6, size: [z * 1.5, z * 0.8, z] };
    },
  );
  // One great mountain, snow on its top.
  const fuji = new THREE.CylinderGeometry(0.09, 1, 1, 70, 24, true).translate(0, 0.5, 0),
    p = fuji.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      t = Math.atan2(p.getZ(i), p.getX(i)),
      r = (0.09 + 0.91 * (1 - y) ** 1.9) * (1 + 0.05 * noise(t * 6 + 30, y * 5));
    p.setXYZ(i, Math.cos(t) * r, y, Math.sin(t) * r);
  }
  fuji.computeVertexNormals();
  const mount = thing(
    `
      float cap=smoothstep(.62, .7, vL.y+.16*(soft(vec2(atan(vL.z, vL.x)*14., 2.))-.5));
      c=sunlit(mix(vec3(.10, .12, .18), vec3(.8, .84, .92), cap), n);
    `,
  );
  stand(plain(fuji), mount, [beside(b + 40, -230, -8, [135, 82, 135])]);
  mount.uniforms.uEnds.value = new THREE.Vector2(-1e9, 1e9);
  air(
    520,
    0.06,
    `p.y-=uTime*(.55+h*.4);p.x+=sin(uTime*.9+h*40.)*.9+uTime*.5;p.z+=cos(uTime*.7+h*20.)*.5;`,
    `
      float turn=uTime*(1.+vH*2.)+vH*30.;
      u=mat2(cos(turn), sin(turn), -sin(turn), cos(turn))*u;
      u.y/=.35+.45*abs(sin(turn*.7));
      if(length(u)>.8||vD>30.)discard;
      gl_FragColor=vec4(vec3(1., .55, .66)*(cHaze*1.5+cSun*.3+cLamp*.12+.02), 1.);
    `,
    {},
  );
  return {
    land: (d, s) => land(d, s, 0),
    mood: night
      ? mood({
          top: rgb([0.007, 0.012, 0.034], tones.low, 0.3),
          haze: rgb([0.05, 0.055, 0.1], tones.glint, 0.15),
          sun: col(0.6, 0.62, 0.7),
          dir: sun(0.22, 0.2),
          stars: 1,
          lamp: col(1, 0.5, 0.16),
          fog: 0.0052,
          cloud: 0.2,
        })
      : mood({
          top: rgb([0.045, 0.055, 0.17], tones.low, 0.25),
          haze: rgb([0.42, 0.19, 0.2], tones.glint, 0.1),
          sun: col(1.9, 0.62, 0.3),
          dir: sun(0.24, 0.11),
          stars: 0.3,
          lamp: col(1, 0.5, 0.16),
          fog: 0.0048,
          cloud: 0.55,
        }),
  };
}
const SHINE = () =>
  lit(
    `
      varying vec2 vU;
      varying vec3 vW;
      varying float vH;
      void main(){
        vU=uv*2.-1.;
        vH=hash(instanceMatrix[3].xz*.37);
        vec4 w=instanceMatrix*vec4(position*6., 1.);
        vW=w.xyz;
        gl_Position=projectionMatrix*viewMatrix*w;
      }
    `,
    `
      varying vec2 vU;
      varying vec3 vW;
      varying float vH;
      void main(){
        vec3 tone=vH<.34?cLow:vH<.67?cMid:cGlint, t=vH<.55?cLamp:mix(tone, vec3(1.), .2);
        gl_FragColor=vec4(t*.16*pow(max(0., 1.-length(vU)), 2.5)*(.6+.4*uKick+3.*uTone)*exp(-distance(vW, cameraPosition)*uFog), 1.);
      }
    `,
    {},
    GLOW,
  );

export const BUILD: Record<Exclude<Kind, 'city' | 'coast'>, (at: Site) => Built> = {
  tunnel,
  lava,
  canyon,
  fields,
  sky,
  snow,
  reef,
  cave,
  shrine,
};
