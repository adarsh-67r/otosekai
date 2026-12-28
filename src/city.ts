// The night city. Loudness builds the skyline, the melody bends the street, and the biggest moment is a ring drawn from the song.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Song } from './analysis';
import type { Tones } from './field';
import { along, GLOW, U } from './kit';
import { C, FRAG, LIGHT, lit, tile, type Built, type Leg, type Stage } from './stage';

const KERB = 7.2;
const FRONT = 13.2,
  SIZE = 1024;
const SKINS = [
  ['009', 16, 53],
  ['010', 40, 130],
  ['012', 32, 105],
  ['014', 32, 105],
  ['016', 32, 105],
  ['017', 12, 40],
] as const; // photo, floors in it, metres it covers
const WORDS = [
  '音世界',
  '喫茶',
  'ラーメン',
  '酒場',
  'レコード',
  '歌声',
  '夜光',
  '電気',
  'ホテル',
  '薬局',
  '本屋',
  '星空',
  '珈琲',
  '楽器',
  '写真館',
  '音楽',
];
export type Art = {
  skins: THREE.DataArrayTexture;
  signs: THREE.Texture;
  road: THREE.Texture;
  bumps: THREE.Texture;
  paving: THREE.Texture;
};

let art: Promise<Art> | undefined;
export const cityArt = () =>
  (art ??= loadArt().catch((e) => {
    art = undefined;
    throw e;
  }));

async function loadArt(): Promise<Art> {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = SIZE;
  const pen = sheet.getContext('2d', { willReadFrequently: true })!;
  const image = async (name: string) => {
    const r = await fetch(`/city/${name}.webp`);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return createImageBitmap(await r.blob());
  };
  const pixels = (b: ImageBitmap) => {
    pen.drawImage(b, 0, 0);
    b.close();
    return pen.getImageData(0, 0, SIZE, SIZE).data;
  };
  const font = new FontFace('Signs', 'url(/city/signs.woff2)');
  const [photos, road, bumps, paving] = await Promise.all([
    Promise.all(SKINS.map(([n]) => Promise.all([image(`${n}-color`), image(`${n}-emission`)]))),
    tile('/city/asphalt_02.webp'),
    tile('/city/asphalt_02_n.webp'),
    tile('/city/pavement_03.webp'),
    font.load().then((f) => document.fonts.add(f)),
  ]);
  // One stack of photos, with how brightly each window is lit kept in the alpha.
  const all = new Uint8Array(SIZE * SIZE * 4 * SKINS.length);
  photos.forEach(([colour, lit], k) => {
    const at = k * SIZE * SIZE * 4;
    all.set(pixels(colour), at);
    const e = pixels(lit);
    for (let i = 0; i < e.length; i += 4) all[at + i + 3] = Math.max(e[i], e[i + 1], e[i + 2]);
  });
  const skins = new THREE.DataArrayTexture(all, SIZE, SIZE, SKINS.length);
  skins.wrapS = skins.wrapT = THREE.RepeatWrapping;
  skins.minFilter = THREE.LinearMipmapLinearFilter;
  skins.magFilter = THREE.LinearFilter;
  skins.generateMipmaps = true;
  skins.anisotropy = 8;
  skins.needsUpdate = true;
  return { skins, signs: signSheet(), road, bumps, paving };
}

// Sixteen words, upright along the top and sideways below. Red is lettering, green is the frame.
function signSheet() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1024;
  const p = c.getContext('2d')!;
  p.textAlign = 'center';
  p.textBaseline = 'middle';
  p.globalCompositeOperation = 'lighter';
  const frame = (x: number, y: number, w: number, h: number) => {
    p.strokeStyle = '#0f0';
    p.lineWidth = 5;
    p.strokeRect(x + 9, y + 9, w - 18, h - 18);
    p.fillStyle = '#f00';
  };
  WORDS.forEach((word, i) => {
    const n = word.length,
      step = Math.min(118, 460 / n);
    frame(i * 128, 0, 128, 512);
    p.font = `${Math.min(88, step * 0.86)}px Signs`;
    [...word].forEach((ch, k) => {
      // the long-vowel bar stands up in vertical writing
      p.save();
      p.translate(i * 128 + 64, 256 + (k - (n - 1) / 2) * step);
      if (ch === 'ー') p.rotate(Math.PI / 2);
      p.fillText(ch, 0, 4);
      p.restore();
    });
    const x = (i % 4) * 512,
      y = 512 + Math.floor(i / 4) * 128;
    frame(x, y, 512, 128);
    p.font = '78px Signs';
    p.fillText(word, x + 256, y + 68, 450);
  });
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

const BLOCK_V = `
  attribute vec4 info;
  varying vec3 vW, vN, vP, vV;
  varying vec4 vI;
  varying float vDown, vS;
  void main(){
    vS=-instanceMatrix[3].z;
    vI=info;
    vN=normal;
    vec3 X=instanceMatrix[0].xyz, Z=instanceMatrix[2].xyz;
    float up=mix(.62, 1., reveal(vS)), h=instanceMatrix[1].y;
    vec4 w=instanceMatrix*vec4(position, 1.);
    w.y=(info.w+position.y*h)*up;
    vW=w.xyz;
    vP=position*vec3(length(X), h*up, length(Z));
    vDown=h*up-vP.y;
    vec3 v=vW-cameraPosition;
    vV=vec3(dot(v, normalize(X)), v.y, dot(v, normalize(Z)));
    gl_Position=projectionMatrix*viewMatrix*w;
  }
`;
const BLOCK_F = `
  precision highp sampler2DArray;
  uniform sampler2DArray skins;
  varying vec3 vW, vN, vP, vV;
  varying vec4 vI;
  varying float vDown, vS;
  const float ROWS[6]=float[6](${SKINS.map((s) => s[1].toFixed(1))}), SPAN[6]=float[6](${SKINS.map((s) => s[2].toFixed(1))});
  vec3 goods(float h){
    return .5+.5*cos(6.283*(h+vec3(0., .33, .67)));
  }
  // Shops are rooms you can see into: follow the eye through the glass to the wall, shelf or ceiling it meets.
  vec3 shop(float along, float y, vec3 v, float n){
    const float W=5.2, H=3.45;
    float cell=floor(along/W), x=along-cell*W, a=hash(vec2(cell+3., vI.y*97.)), b=hash(vec2(vI.y*31., cell+9.));
    vec3 street=cLamp*.05+haze(vec3(0., .1, -1.));
    if(x<.16||x>W-.16||y>H||y<.4)return street*vec3(.32, .3, .3);
    if(a>.68)return street*(.55+.3*sin(y*38.)*exp(-length(v)*.08))*(.7+.3*soft(vec2(x*2., y*3.))); // shutter down
    if(abs(x-W*.5)<.035)return vec3(.004);
    vec3 glow=b<.6?vec3(1., .66, .34):b<.86?vec3(.72, .9, 1.):vec3(1., .8, .6), d=normalize(vec3(v.z, v.y, max(-v.x*n, .001)));
    float tx=((d.x>0.?W:0.)-x)/d.x, ty=((d.y>0.?H:0.)-y)/d.y, tz=4.6/d.z, t=min(min(tx, ty), tz);
    vec3 h=vec3(x, y, 0.)+d*t, c;
    if(t==ty)c=d.y>0.?vec3(.35)+3.*step(.62, fract(h.z*.65))*step(.18, abs(h.x/W-.5)):vec3(.16)*(.7+.3*step(.5, fract(h.x)));
    else{
      float u=t==tz?h.x:h.z+7., kind=fract(b*7.3);
      if(kind<.45){
        vec2 g=vec2(u*5.5+hash(vec2(floor(h.y*2.4), cell))*3., h.y*2.4), f=fract(g);
        float k=hash(floor(g)+cell+vI.y*50.), tall=.45+.45*fract(k*17.); // shelves of small things
        vec3 thing=mix(vec3(.5+.4*fract(k*5.)), goods(k*.45+b), .5)*(.55+.45*smoothstep(.0, .5, f.x)*smoothstep(1., .6, f.x));
        c=mix(vec3(.10, .09, .08), thing*.8, step(f.y, tall)*step(.08, f.x)*step(.06, f.y))*(.4+.28*h.y);
        c=mix(c, vec3(.5), step(2.85, h.y));
      }
      else if(kind<.8){
        vec2 l=vec2(fract(u*.75)-.5, (h.y-2.35)*.75*1.3);
        float lamp=exp(-dot(l, l)*9.);
        vec2 g=vec2(u*7., (h.y-1.2)*2.2), f=fract(g);
        float k=hash(floor(g)+cell); // a bar: hanging lamps, bottles, a counter
        c=vec3(.34, .2, .12)*(.25+lamp*2.6)+smoothstep(.05, .03, length(l))*6.;
        if(g.y>0.&&g.y<2.)c=mix(c, goods(k*.4+.05)*(.25+lamp), step(f.y, .35+.4*k)*step(.25, f.x)*step(f.x, .75)*.8);
        if(h.y<1.1)c=vec3(.06, .035, .02)*(1.+h.y);
      }
      else c=vec3(.62, .56, .46)*(.55+.45*smoothstep(.15, .5, fract(u*3.2)))*(.35+.25*h.y);
    }
    return glow*c*(.8+.3*uLevel.y)*exp(-h.z*.12)+haze(reflect(normalize(v), vec3(n, 0., 0.)))*.5;
  }
  void main(){
    bool face=abs(vN.x)>.5;
    float along=face?vP.z:vP.x;
    int k=int(vI.z+.5);
    float show=mix(.45, 1., reveal(vS));
    vec2 uv=vec2(along, vDown)/SPAN[k]+floor(vec2(vI.y*32., fract(vI.y*7.)*32.))/ROWS[k];
    vec4 t=texture(skins, vec3(uv, float(k)));
    vec3 a=pow(t.rgb, vec3(2.2));
    float r=hash(floor(uv*ROWS[k])+vI.y*71.), lvl=vI.x<.5?uLevel.x:vI.x<1.5?uLevel.y:uLevel.z;
    vec3 bounce=haze(vec3(0., .12, -1.))*1.6+cLamp*.16*exp(-vW.y*.13)*step(vI.x, .5)+orb(vW)*.5;
    vec3 c=a*bounce+a*t.a*mix(3.8, 1.7, exp(-length(vV)*.03))*show*(r>.7?.35+2.2*lvl:1.); // most windows just glow, some follow the sound
    c+=haze(vec3(0., .2, -1.))*.35*pow(1.-abs(dot(normalize(vV), vN)), 4.);
    if(vN.y>.5)c=bounce*.05;
    else if(vI.x<.5&&face&&vI.w<.5&&vW.y<4.6)c=vW.y>4.35?bounce*.12:shop(along+vI.y*40., vW.y, vV, sign(vN.x));
    else if(vI.y>.66)c+=cLamp*smoothstep(.45, .2, abs(vDown-.6))*(.10+.18*uBeat*uLevel.x); // lit crowns keep the beat
    c+=cMid*crest(vS)*.5;
    gl_FragColor=vec4(mist(c, vW), 1.);
  }
`;

const ROAD_V = `
  uniform mat4 textureMatrix;
  attribute vec3 road;
  varying vec4 vM;
  varying vec3 vW, vR;
  void main(){
    vR=road;
    vM=textureMatrix*vec4(position, 1.);
    vec4 w=modelMatrix*vec4(position, 1.);
    vW=w.xyz;
    gl_Position=projectionMatrix*viewMatrix*w;
  }
`;
const ROAD_F = `
  uniform sampler2D tDiffuse, map, bumps;
  uniform vec3 color;
  varying vec4 vM;
  varying vec3 vW, vR;
  // Raindrops: one ring at a time in each small square of water.
  vec2 drops(vec2 p){
    vec2 i=floor(p), f=fract(p)-.5;
    float h=hash(i), t=fract(uTime*(.8+h*.5)+h*9.);
    vec2 o=f-(vec2(hash(i+4.), hash(i+8.))-.5)*.5;
    float d=length(o);
    return o/max(d, .01)*sin((d-t*.45)*48.)*smoothstep(.09, 0., abs(d-t*.45))*(1.-t);
  }
  void main(){
    float d=vR.x, s=vR.y, far=distance(vW, cameraPosition);
    vec2 g=vec2(vW.x, vW.z)*.22;
    vec3 a=pow(texture2D(map, g).rgb, vec3(2.2));
    vec2 n=texture2D(bumps, g).xy-.5;
    float pud=smoothstep(.46, .62, soft(vW.xz*vec2(.22, .09)+3.)*.7+soft(vW.xz*.8)*.3+.1*smoothstep(5., 7., abs(d))), near=exp(-far*.05);
    vec2 uv=vM.xy/vM.w+n*mix(.05, .004, pud)*(.3+near)+uRain*(drops(vW.xz*1.7)+drops(vW.xz*2.9+5.))*.012*near*(.3+pud);
    float smear=mix(.055, .006, pud);
    vec3 m=vec3(0.);
    for(int i=0;i<9;i++){
      float k=(float(i)-4.)/4.;
      m+=min(texture2D(tDiffuse, uv+vec2(k*smear*.1, k*smear)).rgb, vec3(6.));
    }
    m/=9.;
    vec3 v=normalize(cameraPosition-vW);
    float f=.05+.95*pow(1.-max(v.y, 0.), 4.);
    vec3 light=cLamp*vR.z*.5+haze(vec3(0., .3, -1.))+orb(vW)*1.1;
    float worn=.55+.45*soft(vW.xz*3.), paint=max(step(abs(abs(d)-6.7), .07), step(abs(d), .06)*step(.55, fract(s*.09)))*worn;
    vec3 c=mix(a*.55, vec3(.42), paint*.7)*light*mix(1., .35, pud)*shade(vW)+m*f*mix(.55, 1.05, pud);
    float ring=abs(length(vW.xz-uOrb.xz)-(1.-uBeat)*26.);
    c+=cMid*.05*smoothstep(.7, 0., ring)*uBeat*uLevel.x; // each beat runs out across the water
    c+=cMid*crest(s)*.35;
    gl_FragColor=vec4(mist(c, vW), 1.);
  }
`;

export function buildCity(
  kit: Stage,
  art: Art,
  leg: Leg,
  song: Song,
  moment: number,
  tones: Tones,
  rnd: () => number,
): Built {
  const { solid, many, each, centre, beside, loud, light, put } = kit,
    from = leg.from,
    end = leg.to;
  const box = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    v = new THREE.Vector3(),
    sc = new THREE.Vector3();
  // Sad songs bring rain, bright ones a clear sky. The deeper the bass, the warmer the street lamps.
  const weather = leg.glad < 0.42 ? 'rainy' : leg.bright > 0.62 ? 'clear' : 'misty',
    lamp = leg.bass,
    rainy = weather === 'rainy',
    misty = weather === 'misty';
  const mood = {
    top: new THREE.Color(0.0022, 0.0045, 0.012).lerp(light(tones.low, 0.05), 0.35),
    haze: new THREE.Color(0.017, 0.027, 0.046).lerp(light(tones.glint, 0.11), 0.3),
    sun: new THREE.Color(0, 0, 0),
    lamp:
      lamp > 0.42
        ? new THREE.Color(1, 0.5, 0.17)
        : lamp > 0.25
          ? new THREE.Color(1, 0.74, 0.46)
          : new THREE.Color(0.62, 0.82, 1),
    dir: new THREE.Vector3(0, 0.12, -1).normalize(),
    fog: misty ? 0.0088 : rainy ? 0.0062 : 0.0044,
    rain: rainy ? 1 : 0,
    cloud: rainy ? 0.75 : misty ? 0.4 : 0,
    stars: 0.7,
    aurora: 0,
  };

  // Buildings: a full row on the street, two looser rows of towers behind it.
  const at: THREE.Matrix4[] = [],
    info: number[][] = [],
    boards: THREE.Matrix4[] = [],
    word: number[][] = [];
  const vending: THREE.Matrix4[] = [];
  const inks = [
    light(tones.glint),
    light(tones.low, 1.2),
    light('#ff4a36'),
    light('#ffb45a'),
    light('#dff1ff'),
  ];
  const board = (m: THREE.Matrix4, upright: boolean) => {
    const c = inks[Math.floor(rnd() * inks.length)];
    boards.push(m);
    word.push([Math.floor(rnd() * WORDS.length), upright ? 1 : 0, rnd(), c.r, c.g, c.b]);
  };
  const block = (
    s: number,
    off: number,
    w: number,
    h: number,
    deep: number,
    lane: number,
    base = 0,
    seed = rnd(),
    skin = lane ? Math.floor(rnd() * SKINS.length) : 2 + Math.floor(rnd() * 4),
  ) => {
    at.push(beside(s, off, base, [deep, h, w]));
    info.push([lane, seed, skin, base]);
    return { seed, skin };
  };
  for (const side of [-1, 1]) {
    for (let s = from; s < end;) {
      const w = 12 + rnd() * 13,
        mid = s + w / 2,
        h = 10 + loud(mid) ** 1.7 * 74 * (0.5 + 0.65 * rnd()),
        deep = 16 + rnd() * 8,
        off = side * (FRONT + deep / 2);
      const { seed, skin } = block(mid, off, w, h, deep, 0);
      if (h > 30 && rnd() < 0.65)
        block(mid, off + side * 2, w * 0.62, h * (0.2 + rnd() * 0.3), deep * 0.6, 0, h, seed, skin);
      for (let k = Math.floor(w / 6); k--;) {
        // signs hang over the pavement and stand above the shops
        const along = s + 2.5 + k * 6 + rnd() * 1.5;
        if (along > s + w - 1) continue;
        if (rnd() < 0.55) {
          const tall = Math.min(h * 0.4, 3.5 + rnd() * 4.5);
          board(
            beside(
              along,
              side * (FRONT - 0.95),
              5.2 + rnd() * Math.max(0, Math.min(9, h * 0.62 - tall - 5)) + tall / 2,
              [tall / 4 + 0.25, tall, 0.22],
            ),
            true,
          );
        }
        if (rnd() < 0.6)
          board(beside(along + 1.2, side * (FRONT - 0.12), 4.05, [4.4, 1.05, 0.2], Math.PI / 2), false);
      }
      if (rnd() < 0.4)
        for (let k = 0, n = 1 + Math.floor(rnd() * 3), a = s + 2 + rnd() * (w - 6); k < n; k++)
          vending.push(
            beside(a + k * 1.12, side * (FRONT - 0.42), 0.14 + 0.95, [1.06, 1.9, 0.74], Math.PI / 2),
          );
      s += w + (rnd() < 0.16 ? 4.5 : 0.12);
    }
    for (const lane of [1, 2])
      for (let s = from; s < end; s += 27 + rnd() * 16) {
        const w = 15 + rnd() * 13;
        block(
          s,
          side * (lane * 36 + 10 + rnd() * 8),
          w,
          18 + loud(s) ** 1.5 * (62 + lane * 34) * (0.45 + 0.8 * rnd()),
          15 + rnd() * 10,
          lane,
        );
      }
  }
  const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  each(cube, 'info', 4, info);
  many(cube, lit(BLOCK_V, BLOCK_F, { skins: { value: art.skins } }), at);

  const plate = new THREE.BoxGeometry(1, 1, 1);
  each(
    plate,
    'word',
    3,
    word.map((w) => w.slice(0, 3)),
  );
  each(
    plate,
    'ink',
    3,
    word.map((w) => w.slice(3)),
  );
  many(
    plate,
    lit(
      `
        attribute vec3 word, ink;
        varying vec3 vW, vI, vK;
        varying vec2 vU;
        varying float vF;
        void main(){
          vec4 w=instanceMatrix*vec4(position, 1.);
          vW=w.xyz;
          vI=word;
          vK=ink;
          vF=step(.5, abs(normal.z));
          vU=word.y>.5?vec2((word.x+uv.x)/16., .5+uv.y*.5):vec2((mod(word.x, 4.)+uv.x)/4., .5-(floor(word.x/4.)+1.-uv.y)/8.);
          gl_Position=projectionMatrix*viewMatrix*w;
        }
      `,
      `
        uniform sampler2D signs;
        varying vec3 vW, vI, vK;
        varying vec2 vU;
        varying float vF;
        void main(){
          vec3 t=texture2D(signs, vU).rgb;
          float beat=vI.z>.72?.7+.35*uBeat*uLevel.x:.85+.15*uLevel.y;
          float on=mix(.4, 1., reveal(-vW.z));
          vec3 neon=mix(vK*.10+.006, vec3(.62, .56, .46), smoothstep(.45, .85, t.r))*beat*.8+vK*t.g*.12, panel=mix(mix(vK, vec3(1., .9, .74), .6)*.5*beat, vec3(.02), t.r);
          vec3 c=vF<.5?vK*.04:(vI.z<.32?panel:neon)*on;
          gl_FragColor=vec4(mist(c+cMid*crest(-vW.z)*.4, vW), 1.);
        }
      `,
      { signs: { value: art.signs } },
    ),
    boards,
  );

  many(
    new THREE.BoxGeometry(1, 1, 1),
    lit(
      `
        varying vec3 vW, vN;
        varying vec2 vU;
        varying float vF, vS;
        void main(){
          vec4 w=instanceMatrix*vec4(position, 1.);
          vW=w.xyz;
          vU=uv;
          vF=step(.5, abs(normal.z));
          vN=normalize(mat3(instanceMatrix)*normal);
          vS=hash(instanceMatrix[3].xz);
          gl_Position=projectionMatrix*viewMatrix*w;
        }
      `,
      `
        varying vec3 vW, vN;
        varying vec2 vU;
        varying float vF, vS;
        void main(){
          vec3 paint=vS<.4?vec3(.55, .58, .6):vS<.7?vec3(.5, .03, .03):vec3(.03, .13, .42), c=paint*(cLamp*.09+haze(vN)+orb(vW));
          if(vF>.5){
            vec2 p=vU, g=vec2(p.x*8., (p.y-.44)*7.4);
            if(p.y>.44&&p.y<.95&&p.x>.07&&p.x<.93){
              vec2 f=fract(g)-.5;
              float k=hash(floor(g)+vS*40.);
              vec3 can=.35+.65*cos(6.283*(k+vec3(0., .33, .67)));
              c=vec3(.75, .9, 1.)*(.75+.25*uBeat*uLevel.x);
              c=mix(c, max(can, 0.)*.8, step(abs(f.x), .27)*step(abs(f.y+.06), .34));
              c=mix(c, vec3(.12), step(.42, abs(f.y)));
            }
            else if(p.y>.12&&p.y<.24&&p.x>.15&&p.x<.7)c=vec3(.008);
            else if(p.y>.3&&p.y<.4&&p.x>.72&&p.x<.86)c=vec3(.1, .8, .4);
          }
          gl_FragColor=vec4(mist(c, vW), 1.);
        }
      `,
    ),
    vending,
  );

  // Street lamps stand on the first beat of each bar and flare as the song passes under them.
  const bars = song.beats.filter((_, i) => (i - song.downbeat) % 4 === 0).map(along),
    bar = along(song.period * 4),
    skip = Math.max(1, Math.round(15 / bar));
  const posts = bars.filter((_, i) => i % skip === 0),
    step = bar * skip;
  for (let s = (posts[0] ?? 0) - step; s > from; s -= step) posts.unshift(s);
  for (let s = (posts[posts.length - 1] ?? 0) + step; s < end; s += step) posts.push(s);
  const lamps = posts.filter((s) => s > from && s < end).map((s, i) => ({ s, side: i % 2 ? 1 : -1 }));
  const pole = mergeGeometries([
    new THREE.CylinderGeometry(0.06, 0.11, 8.4, 8).translate(0, 4.2, 0),
    new THREE.CylinderGeometry(0.16, 0.2, 0.8, 8).translate(0, 0.4, 0),
    new THREE.BoxGeometry(2.7, 0.08, 0.1).translate(-1.3, 8.3, 0),
    new THREE.BoxGeometry(0.9, 0.12, 0.3).translate(-2.5, 8.24, 0),
  ])!;
  const dark = lit(
    `
      varying vec3 vW, vN;
      void main(){
        vec4 w=instanceMatrix*vec4(position, 1.);
        vW=w.xyz;
        vN=normalize(mat3(instanceMatrix)*normal);
        gl_Position=projectionMatrix*viewMatrix*w;
      }
    `,
    `
      varying vec3 vW, vN;
      void main(){
        vec3 v=normalize(vW-cameraPosition);
        vec3 c=(cLamp*.03+orb(vW)*.1)*(.4+.6*max(vN.y, 0.))+haze(reflect(v, vN))*(.25+pow(1.-abs(dot(v, vN)), 3.));
        gl_FragColor=vec4(mist(c, vW), 1.);
      }
    `,
  );
  many(
    pole,
    dark,
    lamps.map((l) => beside(l.s, l.side * 7.9, 0.14, [1, 1, 1], l.side < 0 ? Math.PI : 0)),
  );
  const flare = `float q=uPlay-vS,a=.75+1.5*(q>0.?exp(-q*.12):exp(q*.9));`;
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
          m.xy+=position.xy*(3.6+vD*.045);
          gl_Position=projectionMatrix*m;
        }
      `,
      `
        varying vec2 vU;
        varying float vS, vD;
        void main(){
          float r=length(vU);
          ${flare}float g=pow(max(0., 1.-r), 4.)*.8+smoothstep(.12, .05, r)*9.;
          gl_FragColor=vec4(cLamp*g*a*exp(-pow(vD*uFog, 1.5)), 1.);
        }
      `,
      {},
      GLOW,
    ),
    lamps.map((l) => beside(l.s, l.side * 5.4, 8.25, [1, 1, 1])),
  );
  many(
    new THREE.ConeGeometry(3.4, 8.1, 20, 1, true).translate(0, -4.05, 0),
    lit(
      `
        varying vec3 vW, vN;
        varying float vY, vS;
        void main(){
          vec4 w=instanceMatrix*vec4(position, 1.);
          vS=-instanceMatrix[3].z;
          vW=w.xyz;
          vN=normalize(mat3(instanceMatrix)*normal);
          vY=-position.y/8.1;
          gl_Position=projectionMatrix*viewMatrix*w;
        }
      `,
      `
        varying vec3 vW, vN;
        varying float vY, vS;
        void main(){
          ${flare}vec3 v=vW-cameraPosition;
          float e=pow(abs(dot(normalize(v), vN)), 2.);
          gl_FragColor=vec4(cLamp*a*e*.05*(uFog*140.)*pow(max(0., 1.-vY), 1.4)*smoothstep(1.5, 7., length(v))*exp(-length(v)*uFog), 1.);
        }
      `,
      {},
      { ...GLOW, side: THREE.DoubleSide },
    ),
    lamps.map((l) => beside(l.s, l.side * 5.4, 8.2, [1, 1, 1])),
    1,
  );

  // Wires sag from pole to pole, and now and then cross the street.
  const wire: number[] = [],
    top = (s: number, off: number, y: number) => {
      const m = beside(s, off, y, [1, 1, 1]).elements;
      return [m[12], m[13], m[14]];
    };
  const hang = (a: number[], b: number[], sag: number) => {
    const p = (t: number) => a.map((x, i) => x + (b[i] - x) * t - (i === 1 ? sag * 4 * t * (1 - t) : 0));
    for (let i = 0; i < 10; i++) wire.push(...p(i / 10), ...p((i + 1) / 10));
  };
  lamps.forEach((l, i) => {
    const next = lamps[i + 2],
      over = lamps[i + 1];
    if (next)
      for (const y of [8.6, 9.3, 9.6])
        hang(top(l.s, l.side * 8, y), top(next.s, next.side * 8, y), 0.7 + y * 0.03);
    if (over && rnd() < 0.3)
      hang(top(l.s, l.side * 8, 9.5), top(over.s, over.side * 12.8, 11 + rnd() * 3), 0.9);
  });
  const cables = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)),
    lit(
      `
        varying vec3 vW;
        void main(){
          vW=position;
          vW.x+=.10*sin(uTime*1.7+position.z*.35);
          vW.y+=.07*sin(uTime*2.3+position.z*.5)+.06*uBeat*uLevel.x*sin(position.z*1.1);
          gl_Position=projectionMatrix*viewMatrix*vec4(vW, 1.);
        }
      `,
      `varying vec3 vW;void main(){gl_FragColor=vec4(mist(vec3(.001),vW),1.);}`,
    ),
  );
  put(cables, cables.material, 1);

  // The road mirrors the street; the pavements beside it are only damp. Lamp light is worked out once, per strip.
  const under = (s: number, d: number) => {
    let sum = 0;
    if (!lamps.length) return 0;
    const i = Math.round((s - lamps[0].s) / step);
    for (let k = Math.max(0, Math.min(lamps.length - 1, i - 2)); k <= Math.min(lamps.length - 1, i + 2); k++)
      sum += 1 / (1 + ((s - lamps[k].s) ** 2 + (d - lamps[k].side * 5.4) ** 2) * 0.035);
    return sum;
  };
  const strip = (cols: [number, number][], flat: boolean) => {
    const pos: number[] = [],
      road: number[] = [],
      idx: number[] = [],
      rows = Math.ceil((end - from + 28) / 2.5),
      W = cols.length;
    for (let r = 0; r <= rows; r++) {
      const s = from - 14 + r * 2.5,
        x = centre(s);
      for (const [d, y] of cols) {
        pos.push(x + d, flat ? s : y, flat ? 0 : -s);
        road.push(d, s, under(s, d));
      }
    }
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < W - 1; c++) {
        const i = r * W + c;
        idx.push(i, i + 1, i + W, i + 1, i + W + 1, i + W);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('road', new THREE.Float32BufferAttribute(road, 3));
    g.setIndex(idx);
    return g;
  };
  const road = new Reflector(
    strip(
      Array.from({ length: 9 }, (_, i) => [((i - 4) / 4) * KERB, 0]),
      true,
    ),
    {
      textureWidth: 1024,
      textureHeight: 768,
      clipBias: 0.002,
      multisample: 0,
      shader: {
        name: 'wet road',
        uniforms: {
          color: { value: null },
          uEnds: { value: null },
          tDiffuse: { value: null },
          textureMatrix: { value: null },
        },
        vertexShader: LIGHT + ROAD_V,
        fragmentShader: FRAG + ROAD_F,
      },
    },
  );
  Object.assign((road.material as THREE.ShaderMaterial).uniforms, U, C, {
    map: { value: art.road },
    bumps: { value: art.bumps },
  });
  road.rotation.x = -Math.PI / 2;
  put(road, road.material as THREE.Material, 0);
  const damp = lit(
    `
      attribute vec3 road;
      varying vec3 vW, vR;
      void main(){
        vW=position;
        vR=road;
        gl_Position=projectionMatrix*viewMatrix*vec4(position, 1.);
      }
    `,
    `
      uniform sampler2D map;
      varying vec3 vW, vR;
      void main(){
        vec3 a=pow(texture2D(map, vec2(abs(vR.x)+vW.y, vR.y)*.27).rgb, vec3(2.2));
        vec3 v=normalize(vW-cameraPosition);
        float in_=smoothstep(8.5, 13.2, abs(vR.x)), spill=in_*(.25+.75*soft(vec2(vR.y*.19, sign(vR.x)*9.)));
        vec3 c=a*(cLamp*vR.z*.42+vec3(1., .66, .36)*spill*.22+haze(vec3(0., .3, -1.))+orb(vW))*.6;
        c+=(haze(vec3(v.x, -v.y, v.z))+vec3(1., .6, .3)*spill*.06)*pow(1.-max(-v.y, 0.), 4.)*soft(vW.xz*1.3);
        c*=.5+.5*smoothstep(.0, .13, vW.y);
        gl_FragColor=vec4(mist(c+cMid*crest(vR.y)*.3, vW), 1.);
      }
    `,
    { map: { value: art.paving } },
    { side: THREE.DoubleSide },
  );
  for (const k of [-1, 1])
    solid(
      strip(
        [
          [k * KERB, 0],
          [k * KERB, 0.14],
          [k * 9.5, 0.14],
          [k * 12, 0.14],
          [k * 19, 0.14],
        ],
        false,
      ),
      damp,
    );

  // Small lights set into the road, one pair on every beat.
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
          float q=uPlay-vS, a=.25+4.*(q>0.?exp(-q*.2):exp(q*1.4)), r=length(vU);
          gl_FragColor=vec4(cLamp*a*(pow(max(0., 1.-r), 3.)*.08+smoothstep(.2, .1, r)*.3)*exp(-vD*uFog), 1.);
        }
      `,
      {},
      { ...GLOW, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 },
    ),
    song.beats.flatMap((t, i) => {
      if (along(t) < from || along(t) > end) return [];
      const big = (i - song.downbeat) % 4 === 0 ? 1.5 : 0.9;
      return [-2.6, 2.6].map((d) =>
        box.compose(v.set(centre(along(t)) + d, 0.02, -along(t)), q.identity(), sc.set(big, 1, big)).clone(),
      );
    }),
    1,
  );

  // Parked cars, on the side without a lamp.
  const hue: number[][] = [],
    paints = ['#0c0f14', '#c9ced2', '#3a0d10', '#101f3a', '#e4b32a', '#1d2a24'];
  const parked: THREE.Matrix4[] = [];
  lamps.forEach((l) => {
    if (l.s < 14 || rnd() > 0.42 || Math.abs(l.s - along(moment)) < 14) return;
    const d = -l.side * 5.9;
    parked.push(beside(l.s, d, 0, [1, 1, 1], d > 0 ? 0 : Math.PI));
    const c = light(paints[Math.floor(rnd() * paints.length)]);
    hue.push([c.r, c.g, c.b]);
  });
  const car = carShape();
  each(car, 'paint', 3, hue);
  many(
    car,
    lit(
      `
        attribute float part;
        attribute vec3 paint;
        varying vec3 vW, vN, vC;
        varying float vA;
        void main(){
          vec4 w=instanceMatrix*vec4(position, 1.);
          vW=w.xyz;
          vN=normalize(mat3(instanceMatrix)*normal);
          vC=paint;
          vA=part;
          gl_Position=projectionMatrix*viewMatrix*w;
        }
      `,
      `
        varying vec3 vW, vN, vC;
        varying float vA;
        void main(){
          vec3 n=normalize(vN), v=normalize(vW-cameraPosition), r=reflect(v, n);
          float f=.06+.94*pow(1.-max(-dot(v, n), 0.), 4.);
          vec3 room=haze(r)*1.5+cLamp*(smoothstep(.75, .98, r.y)*1.2+.12*step(.35, soft(vec2(r.z*5.+vW.z*.3, r.y*9.)))*smoothstep(.0, .15, r.y))+cGlint*.12*smoothstep(.55, .8, soft(r.zy*6.+vW.z*.2));
          vec3 body=vA<.5?vC:vA<1.5?vec3(.004):vec3(.008);
          vec3 c=body*(cLamp*.22*max(n.y, .15)+haze(n)+orb(vW))+room*f*(vA<1.5?1.:.15);
          if(vA>2.5)c=vA<3.5?vec3(.25, .27, .3):vec3(.6, .015, .01)*(.5+uBeat*uLevel.x);
          gl_FragColor=vec4(mist(c, vW), 1.);
        }
      `,
    ),
    parked,
  );

  if (rainy) {
    const drop: number[] = [],
      tip: number[] = [];
    for (let i = 0; i < 2600; i++) {
      const p = [rnd() * 44, rnd() * 26, rnd() * 44];
      drop.push(...p, ...p);
      tip.push(0, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(drop, 3));
    g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
    const rain = new THREE.LineSegments(
      g,
      lit(
        `
          attribute float tip;
          varying float vA;
          void main(){
            vec3 B=vec3(44., 26., 44.), p=position;
            p.y-=uTime*(19.+hash(position.xz)*5.);
            p.x+=uTime*1.6;
            p=mod(p-cameraPosition, B)-B*.5+cameraPosition;
            p.y+=tip*.75;
            p.x-=tip*.06;
            vA=(1.-tip*.8)*smoothstep(1., 4., distance(p, cameraPosition));
            gl_Position=projectionMatrix*viewMatrix*vec4(p, 1.);
          }
        `,
        `varying float vA;void main(){gl_FragColor=vec4((cLamp*.05+cHaze*1.4)*vA*uRain,1.);}`,
        {},
        GLOW,
      ),
    );
    rain.name = 'rain';
    put(rain, rain.material, 1);
  }
  return { mood, land: (d) => (Math.abs(d) > KERB ? 0.14 : 0), road };
}

// A small hatchback: body, glass, wheels and lights in one shape. Nose towards -z.
function carShape() {
  const side = (pts: [number, number][], wide: number, bevel: number) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(...p))), {
      depth: wide - bevel * 2,
      bevelEnabled: true,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 3,
    });
    return g.translate(0, 0, -(wide - bevel * 2) / 2).rotateY(Math.PI / 2);
  };
  const tag = (g: THREE.BufferGeometry, part: number) => {
    const f = g.index ? g.toNonIndexed() : g;
    f.deleteAttribute('uv');
    f.setAttribute(
      'part',
      new THREE.BufferAttribute(new Float32Array(f.getAttribute('position').count).fill(part), 1),
    );
    return f;
  };
  const wheel = (x: number, z: number) =>
    tag(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 18).rotateZ(Math.PI / 2).translate(x, 0.33, z), 2);
  return mergeGeometries([
    tag(
      side(
        [
          [-2.02, 0.34],
          [-2.05, 0.72],
          [-1.95, 0.92],
          [1.0, 0.98],
          [1.95, 0.78],
          [2.06, 0.58],
          [2.02, 0.34],
        ],
        1.76,
        0.09,
      ),
      0,
    ),
    tag(
      side(
        [
          [-1.86, 0.95],
          [-1.5, 1.38],
          [0.12, 1.42],
          [0.98, 0.97],
        ],
        1.5,
        0.1,
      ),
      1,
    ),
    tag(
      side(
        [
          [-1.42, 1.45],
          [0.05, 1.49],
          [0.05, 1.5],
          [-1.42, 1.47],
        ],
        1.38,
        0.04,
      ),
      0,
    ),
    ...[-0.78, 0.78].flatMap((x) => [wheel(x, -1.28), wheel(x, 1.25)]),
    ...[-0.62, 0.62].flatMap((x) => [
      tag(new THREE.BoxGeometry(0.38, 0.13, 0.05).translate(x, 0.72, -2.12), 3),
      tag(new THREE.BoxGeometry(0.36, 0.15, 0.05).translate(x, 0.8, 2.13), 4),
    ]),
  ])!;
}
