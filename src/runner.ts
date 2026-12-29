// Draws the run: the runner, the notes, the obstacles and the equipment.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Body, type loadBody } from './body';
import type { Kind } from './journey';
import { along, GLOW, U } from './kit';
import { FLY, SLIDE, type Gear, type Run, type Track } from './run';
import { options } from './settings';
import type { Shore } from './coast';
import { C, lit, ROCK, WATER } from './stage';

export const LANE = 2.7;
export type Way = {
  centre: (s: number) => number;
  ground: (x: number, s: number) => number;
  kindAt: (s: number) => Kind;
};
type Solid = THREE.BufferGeometry;
// A piece of a shape: which material it has, and the middle of the piece it breaks into.
const part = (g: Solid, n: number) => {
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
// A rock has no pieces of its own, so its faces are shared out between a dozen points inside it.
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
const box = (w: number, h: number, d: number, x: number, y: number, z: number, n: number) =>
  part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), n);
const rod = (r: number, long: number, y: number, n: number, x = 0, z = 0, flat = true) =>
  part(
    (flat
      ? new THREE.CylinderGeometry(r, r, long, 12).rotateZ(Math.PI / 2)
      : new THREE.CylinderGeometry(r * 0.8, r, long, 10)
    ).translate(x, y, z),
    n,
  );

// Parts: 0 plain, 1 its warning light, 2 striped, 3 glass.
function shapes(city: boolean): Record<'low' | 'high' | 'full', Solid> {
  const join = (list: Solid[]) => mergeGeometries(list)!;
  if (city)
    return {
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
        ...[-1, 1].flatMap((x) => [0.75, 1.5, 2.2].map((y) => box(0.1, 0.07, 0.08, x, y, -0.07, 3))),
        box(2.1, 0.16, 0.16, 0, 0.42, -0.12, 2),
        box(0.46, 0.13, 0.05, 0, 0.62, -0.06, 1),
        box(2.1, 0.06, 0.1, 0, 2.47, -0.08, 1),
        ...[-0.85, 0.85].flatMap((x) => [
          box(0.18, 0.42, 0.1, x, 0.85, -0.08, 1),
          part(
            new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14).rotateZ(Math.PI / 2).translate(x, 0.36, -0.7),
            3,
          ),
          part(
            new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14).rotateZ(Math.PI / 2).translate(x, 0.36, -2.6),
            3,
          ),
        ]),
      ]),
    };
  const ball = new THREE.IcosahedronGeometry(1.15, 6);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  const rock = mergeVertices(ball),
    p = rock.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)],
      k =
        1 +
        0.13 * Math.sin(x * 3.1 + y * 2) +
        0.1 * Math.sin(z * 4.3 - y * 3) +
        0.04 * Math.sin(x * 11 + z * 9);
    p.setXYZ(i, x * k, y * k * 1.25, z * k);
  }
  rock.computeVertexNormals();
  rock.translate(0, 0.9, -1);
  return {
    low: join([
      rod(0.3, 2.4, 0.42, 0),
      rod(0.12, 0.9, 0.8, 0, -0.5),
      rod(0.035, 2.2, 0.76, 1),
      rod(0.13, 0.7, 0.13, 0, -0.9, 0, false),
      rod(0.13, 0.7, 0.13, 0, 0.9, 0, false),
    ]),
    high: join([
      rod(0.13, 2.9, 2.35, 0),
      rod(0.035, 2.5, 1.5, 1),
      ...[-1.27, 1.27].map((x) => rod(0.12, 2.6, 1.2, 0, x, 0, false)),
      ...[-0.8, -0.27, 0.27, 0.8]
        .map((x) => [
          part(new THREE.SphereGeometry(0.2, 18, 14).scale(1, 1.2, 1).translate(x, 1.85, 0), 1),
          box(0.17, 0.05, 0.17, x, 2.09, 0, 3),
          box(0.15, 0.04, 0.15, x, 1.61, 0, 3),
          box(0.02, 0.24, 0.02, x, 2.22, 0, 3),
        ])
        .flat(),
    ]),
    full: join([
      crack(part(rock, 0)),
      part(new THREE.TorusGeometry(1.32, 0.035, 6, 40).rotateX(Math.PI / 2).translate(0, 0.12, -1), 1),
    ]),
  };
}
// Out of town the obstacles are made of what lies around.
const STUFF: Partial<Record<Kind, number[]>> = {
  coast: [0.2, 0.16, 0.125],
  canyon: [0.5, 0.23, 0.11],
  lava: [0.06, 0.05, 0.055],
  snow: [0.42, 0.52, 0.66],
  fields: [0.3, 0.24, 0.16],
  sky: [0.46, 0.43, 0.4],
  reef: [0.42, 0.2, 0.19],
  cave: [0.17, 0.15, 0.26],
  shrine: [0.25, 0.26, 0.25],
};
const WHERE: Kind[] = ['coast', 'canyon', 'lava', 'snow', 'fields', 'sky', 'reef', 'cave', 'shrine'];
// What an obstacle throws into the air when it lands and on the beat: its colour, how it falls (less than 0 rises), and how fast it leaves.
const PUFF: Record<Kind, { tint: number[]; fall: number; fast: number }> = {
  city: { tint: [0.2, 0.19, 0.18], fall: 0.25, fast: 1.6 },
  tunnel: { tint: [0.22, 0.2, 0.17], fall: 0.25, fast: 1.6 },
  coast: { tint: [0.36, 0.28, 0.19], fall: 0.8, fast: 2 },
  canyon: { tint: [0.42, 0.22, 0.11], fall: 0.35, fast: 2 },
  lava: { tint: [1.5, 0.42, 0.06], fall: -0.35, fast: 1.6 },
  snow: { tint: [0.55, 0.62, 0.72], fall: 0.45, fast: 2 },
  fields: { tint: [0.5, 0.42, 0.2], fall: 0.2, fast: 1.8 },
  sky: { tint: [0.4, 0.4, 0.42], fall: 0.15, fast: 1.6 },
  reef: { tint: [0.3, 0.5, 0.5], fall: -0.45, fast: 0.9 },
  cave: { tint: [0.4, 0.38, 0.46], fall: 0.7, fast: 2 },
  shrine: { tint: [0.6, 0.46, 0.48], fall: 0.12, fast: 1.7 },
};
const GEAR = { jetpack: 'vec3(.8,.45,.14)', magnet: 'vec3(.7,.1,.08)', shield: 'vec3(.3,.5,.68)' };
function tools(): Record<Gear['kind'], Solid> {
  const tank = (x: number) => [
    part(new THREE.CapsuleGeometry(0.13, 0.42, 6, 12).translate(x, 0, 0), 0),
    part(new THREE.CylinderGeometry(0.06, 0.12, 0.16, 12).translate(x, -0.4, 0), 3),
    part(new THREE.CylinderGeometry(0.135, 0.135, 0.06, 14).translate(x, 0.1, 0), 1),
  ];
  const crest = new THREE.Shape();
  crest.moveTo(0, 0.5);
  crest.bezierCurveTo(0.2, 0.4, 0.34, 0.38, 0.42, 0.38);
  crest.bezierCurveTo(0.44, -0.05, 0.26, -0.34, 0, -0.52);
  crest.bezierCurveTo(-0.26, -0.34, -0.44, -0.05, -0.42, 0.38);
  crest.bezierCurveTo(-0.34, 0.38, -0.2, 0.4, 0, 0.5);
  const plate = (k: number, deep: number, n: number) =>
    part(
      new THREE.ExtrudeGeometry(crest, {
        depth: deep,
        bevelSize: 0.02,
        bevelThickness: 0.02,
        bevelSegments: 2,
      })
        .translate(0, 0, -deep / 2)
        .scale(k, k, 1),
      n,
    );
  return {
    jetpack: mergeGeometries([...tank(-0.17), ...tank(0.17), box(0.2, 0.3, 0.12, 0, 0, 0, 3)])!,
    shield: mergeGeometries([plate(1, 0.1, 0), plate(0.72, 0.16, 1)])!,
    magnet: mergeGeometries([
      part(new THREE.TorusGeometry(0.28, 0.1, 10, 24, Math.PI), 0),
      ...[-0.28, 0.28].flatMap((x) => [
        rod(0.1, 0.24, -0.12, 0, x, 0, false),
        rod(0.105, 0.16, -0.3, 1, x, 0, false),
      ]),
    ])!,
  };
}
const PAINT = [
  [0.46, 0.45, 0.42],
  [0.11, 0.2, 0.17],
  [0.12, 0.19, 0.3],
  [0.33, 0.13, 0.08],
]; // trucks
const WARN = { low: 'vec3(.95,.55,.12)', high: 'vec3(.95,.72,.42)', full: 'vec3(.72,.1,.06)' }; // jump, slide, get out of the lane

const SPECKS = 1100;
export class RunView {
  private body: Body;
  private figure = new THREE.Group();
  private notes: THREE.InstancedMesh;
  private walls: { mesh: THREE.InstancedMesh; at: number }[] = [];
  private pose = { steps: 0, air: 0, roll: 0, low: 0, hurt: 0, dance: 0 };
  private tilt = 0;

  constructor(
    scene: THREE.Scene,
    private place: Way,
    private track: Track,
    art: Shore,
    still: boolean,
    gltf: Awaited<ReturnType<typeof loadBody>>,
  ) {
    const { centre, ground } = place,
      lean = (s: number) => -Math.atan((centre(s + 1) - centre(s - 1)) / 2),
      m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      UP = new THREE.Vector3(0, 1, 0),
      one = new THREE.Vector3(1, 1, 1);
    const spot = (t: number, x: number, y: number) => {
      const s = along(t),
        at = centre(s) + x * LANE;
      return m.compose(new THREE.Vector3(at, ground(at, s) + y, -s), q.setFromAxisAngle(UP, lean(s)), one);
    };
    const stamp = (g: Solid, count: number) =>
      g.setAttribute(
        'gone',
        new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count)).fill(-1), 1),
      ); // when it was collected or run into
    const add = (g: Solid, mat: THREE.Material, count: number) => {
      stamp(g, count);
      const o = new THREE.InstancedMesh(g, mat, Math.max(1, count));
      o.count = count;
      o.frustumCulled = false;
      scene.add(o);
      return o;
    };

    // Obstacles arrive with the music: a little over two seconds ahead of you, each one lands or stands up on a beat.
    const beats = track.beats,
      arrive = (t: number) => {
        const i = beats.indexOf(t),
          k = Math.ceil(2.2 / ((beats[i] - beats[Math.max(0, i - 4)]) / Math.min(4, i || 1) || 0.5));
        return still || i < k ? -1e6 : along(beats[i - k]);
      };
    for (const town of [true, false]) {
      const kinds = shapes(town);
      for (const kind of ['low', 'high', 'full'] as const) {
        const mine = track.blocks
          .map((b, i) => ({ ...b, i, of: STUFF[place.kindAt(along(b.t))] }))
          .filter((b) => b.kind === kind && !b.of === town);
        if (!mine.length) continue;
        const g = kinds[kind],
          give = (name: string, size: number, list: number[]) =>
            g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list), size));
        give(
          'up',
          1,
          mine.map((b) => arrive(b.t)),
        );
        give(
          'hue',
          3,
          mine.flatMap((b) => b.of ?? PAINT[b.i % PAINT.length]),
        );
        give(
          'where',
          1,
          mine.map((b) => WHERE.indexOf(place.kindAt(along(b.t)))),
        );
        give(
          'away',
          1,
          mine.map((b) => b.lane || (b.i % 2 ? 1 : -1)),
        );
        const mesh = add(
          g,
          lit(
            `
              attribute float part, gone, up, away, where;
              attribute vec3 hue, chunk;
              varying vec3 vW, vN, vL, vHue;
              varying float vP, vG, vB, vK;
              vec3 turn(vec3 p, float a, float b){
                p.yz=mat2(cos(a), sin(a), -sin(a), cos(a))*p.yz;
                p.xy=mat2(cos(b), sin(b), -sin(b), cos(b))*p.xy;
                return p;
              }
              void main(){
                float q=gone<0.?0.:uTime-gone, far=uPlay-up, k=clamp(far/8.+1., 0., 1.);
                vG=clamp((q-1.5)*2., 0., 1.);
                vP=part;
                vL=position;
                vHue=hue;
                vK=where;
                vec3 p=position, n=normal, o=vec3(0.);
                float bass=uKick*1.3, seat=instanceMatrix[3].z;
                ${
                  kind === 'high'
                    ? `float hang=${town ? 'step(abs(p.x),1.26)' : 'step(.5,part)*step(1.55,p.y)'},a=(.10*sin(uTime*2.3+seat)+.2*bass*sin(seat*3.+p.x*2.))*hang;p.yz=vec2(2.35,0.)+mat2(cos(a),sin(a),-sin(a),cos(a))*(p.yz-vec2(2.35,0.));` // hung from its beam, so it swings
                    : town && kind === 'full'
                      ? 'if(p.y>.75){p.y+=.09*bass;p.x+=(p.y-.75)*.035*bass*sin(seat);}' // a truck bounces on its wheels
                      : 'p.y*=1.+.09*bass;p.xz*=1.-.03*bass;p.x+=.045*uSnare*sin(uTime*55.+seat)*smoothstep(0.,1.,p.y);'
                } if(far<60.){
                  ${kind === 'full' ? 'o.y=26.*(1.-k*k);' : 'p.y*=k*k;'}p.y*=1.+(far>0.?-.34*exp(-far*.32)*cos(far*.95):0.);
                  if(k<=0.)p*=0.;
                }
                // Hit: every piece is thrown on its own, falls, bounces twice and slides to a stop.
                if(q>0.){
                  vec3 mid=${town && kind === 'full' ? 'vec3(0.,1.2,-1.5)' : 'chunk'};
                  float h=hash(mid.xz+mid.y*3.7+seat), h2=hash(mid.yx+seat*.7), lift=${town && kind === 'full' ? '5.5' : '3.+5.*h'}, G=26., low=.18, t1=(lift+sqrt(lift*lift+2.*G*max(0., mid.y-low)))/G, v2=(G*t1-lift)*.42, t2=2.*v2/G, v3=v2*.4, t3=2.*v3/G, end=t1+t2+t3;
                  float y=q<t1?mid.y+lift*q-.5*G*q*q:q<t1+t2?low+v2*(q-t1)-.5*G*(q-t1)*(q-t1):q<end?low+v3*(q-t1-t2)-.5*G*(q-t1-t2)*(q-t1-t2):low;
                  float run=min(q, t1)+(1.-exp(-max(0., q-t1)*2.2))/2.2, spin=min(q, end)*(q<t1?1.:mix(1., .8, min(1., (q-t1)/max(.01, end-t1))))*${town && kind === 'full' ? '2.2' : '(6.+8.*h2)'};
                  p=turn(p-mid, -spin, spin*away*.6*(h-.3))+mid;
                  n=turn(n, -spin, spin*away*.6*(h-.3));
                  o+=vec3((away*(1.5+3.5*h2)+mid.x*2.2)*run, y-mid.y, -(uPace*.95+2.+7.*h)*run);
                }
                vec4 w=instanceMatrix*vec4(p, 1.);
                w.xyz+=o;
                vW=w.xyz;
                vN=normalize(mat3(instanceMatrix)*n);
                gl_Position=projectionMatrix*viewMatrix*w;
                vB=q>0.?0.:1.-smoothstep(.3, .8, gl_Position.w);
              }
            `,
            WATER +
              ROCK +
              `
                varying vec3 vW, vN, vL, vHue;
                varying float vP, vG, vB, vK;
                void main(){
                  float out_=max(vG, vB);
                  if(out_>=1.||hash(floor(gl_FragCoord.xy*.5))<out_)discard;
                  vec3 warn=${WARN[kind]}, n=normalize(vN), v=normalize(vW-cameraPosition);
                  float near=exp(-max(0., -vW.z-uPlay)*.03), beat=uKick;
                  vec3 base=${town ? (kind === 'full' ? 'vHue*(abs(n.x)>.7?.8+.3*smoothstep(-.4,.4,sin(vL.z*26.)):1.)*(1.-.45*smoothstep(1.3,.4,vL.y+.5*soft(vL.xz*5.+vL.y*3.)))' : 'vec3(.07,.075,.085)') : kind === 'full' ? 'vHue*(.4+.7*soft(vL.xy*2.3+vL.z*vec2(1.7,-1.3))+.5*soft(vL.zy*7.+vL.x*vec2(5.,3.)))' : `mix(vHue,vec3(.27,.17,.095),.72)*(.45+.6*soft(${kind === 'high' ? 'abs(vL.x)>1.1&&vL.y<2.2?vec2((vL.x+vL.z)*17.,vL.y*1.6):' : ''}vec2((vL.y+vL.z)*17.,vL.x*1.6))+.45*soft(vL.xy*23.+vL.z*19.))`};
                  ${!town && kind === 'low' ? 'if(vP<.5&&abs(n.x)>.85)base=vec3(.46,.33,.2)*(.75+.25*sin(length(vL.yz-vec2(.42,0.))*75.));' : ''} if(vP>1.5&&vP<2.5)base=mix(vec3(.62, .6, .56), warn*.75, step(.5, fract((vL.x+vL.y)*1.9)));
                  if(vP>2.5)base=vec3(.012);
                  ${town ? '' : kind === 'full' ? 'vec3 m;if(vP<.5){base=vHue*(.35+2.6*dot(vec3(.4),stone(vL*4.5,n,m)));n=m;}' : ''} ${
                    town
                      ? ''
                      : `vec3 extra=vec3(0.);if(vP<.5){float top=smoothstep(.35,.7,n.y+.35*(soft(vL.xz*4.+vL.y*2.)-.5));   // what the place has left on it
           if(vK>2.5&&vK<3.5)base=mix(base,vec3(.78,.84,.95),top);else if(vK>3.5&&vK<5.5||vK>7.5)base=mix(base,vec3(.10,.15,.045)*(.6+.8*soft(vL.xz*9.)),top*.85);else if(vK<.5||vK>.5&&vK<1.5)base=mix(base,vK<.5?vec3(.5,.4,.28):vec3(.62,.33,.17),top*.6);
           else if(vK>1.5&&vK<2.5)extra=vec3(1.7,.27,.02)*net(vL.xy*1.7+vL.z*vec2(.9,1.3))*${kind === 'full' ? '1.' : '.4'}*(.25+.6*beat+.3*uLevel.x);else if(vK>5.5&&vK<6.5)extra=base*cSun*net(vW.xz*.6+vW.y*.4+uTime*.12)*.9*max(n.y+.3,0.);else if(vK>6.5&&vK<7.5)extra=vec3(.5,.47,.6)*step(.93,hash(floor(vL.xy*11.+vL.z*7.)))*(.15+.5*uHigh);}`
                  } vec3 c=base*(haze(vec3(n.x, abs(n.y)+.2, n.z))*1.5+cLamp*.16*(.5+.5*n.y)+cSun*.45*max(dot(n, uSunDir), 0.)+orb(vW)*1.2+.035);
                  c+=haze(reflect(v, n))*pow(1.-abs(dot(v, n)), 4.)*.6;
                  if(vP>.5&&vP<1.5)c=warn*(haze(vec3(0., .3, -1.))*1.2+cSun*.35*max(n.y, .3)+.16+${kind === 'high' ? '.08' : '.05'}+.12*beat+.12*near)${town ? '*(.55+.75*step(.5,fract(uTime*1.6+step(0.,vL.x)*.5)))' : ''}; // warning lamps blink left and right
                  ${town && kind === 'high' ? 'if(vP<.5&&abs(vL.x)<1.2){float u=(fract(vL.x/.6)-.5)*.6;c+=vec3(1.1,.62,.2)*smoothstep(.055,.035,abs(vL.y-1.84-abs(u)*.8))*step(abs(u),.21)*(.55+.45*beat);}' : ''} ${!town && kind === 'high' ? 'if(vP>.5&&vP<1.5&&vL.y>1.56){float face=abs(dot(v,n));c=mix(vec3(.62,.13,.03),vec3(1.25,.72,.32),face*face)*(.66+.34*abs(sin(vL.y*52.)))*(.75+.3*beat+.15*near);}' : ''} ${town ? '' : 'c+=extra;'}gl_FragColor=vec4(mist(c, vW), 1.);
                }
              `,
            { rock: { value: art.rock }, bumps: { value: art.bumps } },
          ),
          mine.length,
        );
        mine.forEach((b, k) => {
          mesh.setMatrixAt(k, spot(b.t, b.lane, 0));
          const s = along(b.t),
            x = centre(s) + b.lane * LANE;
          this.stand.push({
            s,
            up: arrive(b.t),
            at: [x, 0, -s - (kind === 'full' ? (town ? 1.6 : 1) : 0)],
            wide: kind === 'full' ? 1.5 : kind === 'low' ? 1.05 : 0.7,
            tall: kind === 'full' ? 2.2 : kind === 'low' ? 0.8 : -1,
          });
          if (!still)
            this.puffs.push({
              s,
              up: arrive(b.t),
              at: [x, ground(x, s), -s - (kind === 'full' ? 1 : 0)],
              heavy: kind === 'full',
              ...PUFF[place.kindAt(s)],
            });
          this.walls[b.i] = { mesh, at: k };
        });
      }
    }
    this.stand.sort((a, b) => a.s - b.s);
    this.puffs.sort((a, b) => a.up - b.up);
    while (this.puffs[this.landing]?.up <= 0) this.landing++;
    this.notes = add(
      new THREE.PlaneGeometry(1, 1),
      lit(
        `
          attribute float gone;
          varying vec2 vU;
          varying float vG, vD, vX;
          varying vec3 vC;
          void main(){
            vU=uv*2.-1.;
            vG=gone<0.?0.:clamp((uTime-gone)*4.5, 0., 1.);
            vec4 c=instanceMatrix*vec4(0., 0., 0., 1.);
            if(gone>0.)c.xyz=mix(c.xyz, uOrb, 1.-pow(1.-vG, 3.));
            vX=hash(vec2(floor(-c.z*.02), 3.));
            c.y+=.07*sin(uTime*3.+c.z)+vG*.4;
            vC=c.xyz;
            vec4 m=viewMatrix*c;
            vD=-m.z;
            m.xy+=position.xy*(gone<-1.5?0.:.95-vG*.6+.1*uBeat);
            gl_Position=projectionMatrix*m;
          }
        `,
        `
          varying vec2 vU;
          varying float vG, vD, vX;
          varying vec3 vC;
          void main(){
            float r=length(vU)/(.40+.05*uBeat);
            if(r>1.||vG>=1.||vD<3.2)discard;
            float z=sqrt(max(0., 1.-r*r));
            vec3 R=vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y=vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), n=normalize(R*vU.x/.42+Y*vU.y/.42+normalize(cameraPosition-vC)*z), v=normalize(vC-cameraPosition);
            gl_FragColor=vec4(mist(vec3(1., .66, .24)*(haze(vec3(n.x, abs(n.y)+.1, n.z))*.9+cSun*.4*max(dot(n, uSunDir), 0.)+.30+.22*n.y+.1*uKick)+vec3(1., .9, .7)*pow(max(n.y*.8+z*.5, 0.), 14.)*.5, vC), 1.);
          }
        `,
        {},
        {},
      ),
      track.notes.length,
    );
    const there = this.notes.geometry.getAttribute('gone');
    track.notes.forEach((n, i) => {
      this.notes.setMatrixAt(i, spot(n.t, n.x, n.y));
      if (n.of !== undefined) there.setX(i, -2);
    }); // -2: not there yet

    // Equipment floats and turns over the way, in a pool of its own light.
    const kinds = tools(),
      paint = (kind: Gear['kind'], worn = false) =>
        lit(
          `
            attribute float part;
            ${worn ? '' : 'attribute float gone;'}varying vec3 vW, vN;
            varying float vP, vG;
            void main(){
              vP=part;
              vec3 p=position, n=normal;
              vG=0.;
              ${worn ? 'vec4 w=modelMatrix*vec4(p,1.);vN=normalize(mat3(modelMatrix)*n);' : 'vG=gone<0.?0.:clamp((uTime-gone)*4.,0.,1.);float a=uTime*2.2,cs=cos(a),sn=sin(a);p.xz=mat2(cs,sn,-sn,cs)*p.xz;n.xz=mat2(cs,sn,-sn,cs)*n.xz;vec4 w=instanceMatrix*vec4(p*(1.7+.2*uBeat)*(1.-vG),1.);w.y+=.12*sin(uTime*2.5);w.xyz=mix(w.xyz,uOrb,vG);vN=normalize(mat3(instanceMatrix)*n);'}vW=w.xyz;
              gl_Position=projectionMatrix*viewMatrix*w;
            }
          `,
          `
            varying vec3 vW, vN;
            varying float vP, vG;
            void main(){
              vec3 tone=${GEAR[kind]}, n=normalize(vN), v=normalize(vW-cameraPosition), a=vP<.5?tone*.8:vP<1.5?vec3(.9):vec3(.05);
              vec3 c=a*(haze(vec3(n.x, abs(n.y)+.1, n.z))*1.5+cSun*.45*max(dot(n, uSunDir), 0.)+.3+.25*n.y)+haze(reflect(v, n))*pow(1.-abs(dot(v, n)), 4.)*.5;
              gl_FragColor=vec4(mist(c, vW), 1.);
            }
          `,
        );
    const halo = new THREE.PlaneGeometry(1, 1);
    for (const kind of ['jetpack', 'magnet', 'shield'] as const) {
      const mine = track.gear.map((x, i) => ({ ...x, i })).filter((x) => x.kind === kind);
      if (!mine.length) continue;
      const at = mine.map((x) => spot(x.t, x.lane, 1.25).clone());
      const mesh = add(kinds[kind].clone(), paint(kind), mine.length),
        light = add(
          halo.clone(),
          lit(
            `
              attribute float gone;
              varying vec2 vU;
              varying float vD;
              void main(){
                vU=uv*2.-1.;
                vec4 m=viewMatrix*instanceMatrix*vec4(0., 0., 0., 1.);
                vD=-m.z;
                m.xy+=position.xy*(gone<0.?4.6+uBeat:0.);
                gl_Position=projectionMatrix*m;
              }
            `,
            `
              varying vec2 vU;
              varying float vD;
              void main(){
                float r=length(vU);
                gl_FragColor=vec4(${GEAR[kind]}*pow(max(0., 1.-r), 2.5)*.2*exp(-vD*uFog), 1.);
              }
            `,
            {},
            GLOW,
          ),
          mine.length,
        );
      mine.forEach((x, k) => {
        mesh.setMatrixAt(k, at[k]);
        light.setMatrixAt(k, at[k]);
        this.lying[x.i] = [
          { mesh, at: k },
          { mesh: light, at: k },
        ];
      });
    }
    // What it looks like when you wear it.
    const wear = (g: Solid, m: THREE.Material) => {
        const o = new THREE.Mesh(g, m);
        o.frustumCulled = false;
        o.visible = false;
        this.figure.add(o);
        return o;
      },
      aura = (frag: string) =>
        lit(
          `
            varying vec3 vW, vN, vL;
            void main(){
              vL=position;
              vec4 w=modelMatrix*vec4(position, 1.);
              vW=w.xyz;
              vN=normalize(mat3(modelMatrix)*normal);
              gl_Position=projectionMatrix*viewMatrix*w;
            }
          `,
          `
            varying vec3 vW, vN, vL;
            void main(){
              vec3 v=normalize(vW-cameraPosition), n=normalize(vN);
              ${frag}
            }
          `,
          {},
          { ...GLOW, side: THREE.DoubleSide },
        );
    const flame = mergeGeometries(
      [-0.17, 0.17].map((x) =>
        new THREE.ConeGeometry(0.13, 1.3, 12, 1, true).rotateX(Math.PI).translate(x, 0.1, 0.27),
      ),
    )!;
    this.worn = {
      jetpack: [
        wear(kinds.jetpack.clone().translate(0, 1.22, 0.25), paint('jetpack', true)),
        wear(
          flame,
          aura(
            `
              float k=(.75-vL.y)/1.3;
              gl_FragColor=vec4(mix(vec3(2.4, 1.7, .8), vec3(1.6, .3, .04), k)*(1.-k)*(1.1+.5*sin(uTime*70.)+uBeat), 1.);
            `,
          ),
        ),
      ],
      shield: [
        wear(
          new THREE.SphereGeometry(1.12, 32, 20).translate(0, 0.95, 0),
          aura(
            `
              vec2 g=vec2(atan(vL.x, vL.z)*3.8, (vL.y-.95)*4.4), f=abs(fract(g+vec2(.5*step(1., mod(g.y, 2.)), 0.))-.5);
              float e=pow(1.-abs(dot(v, n)), 2.4);
              gl_FragColor=vec4(${GEAR.shield}*(e*(.3+.12*uBeat)+smoothstep(.44, .5, max(f.x, f.y))*(.02+.08*e)), 1.);
            `,
          ),
        ),
      ],
      magnet: [
        wear(
          new THREE.CircleGeometry(2.6, 48).rotateX(-Math.PI / 2).translate(0, 0.12, 0),
          aura(
            `
              float r=length(vL.xz)/2.6;
              gl_FragColor=vec4(${GEAR.magnet}*pow(.5+.5*sin((r*3.+uTime*1.6)*6.283), 6.)*(1.-r)*smoothstep(.05, .25, r)*(.22+.15*uBeat), 1.);
            `,
          ),
        ),
      ],
    };
    // Dust and sparks: each speck is thrown once and falls by itself.
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [
      ['position', 3],
      ['fling', 3],
      ['tint', 3],
      ['born', 1],
      ['fall', 1],
    ] as const)
      g.setAttribute(
        name,
        new THREE.BufferAttribute(new Float32Array(SPECKS * size).fill(name === 'born' ? -99 : 0), size),
      );
    this.specks = new THREE.Points(
      g,
      lit(
        `
          attribute vec3 fling, tint;
          attribute float born, fall;
          varying vec3 vT;
          varying float vA;
          void main(){
            float q=uTime-born;
            vA=clamp(1.-q*(fall<0.?.75:1.3), 0., 1.);
            vT=tint;
            vec3 p=position+fling*(1.-exp(-q*3.))/3.;
            p.x+=fall<.3?sin(q*5.+fling.x*9.)*.15*q:0.;
            p.y=max(min(position.y, position.y-.05), p.y-5.*fall*q*q);
            vec4 m=viewMatrix*vec4(p, 1.);
            gl_Position=projectionMatrix*m;
            gl_PointSize=vA<=0.?0.:clamp((tint.x>1.?.06:.16+.55*q)*uPx/max(.5, -m.z), 1., 90.);
          }
        `,
        `
          varying vec3 vT;
          varying float vA;
          void main(){
            float r=length(gl_PointCoord-.5)*2.;
            vec3 c=vT.x>1.?vT:vT*(haze(vec3(0., .4, -1.))*1.5+cSun*.45+cLamp*.25+.06);
            gl_FragColor=vec4(c, pow(max(0., 1.-r), 1.4)*vA*(vT.x>1.?1.:.5));
          }
        `,
        {},
        { transparent: true, depthWrite: false },
      ),
    );
    this.specks.frustumCulled = false;
    this.specks.layers.set(1);
    scene.add(this.specks);

    // Sports clothes: dark, with the joints and a stripe in the song's colour.
    const own = {
      hurt: { value: 0 },
      tint: {
        value:
          options.runner === 'song'
            ? C.cLow.value.clone().lerp(C.cMid.value, 0.7)
            : new THREE.Color(options.runner).convertSRGBToLinear(),
      },
    };
    const cloth = (joints: boolean) =>
      lit(
        `
          varying vec3 vW, vN, vL;
          #include <skinning_pars_vertex>
          void main(){
            vec3 transformed=position, objectNormal=normal;
            vL=position;
          #include <skinbase_vertex>
          #include <skinnormal_vertex>
          #include <skinning_vertex>
            vec4 w=modelMatrix*vec4(transformed, 1.);
            vW=w.xyz;
            vN=normalize(mat3(modelMatrix)*objectNormal);
            gl_Position=projectionMatrix*viewMatrix*w;
          }
        `,
        `
          uniform float hurt;
          uniform vec3 tint;
          varying vec3 vW, vN, vL;
          void main(){
            vec3 v=normalize(vW-cameraPosition), n=normalize(vN);
            float rim=pow(1.-abs(dot(v, n)), 2.5);
            float stripe=smoothstep(.034, .026, abs(abs(vL.x)-.05))*step(vL.z, 0.)*smoothstep(1.02, 1.06, vL.y)*smoothstep(1.5, 1.46, vL.y), sole=smoothstep(.045, .03, vL.y), visor=smoothstep(.02, .05, vL.z)*smoothstep(1.62, 1.64, vL.y)*smoothstep(1.705, 1.685, vL.y);
            vec3 dye=mix(tint, vec3(.8, .08, .05), hurt*(.6+.4*sin(uTime*50.))), cloth=${joints ? 'dye' : 'mix(mix(vec3(.12,.125,.14),dye,stripe),vec3(.8),sole)'}*(.88+.12*sin(vL.y*420.)*sin(vL.x*420.));
            vec3 c=cloth*(haze(vec3(n.x, abs(n.y)*.6+.2, n.z))*1.5+cLamp*.24*(.5+.5*n.y)+cSun*.5*max(0., dot(n, uSunDir))+.11+.1*max(0., n.y))+haze(reflect(v, n))*(.02+.2*rim)*(1.+3.*visor);
            gl_FragColor=vec4(mist(c, vW), 1.);
          }
        `,
        own,
      );
    this.hurt = own.hurt;
    this.body = new Body(gltf);
    this.body.parts.forEach((m) => {
      m.material = cloth(m.name.endsWith('_2'));
    });
    this.body.root.rotation.y = Math.PI;
    this.figure.add(this.body.root);
    scene.add(this.figure);
  }
  private hurt: THREE.IUniform;

  private leave(mesh: THREE.InstancedMesh, i: number) {
    const g = mesh.geometry.getAttribute('gone') as THREE.InstancedBufferAttribute;
    g.setX(i, U.uTime.value);
    g.needsUpdate = true;
  }
  took(i: number) {
    this.leave(this.notes, i);
  }
  struck(i: number, hurt = true) {
    const w = this.walls[i];
    this.leave(w.mesh, w.at);
    if (hurt) {
      this.pose.hurt = 1;
      this.push = -11;
    }
    const f = this.figure.position,
      puff = PUFF[this.place.kindAt(-f.z)];
    this.burst([f.x, f.y + 0.9, f.z], 46, 7, 1, puff.tint, Math.max(0.5, puff.fall), U.uPace.value * 0.8);
  }
  picked(i: number) {
    this.lying[i].forEach((w) => this.leave(w.mesh, w.at));
    const f = this.figure.position;
    this.burst([f.x, f.y + 0.9, f.z], 30, 5, 1, [0.6, 0.5, 0.32], 1, U.uPace.value * 0.8);
    const there = this.notes.geometry.getAttribute('gone');
    this.track.notes.forEach((n, k) => {
      if (n.of === i) there.setX(k, -1);
    });
    there.needsUpdate = true;
  }
  landed(hard: number) {
    this.squash = Math.max(this.squash, hard);
    const f = this.figure.position,
      puff = PUFF[this.place.kindAt(-f.z)];
    this.burst(
      [f.x, f.y + 0.08, f.z],
      Math.round(10 + 18 * hard),
      3.4,
      0.35,
      puff.tint,
      Math.max(0.3, puff.fall),
      U.uPace.value * 0.8,
    );
  }
  private burst(
    from: number[],
    count: number,
    speed: number,
    up: number,
    tint: number[],
    fall: number,
    along_ = 0,
  ) {
    const g = this.specks.geometry,
      set = (name: string, i: number, v: number[]) => {
        const a = g.getAttribute(name) as THREE.BufferAttribute;
        a.array.set(v, i * a.itemSize);
        a.needsUpdate = true;
      };
    for (let k = 0; k < count; k++) {
      const i = (this.next = (this.next + 1) % SPECKS),
        a = i * 2.4,
        f = speed * (0.4 + 0.6 * ((i * 0.618) % 1));
      set('position', i, from);
      set('fling', i, [Math.cos(a) * f, up * f * (0.4 + ((i * 0.37) % 1)), Math.sin(a) * f - along_]);
      set('tint', i, tint);
      set('born', i, [U.uTime.value]);
      set('fall', i, [fall]);
    }
  }
  // Dust as each obstacle lands, and a little more from the near ones on every beat.
  private stir(s: number) {
    for (let p; (p = this.puffs[this.landing]) && p.up <= U.uPlay.value; this.landing++) {
      this.burst(
        [p.at[0], p.at[1] + 0.1, p.at[2]],
        p.heavy ? 26 : 12,
        p.fast * (p.heavy ? 2.6 : 1.7),
        0.5,
        p.tint,
        p.fall,
      );
      if (p.heavy && p.s - s < 60) this.thud = 0.22;
    }
    if (U.uBeat.value > this.beat + 0.3)
      for (const p of this.puffs)
        if (p.s > s + 5 && p.s < s + 44 && p.up < U.uPlay.value) {
          const k = (this.next * 0.618) % 1;
          this.burst(
            [p.at[0] + (k - 0.5) * 1.6, p.at[1] + 0.3 + k * (p.heavy ? 1.4 : 0.7), p.at[2] + 0.4],
            7,
            p.fast,
            1,
            p.tint,
            p.fall,
          );
        }
    this.beat = U.uBeat.value;
    // The runner and the nearest obstacles throw shadows.
    let n = 1;
    for (const p of this.stand) {
      if (p.s < s - 7) continue;
      if (p.s > s + 75 || n > 9) break;
      if (p.up < U.uPlay.value) C.uCast.value[n++].set(p.at[0], p.at[2], p.wide, p.tall);
    }
    while (n < 10) C.uCast.value[n++].z = 0;
  }
  private stand: { s: number; up: number; at: number[]; wide: number; tall: number }[] = [];
  private foot = 0;
  thud = 0;
  private puffs: {
    s: number;
    up: number;
    at: number[];
    heavy: boolean;
    tint: number[];
    fall: number;
    fast: number;
  }[] = [];
  private landing = 0;
  private beat = 1;
  private lag = 0;
  private push = 0;
  private lying: { mesh: THREE.InstancedMesh; at: number }[][] = [];
  private worn: Record<Gear['kind'], THREE.Mesh[]>;
  private specks: THREE.Points;
  private next = 0;
  private squash = 0;

  // Two steps to the beat, or one when the song is fast. Returns the middle of the body.
  frame(run: Run, t: number, bars: number, dt: number, period: number) {
    // A hit throws you back a step, and you catch up again. Only the picture lags: the game stays on the beat.
    for (let k = 0; k < 4; k++) {
      this.push += ((-this.lag * 70 - this.push * 13) * dt) / 4;
      this.lag += (this.push * dt) / 4;
    }
    this.stir(along(t));
    const s = along(t) + this.lag,
      { centre, ground } = this.place,
      p = this.pose,
      x = centre(s) + run.x * LANE,
      y = ground(x, s) + run.y,
      go = (from: number, to: number, k: number) => from + (to - from) * (1 - Math.exp(-dt * k));
    p.air = go(p.air, run.y > 0.05 ? 1 : 0, 16);
    p.low = go(p.low, run.slide > 0 && run.y === 0 ? 1 : 0, 22);
    if (run.slide > 0) p.roll = 1 - run.slide / SLIDE;
    p.hurt = Math.max(0, p.hurt - dt * 1.7);
    this.tilt = go(this.tilt, (run.lane - run.x) * 0.3, 14);
    p.steps = bars * 4 * (period > 0.43 ? 1 : 0.5);
    this.body.pose(p);
    const fly = Math.min(1, run.y / FLY) * (run.flying ? 1 : 0);
    this.squash *= Math.exp(-dt * 11);
    this.figure.scale.set(1 + 0.1 * this.squash, 1 - 0.16 * this.squash, 1 + 0.1 * this.squash);
    for (const [kind, list] of Object.entries(this.worn)) {
      const g = run.worn.get(kind as Gear['kind']),
        ending = g && g.until - t < 1.5 && Math.sin(t * 22) < 0;
      list.forEach((o, i) => {
        o.visible = kind === 'jetpack' ? run.flying && (i === 0 || !!g) : !!g && !ending;
      });
    }
    this.figure.position.set(x, y, -s);
    this.figure.rotation.set(
      -0.3 * fly,
      -Math.atan((centre(s + 1) - centre(s - 1)) / 2) - this.tilt * 0.8,
      -this.tilt,
    );
    this.hurt.value = p.hurt;
    C.uCast.value[0].set(x, -s, 0.5 / (1 + run.y * 0.35), 1.6 / (1 + run.y * 2));
    const step = Math.floor(p.steps * 2);
    if (step !== this.foot && run.y === 0 && p.low < 0.5) {
      const puff = PUFF[this.place.kindAt(s)];
      this.burst(
        [x, y + 0.05, -s + 0.1],
        4,
        1.3,
        0.7,
        puff.tint,
        Math.max(0.2, puff.fall),
        U.uPace.value * 0.35,
      );
    }
    this.foot = step;
    return [x, y + (p.low > 0.5 ? 0.45 : 1.05), -s];
  }
}
