// The landscape behind the landing page: hills of light shaped by the loudness of a real song, flown through as it plays.
import * as THREE from 'three';
import { FIRST, type Print } from './prints';

const ROWS = 3; // the first song, and two rows that take turns holding the visitor's own songs
const LONG = 900,
  X = 420,
  Z = 380,
  DEEP = 150;
export type Tones = { bg: string; low: string; mid: string; high: string; glint: string };
const TONES: Tones = { bg: '#03110f', low: '#0fae7b', mid: '#7dffb0', high: '#f0fff4', glint: '#9a6bff' }; // aurora
// Every song gets its own colours from its speed, force and shape, so the same song always looks the same.
export function tonesOf(p: Print): Tones {
  let mix = p.bpm * 7 + p.seconds * 3 + p.energy * 100;
  for (const c of p.loud) mix = (mix * 331 + parseInt(c, 36)) % 9973;
  const a = mix / 9973,
    b = (mix * 7.31) % 1,
    hsl = (h: number, l: number, sat = 1) => `#${new THREE.Color().setHSL(h % 1, sat, l).getHexString()}`;
  const low = 0.39 + a * 0.2,
    mid = 0.3 + b * 0.2,
    sheen = 0.68 + ((a * 3 + b) % 1) * 0.26; // the colours of an aurora: green to blue hills under violet to pink light
  return {
    bg: hsl(low + 0.04, 0.05, 0.7),
    low: hsl(low, 0.4, 0.85),
    mid: hsl(mid, 0.72),
    high: hsl(mid, 0.97),
    glint: hsl(sheen, 0.7),
  };
}
export type View = { y: number; look: number; dim: number };

const vertex = `
  uniform float round, amp, curl, man, tube, wide, town, sea, block, ahead, go, time, px, beat, rise, morph, dim;
  uniform sampler2D loud;
  uniform vec3 a, b, hand, low, mid, high, glint;
  uniform vec4 waves[4];
  varying vec3 c;
  varying float o;
  float h(vec2 p){
    p=fract(p*vec2(.1031, .1030));
    p+=dot(p, p.yx+33.33);
    return fract((p.x+p.y)*p.x);
  }
  float n(vec2 p){
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(h(i), h(i+vec2(1, 0)), f.x), mix(h(i+vec2(0, 1)), h(i+vec2(1, 1)), f.x), f.y);
  }
  float level(vec3 s, float along){
    return texture2D(loud, vec2((along-s.y)/s.z, (s.x+.5)/${ROWS}.)).r;
  }
  // What the figure meets: 0 a barrier, 1 a hanging sign, 2 a truck. Dots on the faces and edges of boxes.
  vec3 onBox(vec3 size, vec3 r){
    vec3 p=r*2.-1.;
    float a=fract(r.x*17.3+r.y*9.1);
    if(a<.4)p.z=sign(p.z);
    else if(a<.7)p.x=sign(p.x);
    else p.y=sign(p.y);
    if(fract(r.z*23.7)<(block>1.5?.82:.45)){
      if(a<.35)p.xy=sign(p.xy);
      else if(a<.7)p.yz=sign(p.yz);
      else p.xz=sign(p.xz);
    }
    return p*size;
  }
  vec3 thing(vec3 r){
    float leg=step(.86, fract(r.y*31.7));
    if(block<.5)return leg>0.?vec3(sign(r.x-.5)*.75, r.z*.7, 0.):onBox(vec3(.85, .13, .05), r)+vec3(0., fract(r.x*41.)<.5?.3:.66, 0.);
    if(block<1.5)return leg>0.?vec3(sign(r.x-.5)*.95, r.z*2.2, 0.):onBox(vec3(.95, .34, .08), r)+vec3(0., 1.85, 0.);
    return onBox(vec3(.75, .95, 1.2), r)+vec3(0., 1.05, 0.);
  }
  void main(){
    float gap=${(DEEP / Z).toFixed(5)}, far=position.y*gap-fract(go/gap)*gap, along=far+go, x=position.x, f=far/${DEEP}.;
    float turn=clamp(morph*2.-f, 0., 1.), l=mix(level(a, along), level(b, along), smoothstep(0., 1., turn));
    float valley=smoothstep(3., 34., abs(x+sin(along*.03)*9.)), ridge=n(vec2(x*.09, along*.09)+90.)*.65+n(vec2(x*.24, along*.2)+90.)*.35;
    float y=(pow(l, 1.4)*valley*(4.+26.*ridge*ridge)*amp+n(vec2(x*.6, along*.5)+90.)*.7)*smoothstep(0., 1., rise*2.-f), glow=0., k=clamp(y/19., 0., 1.);
    float dark=1.;
    vec2 id=vec2(position.x*3., floor(along/gap+.5));
    if(sea>0.){
      float t=smoothstep(0., 1., sea*1.7-f*.7), wet=smoothstep(3., -3., x+4.-5.*sin(along*.045)), rock=smoothstep(.7, .86, n(vec2(x*.05, along*.045)+7.))*wet*smoothstep(10., 24., -x);
      float s=(sin(along*.35+time*1.6+sin(x*.12)*2.)*.55+sin(x*.3+along*.17-time*1.1)*.45)*wet-wet+rock*(9.+9.*ridge)+smoothstep(14., 38., x+14.*n(vec2(along*.05, 3.))-7.)*(13.+17.*ridge)+n(vec2(x*.6, along*.5)+90.)*.5;
      y=mix(y, s, t);
      float lane=(x+.19*round*far)/(1.5+far*.05);
      glow+=t*wet*(1.-rock)*exp(-lane*lane)*(.35+.65*sin(time*3.+h(id)*60.));
      k=clamp(y/19., 0., 1.);
    }
    if(town>0.){
      float t=smoothstep(0., 1., town*1.7-f*.7);
      vec2 size=vec2(10., 12.), at=vec2(x+5., along)/size, cell=floor(at), q=fract(at)-.5, e=abs(q)*2.;
      t=t*step(.001, town);
      float edge=max(e.x, e.y), high=step(.5, abs(cell.x))*(5.+25.*pow(h(cell+3.), 1.5)), tall=0.;
      high*=step(abs(cell.x), 4.);
      if(high>0.&&edge<.86){
        float r=h(id+5.);
        vec2 to=q;
        tall=high;
        dark=1.-.7*t; // most of a block's dots move out to its corners, its roof line and its windows
        if(edge>.22){
          dark=1.;
          bool flank=e.x>e.y;
          if(flank)to.x=sign(q.x)*.43;
          else to.y=sign(q.y)*.43;
          if(r<.2){
            to=sign(q)*.43;
            tall=high*h(id+9.);
          }
          else if(r<.36){
            to=clamp(to*1.6, -.43, .43);
          }
          else{
            if(flank)to.y=(floor(q.y*7.)+.5)/8.2;
            else to.x=(floor(q.x*6.)+.5)/7.;
            float story=floor(h(id)*high/1.3);
            tall=story*1.3+.5;
            float on=step(.7, h(vec2(story, floor((flank?to.y:to.x)*9.)+(flank?40.:0.))+cell*7.));
            glow+=t*.8*on;
            dark=mix(1., .12+.9*on, t);
          }
          x+=(to.x-q.x)*size.x*t;
          far+=(to.y-q.y)*size.y*t;
        }
      }
      y=mix(y, tall, t);
      k=mix(k, clamp(tall/24., 0., 1.), t);
    }
    if(morph<1.) glow+=exp(-pow((turn-.5)*7., 2.));
    float near=length(vec2(x, far)-hand.xy);
    float lift=hand.z*exp(-near*near/70.);
    y+=lift*4.5;
    glow+=lift*.8;
    for(int i=0;i<4;i++){
      float age=time-waves[i].z, d=(length(vec2(x, along)-waves[i].xy)-age*42.)/4.;
      float w=waves[i].w*exp(-d*d)*exp(-age*1.4);
      y+=w*4.;
      glow+=w;
    }
    float wrap=smoothstep(0., 1., clamp(curl*1.7-f*.7, 0., 1.)), lon=x/${DEEP}.*6.28318+time*.16, lat=(f-.5)*3.14159; // the land curls up into a planet
    vec3 out3=vec3(cos(lat)*sin(lon), sin(lat), cos(lat)*cos(lon)), spot=mix(vec3(x, y, -far), vec3(0., 14., -60.)+out3*(16.+y*.3)*round, wrap);
    float ang=x/${DEEP}.*6.28318+far*.012*sin(time*.2), in_=17.-min(y, 22.)*.42, roll=smoothstep(0., 1., clamp(tube*1.6-(1.-f)*.6, 0., 1.)); // the land rolls up around you
    spot=mix(spot, vec3(sin(ang)*in_, 9.-cos(ang)*in_, -far), roll);
    float sweep=tube*exp(-pow((fract(f+time*.22)-.5)*16., 2.));
    glow+=sweep*.9;
    float part=h(position.xy*vec2(1.7, .37)+11.);
    float sun=step(.86, part)*smoothstep(0., 1., sea*1.5-h(position.yx+5.)*.5); // the same dots draw the sun over the coast
    if(sun>0.){
      float a=6.28318*h(position.xy*vec2(5.3, 1.9)+73.), r=11.*sqrt(h(position.xy*vec2(3.1, .71)+29.));
      spot=mix(spot, vec3(-23.*round+cos(a)*r, 15.+sin(a)*r, -124.), sun);
    }
    float prop=step(.77, part)*step(part, .86)*man, seen=prop*smoothstep(5., 3.4, abs(ahead));
    if(prop>.01){
      vec3 r=thing(vec3(h(position.xy*vec2(3.1, .71)+29.), h(position.xy*vec2(.9, 2.3)+51.), h(position.xy*vec2(5.3, 1.9)+73.)));
      r.z+=ahead;
      float yaw=2.05+.12*sin(time*.3);
      spot=mix(spot, vec3((r.x*cos(yaw)+r.z*sin(yaw))*11.*round+(wide>1.1?13.:0.), r.y*11.*round+(wide>1.1?1.5:3.), (-r.x*sin(yaw)+r.z*cos(yaw))*11.*round-50.), step(.5, prop));
    }
    vec4 q=viewMatrix*vec4(spot, 1.);
    gl_Position=projectionMatrix*q;
    gl_PointSize=px*(1.+min(glow, 1.)*.8)*clamp(95./-q.z, 1.2, 7.)*(1.+wrap*.35)*mix(1., .72, step(.5, prop))*(1.+step(.5, prop)*step(1.5, block)*.7);
    c=mix(mix(low, mid, smoothstep(.05, .5, k)), high, smoothstep(.45, .95, k));
    float sheen=n(vec2(x*.035+time*.09, along*.03-time*.05)+40.);
    c=mix(c, glint, smoothstep(.52, .8, sheen)*.8);
    c+=min(glow, 1.)*high*.6;
    o=smoothstep(${DEEP}., 70., far)*smoothstep(0., 8., far)*dim*dark*mix(1., smoothstep(4., 34., far+18.*step(abs(x), 5.)), town);
    o=mix(o, (.12+.88*smoothstep(-.25, .5, out3.z))*(.15+.85*cos(lat)), wrap);
    o=mix(o, .85, sun);
    c=mix(c, mix(high, glint, .25), sun*.8);
    if(prop>.5){
      o=seen*.95;
      c=block<.5?mix(high, mid, .3):block<1.5?glint*1.15:mix(glint, high, .3)*1.3;
    }
  }
`;
const fragment = `
  varying vec3 c;
  varying float o;
  void main(){
    gl_FragColor=vec4(c, smoothstep(.5, .15, length(gl_PointCoord-.5))*o*.8);
  }
`;

export function field(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400),
    bg = new THREE.Color(TONES.bg);
  scene.background = bg;

  const wide = FIRST.loud.length,
    levels = new Uint8Array(wide * ROWS),
    songs: (Print | undefined)[] = [FIRST],
    colours: (Tones | undefined)[] = [];
  const lay = (p: Print, r: number) => {
    for (let i = 0; i < wide; i++) levels[r * wide + i] = (parseInt(p.loud[i], 36) / 35) * 255;
  };
  lay(FIRST, 0);
  const loud = new THREE.DataTexture(levels, wide, ROWS, THREE.RedFormat);
  loud.wrapS = THREE.RepeatWrapping;
  loud.magFilter = loud.minFilter = THREE.LinearFilter;
  loud.needsUpdate = true;

  const dots = new Float32Array(X * Z * 3);
  let at = 0; // every other dot first, so a slow computer can draw just the first half
  for (const half of [0, 1])
    for (let j = 0; j < Z; j++)
      for (let i = 0; i < X; i++)
        if ((i + j) % 2 === half) {
          dots[at++] = (i / (X - 1) - 0.5) * DEEP;
          dots[at++] = j;
          at++;
        }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(dots, 3));
  const tone = (k: keyof Tones) => ({ value: new THREE.Color(TONES[k]) });
  const u = {
    amp: { value: 1 },
    curl: { value: 0 },
    man: { value: 0 },
    tube: { value: 0 },
    town: { value: 0 },
    sea: { value: 0 },
    block: { value: 0 },
    ahead: { value: 9 },
    wide: { value: 1 },
    round: { value: 1 },
    go: { value: 0 },
    time: { value: 0 },
    px: { value: 1 },
    beat: { value: 0 },
    rise: { value: 0 },
    morph: { value: 1 },
    dim: { value: 1 },
    loud: { value: loud },
    a: { value: new THREE.Vector3() },
    b: { value: new THREE.Vector3() },
    hand: { value: new THREE.Vector3(0, 40, 0) },
    low: tone('low'),
    mid: tone('mid'),
    high: tone('high'),
    glint: tone('glint'),
    waves: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -99, 0)) },
  };
  const points = new THREE.Points(
    shape,
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    }),
  );
  points.frustumCulled = false;
  scene.add(points);

  let sharp = Math.min(devicePixelRatio, innerWidth < 900 ? 2.4 : 1.5), // a phone has few points and many dots
    tones = TONES,
    shown = 0,
    wave = 0,
    slow = 0,
    seen = 0;
  const fit = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(sharp);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    u.px.value = (h / 860) * sharp;
    u.round.value = Math.min(1, (w / h) * 0.95);
    u.wide.value = w / h;
  };
  new ResizeObserver(fit).observe(canvas);
  fit();
  // Each song starts at its biggest moment, so its shape is on screen at once.
  const song = (row: number) =>
    new THREE.Vector3(row, u.go.value + 60 - LONG * (songs[row]?.moment ?? 0), LONG);
  u.a.value = song(0);
  u.b.value = song(0);

  const ray = new THREE.Raycaster(),
    ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -3),
    hit = new THREE.Vector3(),
    eye: View = { y: 9.5, look: 8.5, dim: 1 },
    goal = new THREE.Color();
  const touch = (x: number, y: number) => {
    ray.setFromCamera(new THREE.Vector2(x, y), camera);
    return ray.ray.intersectPlane(ground, hit) && -hit.z < 120 ? hit : null;
  };
  return {
    u,
    bg,
    scene,
    speed: () => Math.max(3.5, Math.min(8, LONG / (songs[shown]?.seconds ?? 180))),
    // Takes in any song and returns its row.
    add(p: Print) {
      const row = shown === 1 ? 2 : 1;
      songs[row] = p;
      colours[row] = tonesOf(p);
      lay(p, row);
      loud.needsUpdate = true;
      return row;
    },
    // True once the landscape is on its way to that song. A change already under way finishes first.
    show(row: number) {
      if (row === shown) return true;
      if (u.morph.value < 1) return false;
      u.a.value = u.b.value;
      u.b.value = song(row);
      u.morph.value = 0;
      shown = row;
      tones = colours[row] ?? TONES;
      return true;
    },
    ripple(x: number, y: number, force = 1) {
      const p = touch(x, y);
      u.waves.value[wave++ % 4].set(p ? p.x : 0, u.go.value + (p ? -p.z : 30), u.time.value, force);
    },
    draw(dt: number, view: View, mouse: { x: number; y: number; on: boolean }) {
      const k = 1 - Math.exp(-dt * 2.6),
        quick = 1 - Math.exp(-dt * 9);
      u.time.value += dt;
      u.morph.value = Math.min(1, u.morph.value + dt / 0.9);
      eye.y += (view.y - eye.y) * k;
      eye.look += (view.look - eye.look) * k;
      eye.dim += (view.dim - eye.dim) * k;
      u.dim.value = eye.dim;
      for (const c of ['low', 'mid', 'high', 'glint'] as const) u[c].value.lerp(goal.set(tones[c]), k);
      bg.lerp(goal.set(tones.bg), k);
      camera.position.set(mouse.x * 4, eye.y + mouse.y * 1.6, 4);
      camera.lookAt(mouse.x * 8, eye.look, -60);
      camera.updateMatrixWorld();
      const p = mouse.on ? touch(mouse.x, mouse.y) : null,
        hand = u.hand.value;
      if (p) {
        hand.x += (p.x - hand.x) * quick;
        hand.y += (-p.z - hand.y) * quick;
      }
      hand.z += ((p ? 1 : 0) - hand.z) * quick;
      renderer.render(scene, camera);
      if (seen < 150 && ++seen > 30 && dt > 0.024) slow++; // Known limit: judged once, in the first seconds; judge again if people report slowdowns later on
      if (seen === 150 && slow > 50) {
        seen++;
        sharp = 1;
        shape.setDrawRange(0, (X * Z) / 2);
        fit();
      }
    },
  };
}
