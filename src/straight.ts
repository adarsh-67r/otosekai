// Sound for running: the song from start to end, dulled for a moment when you hit something.
import { options } from './settings';

export class Straight {
  private src: AudioBufferSourceNode;
  private dull: BiquadFilterNode;
  private from: number;
  constructor(
    private ctx: AudioContext,
    out: AudioNode,
    buffer: AudioBuffer,
  ) {
    this.src = ctx.createBufferSource();
    this.src.buffer = buffer;
    this.dull = ctx.createBiquadFilter();
    this.dull.type = 'lowpass';
    this.dull.frequency.value = 20000;
    this.src.connect(this.dull).connect(out);
    this.from = ctx.currentTime + 0.1;
    this.src.start(this.from);
  }
  heard() {
    return Math.max(
      0,
      this.ctx.currentTime - (this.ctx.outputLatency || 0) - options.delay / 1000 - this.from,
    );
  }
  muffle() {
    const f = this.dull.frequency,
      now = this.ctx.currentTime;
    f.cancelScheduledValues(now);
    f.setValueAtTime(420, now);
    f.setValueAtTime(420, now + 0.35);
    f.exponentialRampToValueAtTime(20000, now + 1.1);
  }
  stop() {
    this.src.stop();
  }
}
