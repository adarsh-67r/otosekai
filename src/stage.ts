// What every world is built with: its light, the way that bends with the melody, and the ring at the biggest moment.
// Everything here is real light (linear, brighter than white), turned into a picture by the tone mapping at the end.
import * as THREE from 'three';
import type { Reflector } from 'three/addons/objects/Reflector.js';
import { BANDS, type Song } from './analysis';
import type { Tones } from './field';
import type { Kind, Reading } from './journey';
import { along, COMMON, GLOW, smooth, U, when } from './kit';

export const START = -90,
  END = 420; // the world begins this far before the song, and goes on this far after it

// The light and weather of a place. They ease from one place to the next as you run.
export type Mood = {
  top: THREE.Color;
  haze: THREE.Color;
  sun: THREE.Color;
  lamp: THREE.Color;
  dir: THREE.Vector3;
  fog: number;
  rain: number;
  cloud: number;
  stars: number;
  aurora: number;
};
export type Leg = Reading & { from: number; to: number }; // one part of the song, in distance
export type Built = { mood: Mood; land: (d: number, s: number) => number; road?: Reflector }; // land: the height of the ground, d to the side of the way

export async function tile(url: string) {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export const CAST = 2; // the layer of everything that throws a real shadow
const colour = () => ({ value: new THREE.Color() });
export const C = {
  cTop: colour(),
  cHaze: colour(),
  cLow: colour(),
  cMid: colour(),
  cGlint: colour(),
  cLamp: colour(),
  cSun: colour(),
  uRain: { value: 0 },
  uCloud: { value: 0 },
  uStars: { value: 0 },
  uAurora: { value: 0 },
  uTurn: { value: 0 },
  uRoll: { value: 0 },
  uOrb: { value: new THREE.Vector3() },
  uSunView: { value: new THREE.Matrix4() },
  uShadow: { value: null as THREE.Texture | null },
  uReal: { value: 0 }, // 1 when the shadows are drawn from the sun, 0 when they are only guessed
  uCast: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 0, 0)) },
}; // uCast: what throws a shadow near you: x, z, how wide, how tall
export const orbAt = (x: number, y: number, z: number) => C.uOrb.value.set(x, y, z);
export const LIGHT =
  COMMON +
  `
    uniform vec3 cSun, cTop, cHaze, cLow, cMid, cGlint, cLamp, uOrb;
    uniform vec4 uCast[10];
    uniform vec2 uEnds;
    uniform mat4 uSunView;
    uniform float uReal;
    uniform float uRain, uCloud, uStars, uAurora, uTurn, uRoll;
    vec3 haze(vec3 d){
      float s=max(dot(d, uSunDir), 0.);
      return(mix(cHaze, cTop, smoothstep(-.04, .42, d.y))+cSun*(pow(s, 5.)*.16+pow(s, 40.)*.35))*(.75+.6*uOpen)
        +mix(cMid, cHaze, .4)*exp(-abs(d.y)*8.)*uLevel.x*(.10+.05*uBeat); // the mist glows with the bass
    }
    // Every beat starts a wave: this is how strongly it lights what is d away, when it moves at this speed.
    float pulse(float d, float speed, float wide){
      float since=-.2*log(max(uBeat, .0001));
      return smoothstep(wide, 0., abs(d-since*speed))*smoothstep(0., .07, since)*exp(-since*2.6)*uLevel.x; // it grows over a few pictures: a light that is suddenly there is a flash
    }
    // Everything passes through here last. A place ends in a ragged line, where the next one begins.
    vec3 mist(vec3 c, vec3 w){
    #ifdef FRAG
      if(min(-w.z-uEnds.x, uEnds.y+w.z)<9.){
        float s=-w.z+(soft(w.xz*.4)*.7+soft(w.xz*1.7)*.3-.5)*16.;
        if(s<uEnds.x||s>uEnds.y)discard;
      }
    #endif
      vec3 v=w-cameraPosition;
      float d=length(v), wave=pulse(d-7., 110., 5.+d*.12);
      c+=(min(c*1.7, vec3(.075))+mix(cMid, cGlint, .3)*.15)*wave; // it rolls away over ground, walls and hills, but bright walls must not flash
      return mix(c, haze(v/d), 1.-exp(-pow(d*uFog, 1.5)));
    }
    vec3 orb(vec3 w){
      float d=distance(w, uOrb);
      return vec3(1., .86, .68)*(.3+uLevel.y*.15)*.8/(1.+d*d*.35);
    }
  #ifdef FRAG
    uniform sampler2D uShadow;
    // What the sun can't see is in shadow. Nine looks around the spot make the edge soft.
    float sunlight(vec3 w){
      vec3 p=(uSunView*vec4(w, 1.)).xyz*.5+.5;
      vec2 e=min(p.xy, 1.-p.xy);
      float rim=smoothstep(0., .06, min(e.x, e.y));
      if(rim<=0.||p.z>=1.)return 1.;
      float k=0.;
      for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)k+=step(p.z-.0016, texture2D(uShadow, p.xy+vec2(x, y)*.0009).r);
      return mix(1., k/9., rim);
    }
  #endif
    // Shadows on the ground: dark where a thing stands, and stretching away from the sun.
    float shade(vec3 w){
      float k=1.;
      float low=length(uSunDir.xz);
      vec2 away=low>.01?-uSunDir.xz/low:vec2(0., 1.);
      float day=clamp(dot(cSun, vec3(.4)), 0., 1.);
      for(int i=0;i<10;i++){
        vec4 c=uCast[i];
        if(c.z<=0.)continue;
        vec2 d=w.xz-c.xy;
        if(dot(d, d)>90.)continue;
        if(c.w<0.){
          vec2 g=abs(d-away*min(4., 2.*low/max(uSunDir.y, .12)));
          if(uReal<.5)k*=1.-.5*day*smoothstep(1.5, 1.2, g.x)*smoothstep(.5, .15, g.y);
          continue;
        }
        float foot=exp(-dot(d, d)/(c.z*c.z)*1.25), reach=min(5.5, c.w*low/max(uSunDir.y, .12)), t=clamp(dot(d, away)/reach, 0., 1.);
        float side=length(d-away*t*reach), thrown=smoothstep(c.z*(1.+t*.5), c.z*(.72-t*.45), side)*(1.-t*.75)*day;
        k*=(1.-(uReal>.5?.35:.62)*foot)*(1.-(uReal>.5?0.:.55)*thrown);
      }
    #ifdef FRAG
      if(uReal>.5)k*=mix(1., sunlight(w), .62*day);
    #endif
      return k;
    }
    // Things that bend: pushed aside by the runner, and by the wave of a big moment. h is how high up the stem you are.
    vec3 brush(vec3 base, float h){
      vec2 d=base.xz-uOrb.xz;
      float near=exp(-dot(d, d)*.20)*step(abs(base.y-uOrb.y), 3.5), wave=crest(-base.z);
      vec2 to=d/max(.2, length(d));
      return vec3(to.x*near*1.1+wave*.5*sin(uTime*18.+base.x), -near*.45, to.y*near*.5-wave*.8)*h;
    }
    vec3 sunlit(vec3 a, vec3 n){
      return a*(cSun*.62*max(dot(n, normalize(uSunDir+vec3(0., .12, 0.))), 0.)+mix(cHaze, cTop, .5+.5*n.y)*1.15*(.7+.3*n.y));
    }
  `;
export const FRAG = '#define FRAG\n' + LIGHT;
export const lit = (
  vertexShader: string,
  fragmentShader: string,
  own: Record<string, THREE.IUniform> = {},
  extra: THREE.ShaderMaterialParameters = {},
) =>
  new THREE.ShaderMaterial({
    uniforms: { ...U, ...C, uEnds: { value: new THREE.Vector2(-1e9, 1e9) }, ...own },
    vertexShader: LIGHT + vertexShader,
    fragmentShader: FRAG + fragmentShader,
    ...extra,
  });

// Water, foam and bare rock, for the places that have them.
export const WATER = `
  vec3 ripple(vec2 p, float k){
    vec2 g=vec2(0.), d=vec2(.8, .6);
    float f=.55, a=.10;
    p+=vec2(soft(p*.3+uTime*.1), soft(p*.23-uTime*.08))*3.2;
    for(int i=0;i<6;i++){
      g+=d*cos(dot(p, d)*f+uTime*sqrt(f)*1.8+float(i)*2.)*a*f;
      d=mat2(.36, .93, -.93, .36)*d;
      f*=1.85;
      a*=.6;
    }
    return normalize(vec3(-g.x*k, 1., -g.y*k));
  }
  // Foam: bubbles leave a net of thin white lines, torn open in places.
  float net(vec2 p){
    vec2 c=floor(p), f=fract(p);
    float a=9., b=9.;
    for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){
      vec2 g=vec2(x, y), h=vec2(hash(c+g), hash(c+g+31.));
      float d=length(g+.5+.42*sin(uTime*.5+6.28*h)-f);
      if(d<a){
        b=a;
        a=d;
      }
      else b=min(b, d);
    }
    return smoothstep(.2, .02, b-a);
  }
  vec3 water(vec3 w, vec3 n, vec3 below){
    vec3 v=normalize(w-cameraPosition), r=reflect(v, n);
    r.y=abs(r.y)+.015;
    float f=.02+.98*pow(1.-max(dot(-v, n), 0.), 5.);
    return mix(below, haze(normalize(r)), f)+cSun*(pow(max(dot(normalize(r), uSunDir), 0.), 420.)*7.+pow(max(dot(normalize(r), uSunDir), 0.), 50.)*.25);
  }
`;
export const ROCK = `
  uniform sampler2D rock, bumps;
  vec3 stone(vec3 w, vec3 n, out vec3 m){
    vec3 b=pow(abs(n), vec3(4.));
    b/=b.x+b.y+b.z;
    vec3 p=w*.085;
    vec3 a=pow(texture2D(rock, p.zy).rgb*b.x+texture2D(rock, p.xz).rgb*b.y+texture2D(rock, p.xy).rgb*b.z, vec3(2.2));
    vec2 t=(texture2D(bumps, p.zy).xy*b.x+texture2D(bumps, p.xz).xy*b.y+texture2D(bumps, p.xy).xy*b.z)*2.-1.;
    m=normalize(n+vec3(t.x*(b.y+b.z), t.y*(b.x+b.z), t.x*b.x+t.y*b.y)*.85);
    return mix(vec3(dot(a, vec3(.35, .5, .15))), a, .42)*vec3(1.25, 1.2, 1.15);
  }
`;
const SKY = `
  varying vec3 vP;
  vec3 curtain(float az, float y, float n){
    float t=uTime*.03+n*7., x=az*1.7+n*3.+uTurn, edge=.17+n*.13+.13*soft(vec2(x*1.1, t))+.05*soft(vec2(x*4., t*2.));
    float h=y-edge, rays=.35+.65*soft(vec2(x*26.+sin(x*5.+t)*2., t*6.)), b=smoothstep(-.012, .02, h)*exp(-h*(7.-2.5*uLevel.y))*rays*smoothstep(.25, .75, soft(vec2(x*.9+4., t*.7+n)));
    return mix(vec3(.05, .22, .16), vec3(.16, .13, .24), smoothstep(.0, .3, h))*b;
  }
  void main(){
    vec3 d=normalize(vP);
    float s=max(dot(d, uSunDir), 0.), az=atan(d.x, -d.z);
    vec3 c=haze(d);
    vec2 g=d.xz/(max(d.y, 0.)+.16)*vec2(.55, 1.3)+uTurn;
    float cl=soft(g*1.1+uTime*.006)*.5+soft(g*2.6-uTime*.008)*.3+soft(g*6.)*.2, cover=smoothstep(.62-uCloud*.32, .92-uCloud*.12, cl)*smoothstep(.0, .13, d.y)*step(.01, uCloud);
    vec2 sg=vec2(az*170., d.y*230.);
    c+=step(.9955, hash(floor(sg)))*smoothstep(.5, .1, length(fract(sg)-.5))*uStars*(.4+uLevel.z*(.5+2.*uBeat*step(.5, hash(floor(sg)+3.))))*smoothstep(.05, .3, d.y);
    // Shafts of light along the horizon: some follow the bass, some the middle, some the high notes.
    float k=soft(vec2(az*7.+uTurn, uTime*.06)), lvl=mix(mix(uLevel.x, uLevel.y, smoothstep(.3, .5, k)), uLevel.z, smoothstep(.55, .75, k));
    float shaft=smoothstep(.25, .8, soft(vec2(az*19.+uTurn*3., uTime*.12)));
    vec3 tint=mix(cMid, cGlint, k)*.75+cHaze*.25;
    c+=tint*shaft*lvl*lvl*(.38+mix(mix(.12*uKick, .75*uTone, smoothstep(.3, .5, k)), .75*uHigh, smoothstep(.55, .75, k)))*exp(-max(d.y, 0.)/(.04+.34*lvl*shaft));
    float wave=pulse(d.y, 1.5, .2);
    c+=tint*wave*.2+cSun*pow(s, 14.)*.12*uKick;
    if(uAurora>.01)c+=(curtain(az, d.y, 0.)+curtain(az, d.y, 1.))*uAurora*(.16+.75*uOpen+.45*uTone)*(1.-cover*.75);
    c+=cSun*smoothstep(.99935, .99955, s)*(9.+3.*uKick);
    vec3 cloud=cHaze*.55+cTop*.4+cSun*(.03+.34*pow(s, 3.)*(1.-cl*.6))+cGlint*.02*length(cHaze)*3.+cLamp*.01*exp(-d.y*3.);
    c=mix(c, cloud*(.8+.5*uOpen)+(cloud*.6+tint*.3)*wave*(1.2-cl), cover*.82);
    gl_FragColor=vec4(c, 1.);
  }
`;

export function stage(
  scene: THREE.Scene,
  song: Song,
  tones: Tones,
  rnd: () => number,
  loudAt: (s: number) => number,
) {
  const UP = new THREE.Vector3(0, 1, 0),
    box = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    v = new THREE.Vector3(),
    sc = new THREE.Vector3();
  // The song's colours, as paint and daylight would have them: much greyer than on the page, never neon.
  const light = (hex: string, k = 1) => {
    const c = new THREE.Color(hex).convertSRGBToLinear(),
      l = c.r * 0.3 + c.g * 0.6 + c.b * 0.1;
    return c.lerp(new THREE.Color(l * 1.05, l, l * 0.92), 0.62).multiplyScalar(k * 0.8);
  };
  let into: THREE.Object3D = scene;
  const ends = new THREE.Vector2(-1e9, 1e9); // the part being built
  const put = <T extends THREE.Object3D>(o: T, m: THREE.Material, layer: number) => {
    (m as THREE.ShaderMaterial).uniforms.uEnds.value = ends.clone();
    o.frustumCulled = false;
    o.layers.set(layer);
    into.add(o);
    return o;
  };
  const solid = (g: THREE.BufferGeometry, m: THREE.Material, layer = 0) =>
    put(new THREE.Mesh(g, m), m, layer);
  const many = (g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4[], layer = 0) => {
    const o = new THREE.InstancedMesh(g, m, Math.max(1, at.length));
    at.forEach((x, i) => o.setMatrixAt(i, x));
    o.count = at.length;
    return put(o, m, layer);
  };
  const each = (g: THREE.BufferGeometry, name: string, size: number, list: number[][]) =>
    g.setAttribute(
      name,
      new THREE.InstancedBufferAttribute(
        new Float32Array(list.length ? list.flat() : Array(size).fill(0)),
        size,
      ),
    );

  // The way turns towards high notes one way and low notes the other.
  const GAP = 63,
    at = (k: number) => Math.round(when(k * GAP) * song.fps),
    pitch: number[] = [];
  for (let k = 0; at(k) < song.frames; k++) {
    let sum = 0,
      all = 1e-9;
    for (let f = at(k); f < Math.min(song.frames, at(k + 1)); f += 3)
      for (let b = 7; b < 20; b++) {
        const e = song.bands[f * BANDS + b];
        sum += e * b;
        all += e;
      }
    pitch.push(sum / all);
  }
  const mean = pitch.reduce((a, b) => a + b, 0) / pitch.length,
    spread = Math.sqrt(pitch.reduce((a, b) => a + (b - mean) ** 2, 0) / pitch.length) || 1;
  const bend = [0];
  pitch.forEach((p) =>
    bend.push(bend[bend.length - 1] * 0.8 + 13 * Math.max(-1.3, Math.min(1.3, (p - mean) / spread))),
  );
  const centre = (s: number) => {
    const u = Math.max(0, s / GAP),
      i = Math.floor(u),
      t = u - i,
      at = (n: number) => bend[Math.max(0, Math.min(bend.length - 1, n))],
      [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  };
  const lean = (s: number) => (centre(s + 1) - centre(s - 1)) / 2;
  // Put something beside the street, turned to face it.
  const beside = (s: number, off: number, y: number, size: [number, number, number], turn = 0) => {
    const m = lean(s),
      n = Math.hypot(1, m);
    return box
      .compose(
        v.set(centre(s) + off / n, y, -(s - (off * m) / n)),
        q.setFromAxisAngle(UP, -Math.atan(m) + turn),
        sc.set(...size),
      )
      .clone();
  };
  const loud = (s: number) => {
    let sum = 0;
    for (let i = -3; i <= 3; i++) sum += loudAt(s + i * 4);
    return sum / 7;
  };

  C.cLow.value.copy(light(tones.low));
  C.cMid.value.copy(light(tones.mid));
  C.cGlint.value.copy(light(tones.glint));

  // The biggest moment: a ring over the way, its spokes the loudness of this song from start to end. The played part is lit.
  const ring = (moment: number) => {
    const R = 9.6,
      N = 180,
      mid = along(moment),
      stand = beside(mid, 0, R - 1.2, [1, 1, 1]);
    const spokes = Array.from({ length: N }, (_, i) => {
      const a = (i / N) * Math.PI * 2,
        long = 0.25 + 3 * loud(along((i / N) * song.duration)) ** 1.4;
      return stand
        .clone()
        .multiply(new THREE.Matrix4().makeRotationZ(-a))
        .multiply(
          new THREE.Matrix4().compose(
            v.set(0, R + 0.35 + long / 2, 0),
            q.identity(),
            sc.set(0.17, long, 0.17),
          ),
        );
    });
    const spoke = new THREE.BoxGeometry(1, 1, 1);
    each(
      spoke,
      'part',
      1,
      spokes.map((_, i) => [i / N]),
    );
    const glow = `
      float s=${mid.toFixed(2)}, near=exp(-abs(uPlay-s)*.02), blast=step(1., uFront)*exp(-uFront*.008)*step(abs(uMoment-s), 1.);
    `;
    many(
      spoke,
      lit(
        `
          attribute float part;
          varying float vA;
          varying vec3 vW;
          void main(){
            vA=part;
            vec4 w=instanceMatrix*vec4(position, 1.);
            vW=w.xyz;
            gl_Position=projectionMatrix*viewMatrix*w;
          }
        `,
        `
          varying float vA;
          varying vec3 vW;
          void main(){
            ${glow}float done=step(vA, uPlay/uTotal);
            vec3 c=mix(vec3(.5, .42, .32), vec3(.85, .78, .66), done);
            gl_FragColor=vec4(mist(c*(.25+done*(.35+.3*uKick)+uOpen*.2+blast*1.5), vW), 1.);
          }
        `,
      ),
      spokes,
    );
    solid(
      new THREE.TorusGeometry(R, 0.34, 20, 180).applyMatrix4(stand),
      lit(
        `
          varying vec3 vW, vN;
          void main(){
            vN=normal;
            vW=position;
            gl_Position=projectionMatrix*viewMatrix*vec4(vW, 1.);
          }
        `,
        `
          varying vec3 vW, vN;
          void main(){
            ${glow}gl_FragColor=vec4(mist((sunlit(vec3(.72, .68, .6), normalize(vN))*1.3+cLamp*.12+vec3(.9, .8, .62)*(.10+near*uBeat*.25+blast*1.2)), vW), 1.);
          }
        `,
      ),
    );
  };
  solid(
    new THREE.SphereGeometry(700, 32, 20),
    lit(
      `
        varying vec3 vP;
        void main(){
          vP=position;
          gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition, 1.);
        }
      `,
      SKY,
      {},
      { side: THREE.BackSide, depthWrite: false },
    ),
  ).renderOrder = -1;

  // The ground, or anything else that lies along the way: a height for every d to the side and s along.
  const grid = (
    cols: number[],
    a: number,
    b: number,
    y: (d: number, s: number, L: number) => number,
    step = 2.8,
  ) => {
    const pos: number[] = [],
      at: number[] = [],
      idx: number[] = [],
      rows = Math.max(1, Math.ceil((b - a) / step)),
      W = cols.length;
    for (let r = 0; r <= rows; r++) {
      const s = a + r * step,
        x = centre(s),
        L = loud(s);
      for (const d of cols) {
        pos.push(x + d, y(d, s, L), -s);
        at.push(d, s);
      }
    }
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < W - 1; c++) {
        const i = r * W + c;
        idx.push(i, i + 1, i + W, i + 1, i + W + 1, i + W);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('at', new THREE.Float32BufferAttribute(at, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  // Small things in great numbers, in stretches so that only the ones near you are drawn.
  const PART = 60,
    nearby: { s: number; o: THREE.Object3D }[] = [];
  const strew = (
    g: THREE.BufferGeometry,
    m: THREE.Material,
    a: number,
    b: number,
    count: number,
    place: (s: number) => THREE.Matrix4 | undefined,
  ) => {
    for (let s = a; s < b; s += PART) {
      const at: THREE.Matrix4[] = [];
      for (let i = 0; i < count; i++) {
        const p = place(s + rnd() * PART);
        if (p) at.push(p);
      }
      nearby.push({ s: s + PART / 2, o: many(g, m, at) });
    }
  };
  // Specks in the air around you: snow, embers, petals, bubbles. `move` changes p, which starts anywhere in the box.
  const air = (
    count: number,
    size: number,
    move: string,
    frag: string,
    extra: THREE.ShaderMaterialParameters = GLOW,
  ) => {
    const g = new THREE.BufferGeometry(),
      at = Array.from({ length: count * 3 }, (_, i) => rnd() * (i % 3 === 1 ? 22 : 50));
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    const m = lit(
      `
        varying float vH, vD;
        void main(){
          vec3 B=vec3(50., 22., 50.), p=position;
          float h=hash(position.xz);
          vH=h;
          ${move}p.y+=uSnare*(.25+1.1*h); // a snare shakes the air
          p=mod(p-cameraPosition, B)-B*.5+cameraPosition;
          vec3 d=p-uOrb;
          float near=exp(-dot(d, d)*.16);
          p+=normalize(d+vec3(0., .01, 0.))*near*1.5+vec3(-d.y, d.x, 0.)*near*.9;
          vec4 m=viewMatrix*vec4(p, 1.);
          vD=-m.z;
          gl_Position=projectionMatrix*m;
          gl_PointSize=vD<1.2?0.:(1.+.9*uHigh*step(.45, h))*min(${size.toFixed(3)}*(.6+.8*h)*uPx/vD, 60.);
        }
      `,
      `
        varying float vH, vD;
        void main(){
          vec2 u=gl_PointCoord*2.-1.;
          float r=length(u), fade=smoothstep(26., 14., vD);
          ${frag}
        }
      `,
      {},
      extra,
    );
    put(new THREE.Points(g, m), m, 1);
  };

  type Part = Leg & { kind: Kind; group: THREE.Group; built: Built };
  const parts: Part[] = [],
    over = {
      top: new THREE.Color(),
      haze: new THREE.Color(),
      sun: new THREE.Color(),
      lamp: new THREE.Color(),
    };
  const leg = (l: Leg, kind: Kind, first: boolean, last: boolean, make: () => Built) => {
    const group = new THREE.Group();
    scene.add(group);
    into = group;
    ends.set(first ? -1e9 : l.from, last ? 1e9 : l.to);
    parts.push({ ...l, kind, group, built: make() });
    into = scene;
    ends.set(-1e9, 1e9);
  };
  const find = (s: number) => {
    let i = 0;
    while (i < parts.length - 1 && s >= parts[i].to) i++;
    return i;
  };
  const ground = (x: number, s: number) => parts[find(s)].built.land(x - centre(s), s);
  // Shows what is near, and sets the light for this spot. Returns how thick the mist is.
  const show = (s: number, all = false) => {
    const i = find(s),
      a = parts[i],
      b = s - a.from < a.to - s ? parts[i - 1] : parts[i + 1],
      line = b && b.from < a.from ? a.from : a.to;
    const k = b ? (line === a.to ? smooth(-46, 26, s - line) : 1 - smooth(-46, 26, s - line)) : 0,
      m = a.built.mood,
      n = (b ?? a).built.mood,
      mix = (p: number, q: number) => p + (q - p) * k;
    for (const c of ['top', 'haze', 'sun', 'lamp'] as const) over[c].copy(m[c]).lerp(n[c], k);
    C.cTop.value.copy(over.top);
    C.cHaze.value.copy(over.haze);
    C.cSun.value.copy(over.sun);
    C.cLamp.value.copy(over.lamp);
    U.uSunDir.value.copy(m.dir).lerp(n.dir, k).normalize();
    C.uRain.value = mix(m.rain, n.rain);
    C.uCloud.value = mix(m.cloud, n.cloud);
    C.uStars.value = mix(m.stars, n.stars);
    C.uAurora.value = mix(m.aurora, n.aurora);
    for (const p of parts) p.group.visible = all || (p.from - s < 330 && s < p.to + 14);
    for (const o of nearby) o.o.visible = all || Math.abs(o.s - s - 40) < 140;
    return mix(m.fog, n.fog) + (b ? 0.011 * Math.exp(-(((s - line + 12) / 42) ** 2)) : 0);
  };
  return {
    solid,
    many,
    each,
    centre,
    beside,
    loud,
    light,
    ring,
    grid,
    strew,
    air,
    leg,
    ground,
    show,
    put,
    kindAt: (s: number) => parts[find(s)].kind,
    roads: () => parts.flatMap((p) => p.built.road ?? []),
  };
}
export type Stage = ReturnType<typeof stage>;
