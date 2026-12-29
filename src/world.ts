// The world a song becomes: its places in a row, the runner, the camera, and how it all changes as you play.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Song } from './analysis';
import { loadBody } from './body';
import { buildCity, cityArt, type Art } from './city';
import { buildCoast, shoreArt, type Shore } from './coast';
import type { Tones } from './field';
import type { Part } from './journey';
import { along, pace, random, smooth, U, when } from './kit';
import { BUILD } from './places';
import type { Run, Track } from './run';
import { LANE, RunView } from './runner';
import { C, CAST, END, orbAt, stage, START, type Stage } from './stage';

// Dots per point on a laptop. A phone has far fewer points on a much denser screen, so it gets more dots for each.
const dense = () => Math.min(1.6, Math.max(1, Math.sqrt(1.3e6 / (innerWidth * innerHeight))));
const SHARP = { auto: [1.5, 1.1, 0.8, 0.55], sharp: [2], fast: [0.8, 0.55] };
export type Sound = {
  heard: number;
  sinceBeat: number;
  force: number;
  ringing: { snare: number; high: number; tone: number; pitch: number };
  bars: number;
  period: number;
  levels: number[];
};

export class World {
  open = false;
  runner!: RunView;
  private body?: Awaited<ReturnType<typeof loadBody>>;
  private end = 1;
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(68, 1, 0.1, 900);
  private scene = new THREE.Scene();
  private art: { city?: Art; coast?: Shore } = {};
  private here?: Stage;
  private moments: number[] = [];
  private at = -1; // which big moment was the last one
  private film: EffectComposer;
  private view = new RenderPass(this.scene, this.camera);
  private sun = new THREE.OrthographicCamera(-30, 30, 30, -30, 1, 140);
  private shadow = new THREE.WebGLRenderTarget(2048, 2048, {
    depthTexture: new THREE.DepthTexture(2048, 2048),
  });
  private slow = 0;
  private pace = 1 / 60; // how long a picture takes, evened out
  private limit = 1 / 45; // slower than this is too slow
  private tried?: { level: number; pace: number }; // the last step down, until it has proved useful
  private sharp = SHARP.auto; // when a computer can't keep up, the picture gets softer, not slower
  private level = new THREE.Vector4();
  private eye = 2;
  private fresh = false; // the next picture draws every place once, so none of them makes the game stutter later
  private kick = 0;
  dip = 0; // the camera gives a little when the runner lands
  jolt = 0; // shakes the picture when the runner hits something

  constructor(private calm: boolean) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; // only the last step of the film uses it
    this.film = new EffectComposer(
      this.renderer,
      new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: devicePixelRatio > 2 ? 2 : 4 }),
    );
    this.film.addPass(this.view);
    this.film.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.14, 0.5, 1.1));
    this.film.addPass(new OutputPass());
    this.sun.layers.set(CAST);
    this.camera.layers.enable(1); // what the wet road doesn't need to mirror
    document.body.prepend(this.renderer.domElement);
    addEventListener('resize', () => this.resize());
    this.resize();
  }
  // Fetch what a world needs before building it.
  async prepare(parts: Part[]) {
    [this.body, this.art.coast, this.art.city] = await Promise.all([
      loadBody(),
      shoreArt(),
      parts.some((p) => p.kind === 'city') ? cityArt() : this.art.city,
    ]);
  }
  picture(how: keyof typeof SHARP) {
    this.sharp = [...SHARP[how]];
    this.slow = 0;
    this.limit = 1 / 45;
    this.tried = undefined;
    this.resize();
  }
  get canvas() {
    return this.renderer.domElement;
  }
  private resize() {
    const ratio = Math.min(devicePixelRatio, this.sharp[0] * dense());
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(innerWidth, innerHeight);
    this.film.setPixelRatio(ratio);
    this.film.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    U.uPx.value = innerHeight * this.renderer.getPixelRatio() * 0.9;
  }

  build(parts: Part[], song: Song, moments: number[], tones: Tones, track: Track) {
    this.open = false;
    this.kick = this.jolt = 0;
    this.end = song.duration;
    this.moments = [...moments].sort((a, b) => a - b);
    this.at = -1;
    U.uTotal.value = along(song.duration);
    U.uMoment.value = this.moments.length ? along(this.moments[0]) : -1e6;
    U.uWoke.value = this.moments.length ? 0 : 1; // a song that stays the same all the way starts fully awake
    U.uFront.value = U.uOpen.value = U.uTense.value = U.uPlay.value = 0;
    this.here?.roads().forEach((r) => r.dispose());
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
    this.view.scene = this.scene = new THREE.Scene();
    const f = song.facts,
      seed = Math.round(f.rms * 1e6) ^ Math.round(f.brightness * 1000) ^ song.beats.length;
    const rnd = random(seed);
    const sorted = Float32Array.from(song.loud).sort(),
      lo = sorted[Math.floor(sorted.length * 0.04)],
      hi = sorted[Math.floor(sorted.length * 0.97)];
    const loudAt = (s: number) => {
      const i = Math.max(0, Math.min(song.frames - 1, Math.round(when(s) * song.fps)));
      return Math.max(0, Math.min(1, (song.loud[i] - lo) / (hi - lo || 1)));
    };

    const kit = (this.here = stage(this.scene, song, tones, rnd, loudAt));
    C.uTurn.value = rnd() * 40;
    parts.forEach((p, i) => {
      // each place takes its own road
      const first = !i,
        last = i === parts.length - 1,
        leg = {
          ...p,
          from: first ? START : along(p.from),
          to: last ? along(song.duration) + END : along(p.to),
        },
        own = random(seed ^ (i * 7919));
      kit.leg(leg, p.kind, first, last, () =>
        p.kind === 'city'
          ? buildCity(kit, this.art.city!, leg, song, moments[0] ?? -1e3, tones, own)
          : p.kind === 'coast'
            ? buildCoast(kit, this.art.coast!, leg, song, tones, own)
            : BUILD[p.kind]({ kit, art: this.art.coast!, leg, song, tones, rnd: own }),
      );
    });
    this.moments.forEach((m) => kit.ring(m));
    if (this.calm) for (let r; (r = this.scene.getObjectByName('rain'));) r.removeFromParent();

    this.runner = new RunView(this.scene, kit, track, this.art.coast!, this.calm, this.body!);
    this.fresh = true;
  }

  // Looks at the runner's surroundings from the sun, and keeps how far it could see. Only where there is daylight, and only
  // while the computer keeps up: the places without it have their own simpler shadows.
  private shade(play: number) {
    const { r, g, b } = C.cSun.value,
      sun = this.sun;
    C.uShadow.value = null; // it can't be read while it is being drawn
    C.uReal.value = 0;
    if ((r + g + b) * 0.4 < 0.15 || this.sharp[0] < 1) return;
    const { x, y, z } = U.uSunDir.value,
      s = play + 18,
      mid = new THREE.Vector3(this.here!.centre(s), 0, -s);
    sun.position
      .set(x, Math.max(y, 0.34 * Math.hypot(x, z)), z)
      .normalize()
      .multiplyScalar(70);
    sun.up.set(0, 1, 0);
    sun.lookAt(0, 0, 0);
    sun.updateMatrixWorld();
    // moved in whole dots, so the edges don't crawl as you run
    const dot = 60 / 2048,
      side = new THREE.Vector3().setFromMatrixColumn(sun.matrixWorld, 0),
      up = new THREE.Vector3().setFromMatrixColumn(sun.matrixWorld, 1);
    for (const a of [side, up]) mid.addScaledVector(a, Math.round(mid.dot(a) / dot) * dot - mid.dot(a));
    sun.position.add(mid);
    sun.updateMatrixWorld();
    C.uSunView.value.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse);
    this.renderer.setRenderTarget(this.shadow);
    this.renderer.render(this.scene, sun);
    this.renderer.setRenderTarget(null);
    C.uShadow.value = this.shadow.depthTexture;
    C.uReal.value = 1;
  }

  frame(now: number, dt: number, sound: Sound, run: Run) {
    const play = along(sound.heard),
      l = this.level,
      ease = (o: number, n: number) => (n > o ? o + (n - o) * 0.6 : o + (n - o) * 0.12);
    l.set(ease(l.x, sound.levels[0]), ease(l.y, sound.levels[1]), ease(l.z, sound.levels[2]), 0);
    U.uLevel.value.copy(l);
    U.uTime.value = now;
    U.uPlay.value += (play - U.uPlay.value) * (Math.abs(play - U.uPlay.value) > 5 ? 0.22 : 1);
    U.uPace.value = pace(sound.heard);
    const less = this.calm ? 0.3 : 1,
      { snare, high, tone, pitch } = sound.ringing;
    U.uBeat.value = Math.exp(-sound.sinceBeat * 5) * less;
    U.uKick.value = U.uBeat.value * sound.force * (0.3 + 0.7 * l.x);
    // a new sound shows at once but never in a single frame, so nothing flickers
    const rise = (u: { value: number }, to: number) =>
      (u.value = to > u.value ? u.value + (to - u.value) * (1 - Math.exp(-dt * 70)) : to);
    rise(U.uSnare, snare * less);
    rise(U.uHigh, high * less);
    rise(U.uTone, tone * less);
    U.uPitch.value = pitch;

    // A song can have several big moments. Each one sends out its wave, and the light settles again before the next.
    const at = this.moments.findLastIndex((m) => sound.heard >= m),
      next = this.moments[at + 1];
    if (at > this.at) {
      this.at = at;
      this.open = true;
      this.kick = this.calm ? 0 : 1;
      if (at) U.uWoke.value = 1;
      U.uMoment.value = along(this.moments[at]);
      U.uFront.value = 0;
    }
    if (this.open) U.uFront.value = Math.min(1600, U.uFront.value + 150 * dt);
    U.uOpen.value +=
      ((!this.open ? 0 : next === undefined ? 1 : 1 - 0.6 * smooth(next - 24, next - 3, sound.heard)) -
        U.uOpen.value) *
      Math.min(1, dt * 1.6);
    U.uTense.value +=
      ((next === undefined ? 0 : smooth(next - 4, next - 0.3, sound.heard)) - U.uTense.value) *
      Math.min(1, dt * 3);
    U.uFog.value =
      this.here!.show(play - 5.4, this.fresh) * (1.55 - 0.65 * U.uOpen.value + 0.5 * U.uTense.value);
    this.kick *= Math.exp(-dt * 1.3);
    this.camera.fov =
      66 + 9 * Math.min(1, sound.heard / this.end) + 16 * this.kick - 6 * (this.calm ? 0 : U.uTense.value);
    this.camera.updateProjectionMatrix();

    // The sea follows the bars.
    const lag = sound.bars / 2 - C.uRoll.value;
    C.uRoll.value += (lag - Math.round(lag)) * Math.min(1, dt * 5);

    const camera = this.camera,
      { centre, ground } = this.here!;
    // Steady in the middle of the road while the runner changes lanes, further back when the screen is narrow.
    const back = 5.4 * Math.max(1, 0.85 / camera.aspect),
      bend = -Math.atan((centre(play + 12) - centre(play - back)) / (12 + back)),
      shake = this.calm ? 0 : Math.sin(now * 60) * 0.05 * this.jolt,
      s = play - back;
    const x = centre(s) + run.x * LANE * 0.12;
    this.eye +=
      (ground(x, s) + 3.35 + run.y * (run.flying ? 0.62 : 0.3) - this.dip * 0.35 - this.eye) *
      Math.min(1, dt * 9);
    camera.position.set(x + shake, this.eye + (this.calm ? 0 : 0.05 * U.uKick.value), -s);
    camera.rotation.set(-0.17, bend, 0, 'YXZ');
    const head = this.runner.frame(run, sound.heard, sound.bars, dt, sound.period);
    this.jolt = Math.max(0, this.jolt - dt * 2.5);
    if (!this.calm) this.dip = Math.max(this.dip, this.runner.thud);
    this.runner.thud = 0;
    orbAt(head[0], head[1], head[2]);
    this.shade(play);
    this.film.render(dt);
    this.fresh = false;
    this.dip *= Math.exp(-dt * 9);
    // Two seconds of slow pictures, and the next sharpness down is tried. If that is no faster, the screen itself sets
    // the pace (an iPhone saving power shows 30 a second), so the sharpness comes back.
    this.pace += (dt - this.pace) * Math.min(1, dt * 3);
    this.slow = Math.max(0, this.slow + (dt > this.limit ? dt : -dt * 2));
    if (!this.slow) this.tried = undefined;
    if (this.slow > 2) {
      this.slow = 0;
      if (this.tried && this.pace > this.tried.pace * 0.9) {
        this.sharp.unshift(this.tried.level);
        this.limit = this.pace * 1.3;
        this.tried = undefined;
      } else if (this.sharp.length > 1) this.tried = { level: this.sharp.shift()!, pace: this.pace };
      else return;
      this.resize();
      this.here!.roads().forEach((r) =>
        r.getRenderTarget().setSize((1024 * this.sharp[0]) / 1.5, (768 * this.sharp[0]) / 1.5),
      );
    }
  }
}
