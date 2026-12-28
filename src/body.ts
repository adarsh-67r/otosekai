// The runner's body and how it moves. Model and animations: Quaternius, Universal Animation Library (CC0).
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

let file: Promise<GLTF> | undefined;
export const loadBody = () =>
  (file ??= new GLTFLoader().loadAsync('/runner/runner.glb').catch((e) => {
    file = undefined;
    throw e;
  }));

export type Pose = { steps: number; air: number; roll: number; low: number; hurt: number; dance: number }; // steps and roll run from 0 to 1, the rest say how much
const PLANT = 0.13,
  LEAP = 0.43,
  TUCK = 0.4,
  ROLL = [0.24, 0.72]; // where in its animation a foot lands, the longest stride, the highest knees, and the part of the roll near the ground

export class Body {
  readonly root: THREE.Object3D;
  readonly parts: THREE.SkinnedMesh[] = [];
  private mixer: THREE.AnimationMixer;
  private acts: Record<string, THREE.AnimationAction> = {};
  constructor(gltf: GLTF) {
    this.root = clone(gltf.scene);
    this.root.traverse((o) => {
      o.frustumCulled = false;
      if (o instanceof THREE.SkinnedMesh) this.parts.push(o);
    });
    this.mixer = new THREE.AnimationMixer(this.root);
    for (const [name, from] of [
      ['run', 'sprint'],
      ['stretch', 'sprint'],
      ['tuck', 'leap'],
      ['roll', 'roll'],
      ['hit', 'hit'],
      ['dance', 'dance'],
    ]) {
      const c = gltf.animations.find((a) => a.name === from)!.clone();
      this.acts[name] = this.mixer.clipAction(c).play();
    }
  }
  pose(p: Pose) {
    const set = (name: string, at: number, weight: number) => {
        const a = this.acts[name];
        a.time = a.getClip().duration * Math.max(0, Math.min(0.999, at));
        a.setEffectiveWeight(weight);
      },
      up = (1 - p.low) * (1 - p.dance),
      run = up * (1 - p.air) * (1 - p.hurt * 0.6);
    set('run', (((p.steps + PLANT) % 1) + 1) % 1, run);
    set('hit', 0.15, up * (1 - p.air) * p.hurt * 0.6);
    set('stretch', LEAP, up * p.air * 0.62);
    set('tuck', TUCK, up * p.air * 0.38);
    set('roll', ROLL[0] + (ROLL[1] - ROLL[0]) * p.roll, p.low * (1 - p.dance));
    set('dance', (((p.steps / 2) % 1) + 1) % 1, p.dance);
    this.mixer.update(0);
  }
}
