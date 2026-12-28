// The runner on the landing page: the same body as in the game, drawn with dots that rise off the land.
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { Body, loadBody, type Pose } from './body';
import { random } from './kit';

const DOTS = 26000;
export async function figure(scene: THREE.Scene, shared: Record<string, THREE.IUniform>) {
  const body = new Body(await loadBody()),
    rnd = random(5),
    at: number[] = [],
    out: number[] = [],
    bone: number[] = [],
    much: number[] = [],
    who: number[] = [];
  const p = new THREE.Vector3(),
    n = new THREE.Vector3(),
    v = new THREE.Vector3(),
    area = (m: THREE.SkinnedMesh) => (m.name.endsWith('_2') ? 0.24 : 0.76); // how much of the body is joints
  for (const m of body.parts) {
    const g = m.geometry,
      pos = g.getAttribute('position'),
      si = g.getAttribute('skinIndex'),
      sw = g.getAttribute('skinWeight'),
      index = g.index!,
      seek = new MeshSurfaceSampler(m).build();
    // Each dot is held by the bones of the nearest corner, found on a coarse grid of the body.
    const grid = new Map<string, number[]>(),
      key = (q: THREE.Vector3, x = 0, y = 0, z = 0) =>
        `${Math.floor(q.x / 0.05) + x},${Math.floor(q.y / 0.05) + y},${Math.floor(q.z / 0.05) + z}`;
    for (const i of new Set(index.array)) {
      v.fromBufferAttribute(pos, i);
      const k = key(v);
      (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
    }
    for (let k = 0; k < DOTS * area(m); k++) {
      seek.sample(p, n);
      let best = -1,
        far = 1e9;
      for (let x = -1; x < 2; x++)
        for (let y = -1; y < 2; y++)
          for (let z = -1; z < 2; z++)
            for (const i of grid.get(key(p, x, y, z)) ?? []) {
              const d = v.fromBufferAttribute(pos, i).distanceToSquared(p);
              if (d < far) {
                far = d;
                best = i;
              }
            }
      if (best < 0) continue;
      at.push(p.x, p.y, p.z);
      out.push(n.x, n.y, n.z);
      bone.push(si.getX(best), si.getY(best), si.getZ(best), si.getW(best));
      much.push(sw.getX(best), sw.getY(best), sw.getZ(best), sw.getW(best));
      who.push(m.name.endsWith('_2') ? 1 : 0, rnd(), rnd(), rnd());
    }
  }
  const g = new THREE.BufferGeometry(),
    put = (name: string, list: number[], size: number) =>
      g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  put('position', at, 3);
  put('out3', out, 3);
  put('bone', bone, 4);
  put('much', much, 4);
  put('who', who, 4);
  const skeleton = body.parts[0].skeleton;
  skeleton.computeBoneTexture();
  body.parts[0].bindMatrix.identity();
  const u = {
    ...shared,
    bones: { value: skeleton.boneTexture },
    spot: { value: new THREE.Matrix4() },
    here: { value: 0 },
  };
  const dots = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 out3;
        attribute vec4 bone, much, who;
        uniform sampler2D bones;
        uniform mat4 spot;
        uniform vec3 low, mid, high, glint;
        uniform float here, time, px, beat;
        varying vec3 c;
        varying float o;
        mat4 hold(float i){
          int w=textureSize(bones, 0).x, j=int(i)*4;
          return mat4(texelFetch(bones, ivec2(j%w, j/w), 0), texelFetch(bones, ivec2((j+1)%w, (j+1)/w), 0), texelFetch(bones, ivec2((j+2)%w, (j+2)/w), 0), texelFetch(bones, ivec2((j+3)%w, (j+3)/w), 0));
        }
        void main(){
          mat4 m=hold(bone.x)*much.x+hold(bone.y)*much.y+hold(bone.z)*much.z+hold(bone.w)*much.w;
          vec3 w=(spot*m*vec4(position, 1.)).xyz, n=normalize(mat3(spot)*mat3(m)*out3), v=normalize(cameraPosition-w);
          float come=smoothstep(0., 1., clamp(here*1.7-who.y*.7, 0., 1.));
          w=mix(vec3((who.z-.5)*130., 0., -12.-who.w*110.), w, come);
          w.y+=sin(come*3.14159)*8.*who.y;
          vec4 q=viewMatrix*vec4(w, 1.);
          gl_Position=projectionMatrix*q;
          float face=dot(n, v), rim=pow(1.-abs(face), 2.);
          gl_PointSize=px*clamp(95./-q.z, 1.2, 7.)*mix(.78, .8, who.x)*(1.+.3*beat*who.x);
          c=mix(mix(low, mid, .35+.65*max(0., n.y*.5+.5)), high, rim*.8);
          c=mix(c, mix(glint, mid, .15)*(.75+.35*beat), who.x);
          o=mix(.5, smoothstep(-.12, .25, face)*(.6+.5*max(rim, max(0., n.y)))*mix(1., .7, who.x), come)*smoothstep(0., .15, here);
        }
      `,
      fragmentShader:
        'varying vec3 c; varying float o; void main(){gl_FragColor=vec4(c,smoothstep(.5,.15,length(gl_PointCoord-.5))*o);}',
    }),
  );
  dots.frustumCulled = false;
  dots.visible = false;
  dots.renderOrder = 2;
  scene.add(dots);
  // The body itself is never seen, but it hides the land behind it.
  const solid = new THREE.ShaderMaterial({
    uniforms: u,
    colorWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform sampler2D bones;
      uniform mat4 spot;
      attribute vec4 skinIndex, skinWeight;
      mat4 hold(float i){
        int w=textureSize(bones, 0).x, j=int(i)*4;
        return mat4(texelFetch(bones, ivec2(j%w, j/w), 0), texelFetch(bones, ivec2((j+1)%w, (j+1)/w), 0), texelFetch(bones, ivec2((j+2)%w, (j+2)/w), 0), texelFetch(bones, ivec2((j+3)%w, (j+3)/w), 0));
      }
      void main(){
        mat4 m=hold(skinIndex.x)*skinWeight.x+hold(skinIndex.y)*skinWeight.y+hold(skinIndex.z)*skinWeight.z+hold(skinIndex.w)*skinWeight.w;
        gl_Position=projectionMatrix*viewMatrix*spot*m*vec4(position, 1.);
      }
    `,
    fragmentShader: 'void main(){gl_FragColor=vec4(0.);}',
  });
  const hide = body.parts.map((m) => {
    const o = new THREE.Mesh(m.geometry, solid);
    o.frustumCulled = o.visible = false;
    o.renderOrder = -1;
    scene.add(o);
    return o;
  });
  const turn = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0);
  return (here: number, pose: Pose, where: THREE.Vector3, yaw: number, size: number) => {
    dots.visible = here > 0.004;
    hide.forEach((o) => {
      o.visible = here > 0.75;
    });
    if (!dots.visible) return;
    u.here.value = here;
    u.spot.value.compose(where, turn.setFromAxisAngle(up, yaw), v.setScalar(size));
    body.pose(pose);
    body.root.updateMatrixWorld(true);
    skeleton.update();
  };
}
