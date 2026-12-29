// The coast, for calm songs. Waves roll in every two bars, and loudness raises the cliffs and the rocks out at sea.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Song } from './analysis';
import type { Tones } from './field';
import { along, GLOW, smooth } from './kit';
import { noise, rgb, rocks, tuft } from './nature';
import { lit, ROCK, tile, WATER, type Built, type Leg, type Stage } from './stage';

export type Shore = { rock: THREE.Texture; bumps: THREE.Texture };
let art: Promise<Shore> | undefined;
export const shoreArt = () =>
  (art ??= Promise.all([tile('/coast/cliff.webp'), tile('/coast/cliff_n.webp')])
    .then(([rock, bumps]) => ({ rock, bumps }))
    .catch((e) => {
      art = undefined;
      throw e;
    }));

// Time of day: the sky above, at the horizon, the sun or moon, how high it stands, and how many stars are out.
const HOURS: { top: number[]; haze: number[]; sun: number[]; high: number; stars: number }[] = [
  { top: [0.035, 0.065, 0.16], haze: [0.36, 0.19, 0.15], sun: [2.1, 0.8, 0.28], high: 0.075, stars: 0 },
  { top: [0.01, 0.02, 0.062], haze: [0.125, 0.1, 0.165], sun: [0.95, 0.34, 0.27], high: 0.022, stars: 0.5 },
  { top: [0.085, 0.14, 0.23], haze: [0.36, 0.28, 0.29], sun: [1.75, 1.05, 0.62], high: 0.12, stars: 0 },
  { top: [0.004, 0.008, 0.022], haze: [0.02, 0.034, 0.058], sun: [0.42, 0.5, 0.66], high: 0.3, stars: 1 },
];

const SHORE =
  WATER +
  `
    float bay(float s){
      return soft(vec2(s*.028, 3.))*6.;
    }
    float roll(float out_, float s){
      return out_*.27+uRoll*6.2832+bay(s);
    } // the same waves, for the sea and for the sand they reach
    float reach(float s){
      float a=fract((roll(6., s)-1.57)/6.2832);
      return smoothstep(0., .28, a)*smoothstep(1., .34, a);
    }
    float edge(float s){
      return -6.2+5.4*reach(s)+1.5*(soft(vec2(s*.21, uTime*.05))-.5)+.5*soft(vec2(s*1.3, 7.));
    }
    float lace(vec2 p){
      p+=(vec2(soft(p*.9), soft(p*.9+9.))-.5)*1.3;
      return max(net(p*1.15), net(p*2.7)*.7)*smoothstep(.25, .62, soft(p*.45+uTime*.04));
    }
    float wash(float into, vec2 p){
      return exp(-into*2.6)*.95+lace(p)*exp(-into*.17)*.75;
    } // into: how far inside the water's edge
    // Plankton: the foam glimmers in the song's colour on each beat.
    vec3 plankton(vec2 p, float foam){
      vec2 g=p*7., f=fract(g)-.5;
      float h=hash(floor(g)), spark=step(.8, h)*smoothstep(.3, .05, length(f+(vec2(hash(floor(g)+3.), h)-.5)*.4))*exp(-distance(p, cameraPosition.xz)*.07);
      return mix(cMid, cLow, .4)*foam*(.02+uKick*.05+spark*(uHigh*.9+uTone*.5));
    }
  `;

export function buildCoast(
  kit: Stage,
  art: Shore,
  leg: Leg,
  song: Song,
  tones: Tones,
  rnd: () => number,
): Built {
  const { solid, many, beside, loud, grid, strew } = kit,
    START = leg.from,
    end = leg.to,
    a = START - 14,
    b = end + 14;
  // The brighter the sound, the later in the day: moonlight, nightfall, sunset, sunrise.
  const hour = HOURS[[3, 1, 0, 2][Math.min(3, Math.floor((leg.bright * 0.7 + leg.glad * 0.3) * 4.6))]],
    own = { rock: { value: art.rock }, bumps: { value: art.bumps } };
  const mood = {
    top: rgb(hour.top, tones.low, 0.3),
    haze: rgb(hour.haze, tones.glint, 0.13),
    sun: new THREE.Color(...hour.sun),
    lamp: new THREE.Color(1, 0.55, 0.2),
    dir: new THREE.Vector3(-0.42 - rnd() * 0.35, hour.high, -1).normalize(),
    fog: 0.0032 + rnd() * 0.0022,
    rain: 0,
    cloud: 0.25 + 0.75 * rnd(),
    stars: hour.stars,
    aurora: 0,
  };

  const wide = (s: number) => 36 + 14 * noise(s * 0.013, 5); // where the cliffs begin
  const land = (d: number, s: number, L: number) => {
    const dune = smooth(9, 26, d) * (0.9 + 2.6 * noise(d * 0.11, s * 0.07)),
      foot = wide(s) + 9 * noise(s * 0.06, 2) - 5 * noise(s * 0.21, 8);
    const cliff =
      d < 20
        ? 0
        : smooth(foot, foot + 15, d) * (5 + 60 * L ** 1.6) * (0.72 + 0.5 * noise(d * 0.05, s * 0.035)) +
          smooth(foot, foot + 40, d) * 7 * noise(d * 0.16, s * 0.15);
    return (
      ((d + 5) * (d < -5 ? 0.11 : 0.055) + dune + cliff + 0.05 * noise(d * 0.7, s * 0.7)) *
      smooth(0, 16, Math.min(s - START, end - s))
    );
  };

  const from = (a: number, b: number, n: number, power = 1) =>
    Array.from({ length: n }, (_, i) => a + (b - a) * (i / (n - 1)) ** power);

  const beach = grid([...from(-26, 12, 26), ...from(14, 74, 34), ...from(80, 230, 12)], a, b, land);
  solid(
    beach,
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
      SHORE +
        ROCK +
        `
          varying vec3 vW, vN;
          varying vec2 vA;
          void main(){
            vec3 n=normalize(vN), m;
            float d=vA.x, s=vA.y, far=distance(vW, cameraPosition), near=exp(-far*.06);
            float grain=soft(vW.xz*31.)*.5+soft(vW.xz*13.)*.5, rib=sin(d*5.5+soft(vW.xz*.7)*7.+soft(vW.xz*.12)*9.);
            vec3 sand=vec3(.62, .50, .37)*(.72+.3*soft(vW.xz*.35)+.3*(grain-.5)*(.3+near));
            float dry=smoothstep(.2, 4.5, d+soft(vec2(s*.12, 1.))*2.-1.), steep=smoothstep(.82, .62, n.y);
            vec3 sn=normalize(n+vec3(rib*.09*dry+(grain-.5)*.25, 0., (grain-.5)*.2)*(.25+near));
            vec3 green=vec3(.075, .085, .035)*(.6+.8*soft(vW.xz*.9));
            sand=mix(sand, green, smoothstep(13., 24., d+6.*soft(vW.xz*.2))*.75);
            vec3 c=sunlit(sand*mix(.33, 1., dry), sn);
            if(steep>.01){
              vec3 a=stone(vW, n, m);
              c=mix(c, sunlit(a, m), steep);
            }
            c+=dot(orb(vW), vec3(.33))*sand;
            float shore=1.-dry;
            if(shore>.0){ // damp sand, then the thin sheet of water sliding over it
              vec3 v=normalize(vW-cameraPosition);
              c+=haze(normalize(vec3(v.x, abs(v.y)+.02, v.z)+sn*.12))*pow(1.-max(-v.y, 0.), 4.)*shore*.75;
              float e=edge(s), in_=e-d, film=smoothstep(0., .3, in_);
              vec3 w=ripple(vW.xz, 1.5/(1.+far*.018)*smoothstep(-.5, 3., in_));
              c=mix(c, water(vW, w, mix(c*.75, sunlit(vec3(.17, .17, .12), vec3(0., 1., 0.)), smoothstep(0., 4., in_))), film*.95);
              float foam=film*wash(in_, vW.xz)*(.7+.3*soft(vW.xz*9.));
              c=mix(c, sunlit(vec3(.85), vec3(0., 1., 0.)), clamp(foam, 0., 1.)*.8)+plankton(vW.xz, foam);
            }
            c*=shade(vW)*mix(.8, 1.12, reveal(s));
            c+=cMid*crest(s)*.25;
            gl_FragColor=vec4(mist(c, vW), 1.);
          }
        `,
      own,
      { side: THREE.DoubleSide },
    ),
  );

  const sea = grid([...from(-640, -60, 16, 0.45), ...from(-56, -3.4, 48)], a, b, () => 0);
  solid(
    sea,
    lit(
      SHORE +
        `
          attribute vec2 at;
          varying vec3 vW;
          varying vec2 vA;
          varying float vC;
          void main(){
            vA=at;
            vec3 p=position;
            float o=-at.x, env=smoothstep(5., 11., o)*smoothstep(58., 26., o);
            vC=pow(.5+.5*sin(roll(o, at.y)), 5.)*env;
            p.y+=vC*(1.15+.7*soft(vec2(at.y*.07, uTime*.03)))*mix(.8, 1.25, reveal(at.y))+.10*sin(p.x*.16+uTime*.7)*sin(p.z*.11-uTime*.5)*smoothstep(8., 30., o);
            vW=p;
            gl_Position=projectionMatrix*viewMatrix*vec4(p, 1.);
          }
        `,
      SHORE +
        `
          varying vec3 vW;
          varying vec2 vA;
          varying float vC;
          void main(){
            float o=-vA.x, far=distance(vW, cameraPosition);
            vec3 n=ripple(vW.xz, 1.5/(1.+far*.018));
            vec3 dx=dFdx(vW), dy=dFdy(vW), g=normalize(cross(dx, dy));
            if(g.y<0.)g=-g;
            n=normalize(n+vec3(g.x, 0., g.z)*1.2*smoothstep(120., 30., far));
            vec3 deep=mix(cHaze, cTop, .6)*.16+cLow*.012*length(cTop)*6., shallow=sunlit(vec3(.17, .17, .12), vec3(0., 1., 0.));
            vec3 below=mix(shallow, deep, smoothstep(4., 17., o))+(cLow*.05+cSun*.05)*vC;
            vec3 c=water(vW, n, below);
            float grain=.7+.3*soft(vW.xz*9.);
            float foam=(smoothstep(.5, .9, vC)*smoothstep(34., 18., o)*(.5+.5*soft(vW.xz*vec2(.9, 1.4)))+wash(max(0., edge(vA.y)-vA.x), vW.xz)*smoothstep(30., 12., o))*grain;
            c=mix(c, sunlit(vec3(.85), vec3(0., 1., 0.)), clamp(foam, 0., 1.)*.85)+plankton(vW.xz, foam);
            c+=orb(vW)*.12+cMid*crest(vA.y)*.3+mix(cGlint, cSun, .35)*smoothstep(.15, .9, vC)*uTone*.45; // the melody shines through the tops of the waves
            gl_FragColor=vec4(mist(c, vW), 1.);
          }
        `,
      own,
    ),
  );

  // Rocks: three weathered shapes, stood in the sea as tall as the song is loud, and lying small on the sand.
  const stones: THREE.Matrix4[][] = [[], [], []];
  const stand = (s: number, d: number, y: number, size: [number, number, number]) =>
    stones[Math.floor(rnd() * 3)].push(beside(s, d, y, size, rnd() * 6.28));
  for (let s = START; s < end; s += 15 + rnd() * 26) {
    const L = loud(s),
      tall = 2 + 34 * L ** 1.7 * (0.35 + 0.8 * rnd()),
      d = -(17 + rnd() ** 1.4 * 85),
      fat = 2.5 + tall * (0.2 + 0.16 * rnd());
    stand(s, d - fat, -0.6, [fat, tall, fat * (0.7 + 0.6 * rnd())]);
    for (let k = Math.floor(rnd() * 4); k--;) {
      const z = 0.5 + rnd() * 2.4;
      stand(s + (rnd() - 0.5) * fat * 4, d - fat + (rnd() - 0.5) * fat * 3.4, -0.2, [
        z,
        z * (0.6 + rnd()),
        z,
      ]);
    }
    if (rnd() < 0.7) {
      const left = rnd() < 0.45,
        z = 0.35 + rnd() ** 2 * 1.3,
        dd = left ? -6.5 - rnd() * 3 : 6.5 + rnd() * 8,
        at = s + rnd() * 10;
      stand(at, dd, land(dd, at, 0) + z * 0.1, [z * 1.2, z * 0.8, z]);
    }
  }
  rocks().forEach((g, k) =>
    many(
      g,
      lit(
        `
          varying vec3 vW, vN;
          void main(){
            vec4 w=instanceMatrix*vec4(position, 1.);
            vW=w.xyz;
            vec3 q=vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2]));
            vN=normalize(mat3(instanceMatrix)*(normal/(q*q)));
            gl_Position=projectionMatrix*viewMatrix*w;
          }
        `,
        SHORE +
          ROCK +
          `
            varying vec3 vW, vN;
            void main(){
              vec3 n=normalize(vN), m, a=stone(vW, n, m);
              float low=vW.y+.5*soft(vW.xz*1.5), damp=smoothstep(1.7, .5, low);
              a=mix(a, vec3(.05, .065, .03), smoothstep(.55, .9, n.y)*smoothstep(2., 5., vW.y)*.6);
              vec3 v=normalize(vW-cameraPosition), c=sunlit(a*mix(1., .38, damp), m)*(.55+.45*smoothstep(-.6, 2.2, vW.y));
              c+=haze(reflect(v, m))*damp*.25*pow(1.-max(dot(-v, m), 0.), 3.);
              c+=orb(vW)*a;
              gl_FragColor=vec4(mist(c+cMid*crest(-vW.z)*.25, vW), 1.);
            }
          `,
        own,
      ),
      stones[k],
    ),
  );

  // Dune grass, in stretches so that only the grass near you is drawn.
  const straw = lit(
    `
      varying vec3 vW;
      varying float vH, vT;
      void main(){
        vec4 w=instanceMatrix*vec4(position, 1.);
        vH=position.y;
        vT=hash(instanceMatrix[3].xz);
        float gust=soft(w.xz*.07+vec2(uTime*.55, 0.));
        w.x+=(gust*.9+.12*sin(uTime*2.3+w.z*1.7)+.25*uTone)*vH*vH*.55;
        w.xyz+=brush(instanceMatrix[3].xyz, vH);
        vW=w.xyz;
        gl_Position=projectionMatrix*viewMatrix*w;
      }
    `,
    `
      varying vec3 vW;
      varying float vH, vT;
      void main(){
        vec3 v=normalize(vW-cameraPosition);
        vec3 a=mix(vec3(.11, .14, .05), vec3(.38, .32, .16), vT*.6+.4*smoothstep(.2, 1., vH));
        vec3 c=a*(mix(cHaze, cTop, .5)*1.3+cSun*(.22+.9*pow(max(dot(v, uSunDir), 0.), 3.)))*(.25+.95*smoothstep(0., .7, vH))+a*orb(vW);
        gl_FragColor=vec4(mist(c+cMid*crest(-vW.z)*.2, vW), 1.);
      }
    `,
    own,
    { side: THREE.DoubleSide },
  );
  strew(tuft(), straw, START, end, 620, (u) => {
    const d = 8.5 + rnd() ** 1.25 * 27,
      k = 0.7 + rnd() * 0.8;
    return noise(d * 0.16, u * 0.16) + 0.25 * smooth(9, 18, d) < 0.44
      ? undefined
      : beside(u, d, land(d, u, 0) - 0.04, [k * 1.25, k, k * 1.25], rnd() * 6.28);
  });

  // A lantern on a driftwood post for the first beat of each bar.
  const bar = along(song.period * 4),
    skip = Math.max(1, Math.round(13 / bar)),
    posts = song.beats
      .filter((_, i) => song.pos[i] === 0)
      .filter((t_, i) => i % skip === 0 && along(t_) > START && along(t_) < end)
      .map((t, i) => ({ s: along(t), d: i % 2 ? 6.6 : 5.6, lean: (rnd() - 0.5) * 0.16 }));
  const post = mergeGeometries([
    new THREE.CylinderGeometry(0.05, 0.075, 1.7, 7).translate(0, 0.75, 0),
    new THREE.BoxGeometry(0.5, 0.05, 0.05).translate(-0.2, 1.52, 0),
  ])!;
  const place = (p: (typeof posts)[number], up: number, size: [number, number, number]) =>
    beside(p.s, p.d, land(p.d, p.s, 0) + up, size);
  many(
    post,
    lit(
      `
        varying vec3 vW, vN;
        void main(){
          vec4 w=instanceMatrix*vec4(position, 1.);
          vW=w.xyz;
          vN=normal;
          gl_Position=projectionMatrix*viewMatrix*w;
        }
      `,
      `
        varying vec3 vW, vN;
        void main(){
          gl_FragColor=vec4(mist(sunlit(vec3(.16, .13, .1)*(.7+.5*soft(vW.xy*vec2(40., 6.))), normalize(vN))+cLamp*.02, vW), 1.);
        }
      `,
      own,
    ),
    posts.map((p) => place(p, 0, [1, 1, 1])),
  );
  const flare = `float q=uPlay-vS,a=.5+1.6*(q>0.?exp(-q*.12):exp(q*.9));`;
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
          m.xy+=position.xy*(2.1+vD*.03);
          gl_Position=projectionMatrix*m;
        }
      `,
      `
        varying vec2 vU;
        varying float vS, vD;
        void main(){
          float r=length(vU);
          ${flare}gl_FragColor=vec4(cLamp*(pow(max(0., 1.-r), 4.)*.5+smoothstep(.13, .06, r)*4.)*a*exp(-pow(vD*uFog, 1.5)), 1.);
        }
      `,
      {},
      GLOW,
    ),
    posts.map((p) => {
      const m = place(p, 1.32, [1, 1, 1]);
      m.elements[12] -= 0.42;
      return m;
    }),
  );
  many(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    lit(
      `
        varying vec2 vU;
        varying float vS, vD;
        void main(){
          vec4 w=instanceMatrix*vec4(position, 1.);
          vU=uv*2.-1.;
          vS=-instanceMatrix[3].z;
          vD=distance(w.xyz, cameraPosition);
          gl_Position=projectionMatrix*viewMatrix*w;
        }
      `,
      `
        varying vec2 vU;
        varying float vS, vD;
        void main(){
          ${flare}gl_FragColor=vec4(cLamp*vec3(.4, .32, .22)*a*.35*pow(max(0., 1.-length(vU)), 2.)*exp(-vD*uFog), 1.);
        }
      `,
      {},
      { ...GLOW, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 },
    ),
    posts.map((p) => place(p, 0.12, [6, 1, 6])),
  );

  return { mood, land: (d, s) => land(d, s, 0) };
}
